import { account, id, person, seed, staff, viewer } from './seed.js'

const storage = 'offline-calendar-fixture-v1'
const db = JSON.parse(sessionStorage.getItem(storage)) ?? seed()
const trace = []
const errors = []
window.calendarFixture = {
  trace, errors,
  published: () => structuredClone(db.slots),
}
const DAY = 86_400_000
const midnight = day => Date.parse(`${day}T00:00:00Z`)
const iso = ms => new Date(ms).toISOString()
const overlaps = (a, b) => Date.parse(a.starts_at) < Date.parse(b.ends_at) && Date.parse(a.ends_at) > Date.parse(b.starts_at)

// These fixture dates use Coordinated Universal Time (UTC); database tests cover other zones.
function windows(set, lo, hi) {
  if (set.zone !== 'UTC') throw Error(`Unexpected fixture zone: ${set.zone}`)
  const rows = []
  for (const b of set.blocks) {
    for (let d = midnight(b.local_date); d < hi; d += 7 * DAY) {
      if (set.until_date && d > midnight(set.until_date)) break
      const start = d + b.start_minute * 60000, end = d + b.end_minute * 60000
      if (end > lo && start < hi) rows.push({ starts_at: iso(start), ends_at: iso(end) })
      if (!set.weekly) break
    }
  }
  return rows
}
function busy(owner, lo, hi) {
  const leave = db.requests.filter(r => r.personId === owner && r.status === 'approved')
    .map(r => ({ starts_at: iso(midnight(r.from)), ends_at: iso(midnight(r.through) + DAY) }))
    .filter(w => Date.parse(w.starts_at) < hi && Date.parse(w.ends_at) > lo)
  return [...(db.sets[owner] ?? []).flatMap(s => windows(s, lo, hi)), ...leave]
}
function conflicts(s) {
  return busy(s.assignee_person_id, Date.parse(s.starts_at), Date.parse(s.ends_at)).length ? ['unavailable'] : []
}
function scheduler() {
  if (viewer !== 'scheduler') throw Error('Employee attempted a scheduler call')
}
function openWeek(args) {
  scheduler()
  const lo = midnight(args.week_of), hi = lo + 7 * DAY
  const key = `${account}:${args.week_of}`
  return db.drafts[key] ??= {
    id: id(++db.sequence), version: 1, range_start: iso(lo), range_end: iso(hi), stale: false,
    rows: db.slots.filter(s => overlaps(s, { starts_at: iso(lo), ends_at: iso(hi) }))
      .map(s => ({ ...s, conflicts: conflicts(s), change: null })),
    busy: staff.flatMap(p => busy(p.person_id, lo, hi).map(w => ({ ...w, person_id: p.person_id }))),
  }
}

function currentDraft(args) {
  scheduler()
  const draft = Object.values(db.drafts).find(d => d.id === args.draft_id)
  if (!draft || draft.version !== args.expected_version) throw Error('Wrong fixture draft or version')
  return draft
}
function simulateBatch(args) {
  const draft = currentDraft(args)
  const c = args.command
  const shifted = time => iso(Date.parse(time) + c.dayOffset * DAY + c.minuteOffset * 60000)
  const changes = c.slotIds.map(key => {
    const old = draft.rows.find(r => r.id === key)
    if (!old) throw Error('Unknown batch source')
    const owner = c.operation === 'open' ? null : c.operation === 'assign' ? c.assigneePersonId : old.assignee_person_id
    const next = {
      ...old, assignee_person_id: owner, assignee_name: staff.find(p => p.person_id === owner)?.display_name ?? null,
      assignee_tier_key: staff.find(p => p.person_id === owner)?.tier_key ?? null,
      starts_at: shifted(old.starts_at), ends_at: shifted(old.ends_at),
      status: owner ? 'covered' : 'open', change: c.operation === 'copy' ? 'new' : 'revise',
    }
    return { old, next: { ...next, conflicts: conflicts(next) } }
  })
  if (!args.stage) return { rows: changes.map(({ old, next }) => ({
    id: old.id, label: old.label, beforeStart: old.starts_at, beforeEnd: old.ends_at,
    afterStart: next.starts_at, afterEnd: next.ends_at, beforePerson: old.assignee_person_id,
    afterPerson: next.assignee_person_id, conflicts: next.conflicts,
  })) }
  if (changes.some(c => c.next.conflicts.length)) throw Error('Client staged conflicting changes')
  draft.prior = structuredClone(draft.rows)
  for (const { next } of changes) {
    if (c.operation === 'copy') draft.rows.push({ ...next, id: id(++db.sequence) })
    else draft.rows[draft.rows.findIndex(s => s.id === next.id)] = next
  }
  draft.can_undo_batch = true
  draft.version++
  return draft
}
const held = s => ({ id: s.id, label: s.label, startsAt: s.starts_at, endsAt: s.ends_at })
function timeOffShifts(r) {
  return db.slots.filter(s => s.assignee_person_id === r.personId && overlaps(s, {
    starts_at: iso(midnight(r.from)), ends_at: iso(midnight(r.through) + DAY),
  })).map(held)
}

function respond(name, args) {
  switch (name) {
    case 'fn_calendar_planner_load': {
      const lo = Date.parse(args.range_start), hi = Date.parse(args.range_end)
      const slots = db.slots.filter(s => overlaps(s, { starts_at: iso(lo), ends_at: iso(hi) }))
      return {
        person_id: account, standing: 'clear', slots, busy_windows: busy(account, lo, hi),
        assignment_conflicts: slots.flatMap(s => conflicts(s).map(reason => ({ slot_id: s.id, reason }))),
        unavailability: db.legacy.filter(w => w.person_id === account && overlaps(w, { starts_at: iso(lo), ends_at: iso(hi) })),
        swaps: [], reports: [], day_notes: [], attendance: [], notices: [],
      }
    }
    case 'fn_shift_eligible_staff': return staff
    case 'fn_shift_publish': {
      scheduler()
      const owner = staff.find(p => p.person_id === args.next_assignee_person_id)
      const slot = {
        id: id(++db.sequence), kind: args.slot_kind, label: args.slot_label,
        starts_at: args.slot_starts, ends_at: args.slot_ends, note: args.slot_note,
        assignee_person_id: owner?.person_id ?? null, assignee_name: owner?.display_name ?? null,
        assignee_tier_key: owner?.tier_key ?? null,
        status: owner ? 'covered' : 'open', sourced_by_person_id: null, completed_at: null,
      }
      db.slots.push(slot)
      return slot.id
    }
    case 'fn_calendar_my_availability': return db.sets[account]
    case 'fn_calendar_preview_availability': {
      const ws = windows({ blocks: args.blocks, weekly: args.repeats_weekly, zone: args.set_zone, until_date: args.until_date },
        midnight(args.first_day), midnight(args.last_day) + DAY)
      return db.slots.filter(s => s.assignee_person_id === account && ws.some(w => overlaps(w, s))).map(held)
    }
    case 'fn_calendar_save_availability': {
      const key = args.target_id ?? id(++db.sequence)
      db.sets[account] = [...db.sets[account].filter(s => s.id !== key), {
        id: key, label: args.set_label, zone: args.set_zone, weekly: args.repeats_weekly,
        until_date: args.until_date, blocks: args.blocks, effective_from: args.effective_from,
      }]
      db.updates = [...db.updates.filter(u => u.personId !== account), {
        personId: account, personName: person.display_name, version: ++db.sequence, reviewed: false, changedAt: new Date().toISOString(),
      }]
      return key
    }
    case 'fn_calendar_delete_availability':
      db.sets[account] = db.sets[account].filter(s => s.id !== args.target_id)
      return null
    case 'fn_calendar_update_one_off': {
      const old = db.legacy.find(w => w.id === args.target_id && w.person_id === account)
      Object.assign(old, { starts_at: args.window_starts, ends_at: args.window_ends, note: args.window_note })
      return old.id
    }
    case 'fn_calendar_week_open': return openWeek(args)
    case 'fn_calendar_batch': return simulateBatch(args)
    case 'fn_calendar_batch_undo': {
      const draft = currentDraft(args)
      if (!draft.can_undo_batch) throw Error('Nothing to undo')
      draft.rows = draft.prior
      delete draft.prior
      draft.can_undo_batch = false
      draft.version++
      return draft
    }
    case 'fn_calendar_week_publish': {
      const draft = currentDraft(args)
      for (const row of draft.rows.filter(r => r.change)) {
        db.slots = [...db.slots.filter(s => s.id !== row.id), { ...row, change: null }]
      }
      db.drafts = {}
      return draft.id
    }
    case 'fn_calendar_my_time_off':
      return db.requests.filter(r => r.personId === account).map(r => ({ ...r, shifts: timeOffShifts(r) }))
    case 'fn_calendar_team_attention':
      scheduler()
      return {
        timeOff: db.requests.filter(r => r.status === 'pending' || (r.status === 'approved' && timeOffShifts(r).length))
          .map(({ privateNote, ...r }) => ({ ...r, shifts: timeOffShifts(r) })),
        availability: db.updates.map(u => ({
          ...u, shifts: db.slots.filter(s => s.assignee_person_id === u.personId && db.sets[u.personId].some(set =>
            windows(set, Date.parse(s.starts_at), Date.parse(s.ends_at)).length)).map(held),
        })),
      }
    case 'fn_calendar_request_time_off':
      db.requests.push({ id: args.request_id, personId: account, personName: person.display_name,
        from: args.first_day, through: args.last_day, zone: args.zone, status: 'pending', privateNote: args.private_note,
        decidedAt: null, unreadNoticeId: null })
      return args.request_id
    case 'fn_calendar_decide_time_off': {
      scheduler()
      const request = db.requests.find(r => r.id === args.request_id)
      Object.assign(request, { status: args.approve ? 'approved' : 'denied', decidedAt: new Date().toISOString(), unreadNoticeId: id(++db.sequence) })
      return request.id
    }
    case 'fn_shift_respond_notice': {
      const request = db.requests.find(r => r.personId === account && r.unreadNoticeId === args.target_notice_id)
      if (!request || args.accept !== false) throw Error('Wrong time-off decision acknowledgment')
      request.unreadNoticeId = null
      return null
    }
    case 'fn_calendar_roster_facets':
      scheduler()
      return staff.map((p, i) => ({
        person_id: p.person_id, work_location: i ? 'North' : 'South',
        scheduling_group: i ? 'Relief' : 'Day team', version: 1,
      }))
    case 'fn_my_calendar_link': return db.links[account] ?? null
    case 'fn_set_my_calendar_link':
      if (args.expected_link !== (db.links[account] ?? null)) throw Error('Unexpected link generation')
      return db.links[account] = id(++db.sequence)
    case 'fn_revoke_my_calendar_link':
      if (args.expected_link !== db.links[account]) throw Error('Unexpected revoked generation')
      delete db.links[account]
      return null
    case 'fn_my_calendar_snapshot':
      return db.slots.filter(s => s.assignee_person_id === account).map(s => ({
        ...s, sequence: 1, revised_at: '2026-12-13T12:00:00Z',
      }))
    default: throw Error(`Unexpected fixture call: ${name}`)
  }
}

export const hasSupabaseConfig = true
export const supabase = {
  auth: {
    async getSession() { return { data: { session: { user: { id: account } } } } },
    onAuthStateChange(fn) {
      let active = true
      queueMicrotask(() => { if (active) fn('SIGNED_IN', { user: { id: person.person_id } }) })
      return { data: { subscription: { unsubscribe: () => { active = false } } } }
    },
  },
  schema(schema) {
    if (schema !== 'atlas') throw Error(`Unexpected schema: ${schema}`)
    return { async rpc(name, args) {
      try {
        trace.push({ name, args: structuredClone(args) })
        const data = structuredClone(respond(name, args))
        sessionStorage.setItem(storage, JSON.stringify(db))
        return { data, error: null }
      } catch (e) {
        errors.push(`${name}: ${e.message}`)
        return { data: null, error: { message: e.message } }
      }
    } }
  },
}

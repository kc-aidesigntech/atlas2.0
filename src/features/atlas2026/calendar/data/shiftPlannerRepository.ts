/**
 * Shift planner Remote Procedure Calls (RPCs). Reads and writes go through
 * the Atlas schema. The database checks each holder and sends coverage notices.
 */
import { hasSupabaseConfig, supabase } from '@/lib/supabaseClient'
import {
  dayMarkFlagsSupervision,
  type DayMark,
  type ShiftKind,
  type ShiftStanding,
  type ShiftStatus
} from '@/features/atlas2026/calendar/domain/shiftPlannerRules'
import { isTierKey, type TierKey } from '@/features/atlas2026/shared/tiers'

export interface ShiftSlot {
  id: string
  kind: ShiftKind
  label: string
  startsAt: string
  endsAt: string
  status: ShiftStatus
  assigneePersonId: string | null
  assigneeName: string | null
  assigneeTierKey: TierKey | null
  offeredByPersonId: string | null
  sourcedByPersonId: string | null
  onCallPersonId: string | null
  onCallName: string | null
  onCallTierKey: TierKey | null
  note: string | null
  conflicts?: string[]
}

export interface UnavailabilityWindow {
  id: string
  startsAt: string
  endsAt: string
  note: string | null
  projected?: boolean
}

export interface AvailabilityBlock {
  local_date: string
  start_minute: number
  end_minute: number
  all_day: boolean
}

export interface AvailabilitySet {
  id: string | null
  label: string
  zone: string
  effective_from?: string
  weekly: boolean
  until_date: string | null
  blocks: AvailabilityBlock[]
}

export interface ShiftSwap {
  id: string
  status: string
  proposerPersonId: string
  proposerName: string
  counterpartyPersonId: string
  counterpartyName: string
  slotId: string
  slotLabel: string
  slotStartsAt: string
  counterSlotId: string
  counterLabel: string
  counterStartsAt: string
}

export type NoticeKind = 'shift_available' | 'shift_changed' | 'shift_swap' | 'designation_offer' | 'secondment_offer' | 'time_off_decision'

export interface StaffNotice {
  id: string
  kind: NoticeKind
  subjectId: string | null
  title: string
  body: string | null
  payload: Record<string, unknown>
  readAt: string | null
  createdAt: string
}

export interface ShiftReport {
  id: string
  slotId: string
  personId: string
  kind: 'huddle' | 'eotd'
  willDo: string | null
  successMeasure: string | null
  didDo: string | null
  metMeasures: string | null
  stucks: string | null
  dayMark: DayMark | null
  supervisionFlag: boolean
  submittedAt: string
  slotLabel: string
  slotKind: ShiftKind
  startsAt: string
  endsAt: string
}

export interface DayNote {
  id: string
  onDate: string
  body: string
  createdAt: string
}

export type CalendarBlockKind = 'task' | 'meeting'

export interface CalendarBlock {
  id: string
  kind: CalendarBlockKind
  title: string
  startsAt: string
  endsAt: string
  taskId: string | null
  meetUrl: string | null
}

export interface AttendanceRow {
  id: string
  slotId: string
  personId: string
  personName: string
  kind: 'callout' | 'no_call_no_show'
  note: string | null
  loggedAt: string
}

export interface ShiftBoard {
  personId: string
  standing: ShiftStanding
  slots: ShiftSlot[]
  unavailability: UnavailabilityWindow[]
  swaps: ShiftSwap[]
  notices: StaffNotice[]
  reports: ShiftReport[]
  dayNotes: DayNote[]
  attendance: AttendanceRow[]
  calendarBlocks: CalendarBlock[]
}

export interface EligiblePerson {
  personId: string
  displayName: string
  standing: ShiftStanding
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null
}

function isKind(value: unknown): value is ShiftKind {
  return value === 'respite' || value === 'warmline'
}

function isStatus(value: unknown): value is ShiftStatus {
  return value === 'open' || value === 'covered' || value === 'offered'
}

function isStanding(value: unknown): value is ShiftStanding {
  return value === 'clear' || value === 'schedule_removed' || value === 'separation_recommended'
}

function isNoticeKind(value: unknown): value is NoticeKind {
  return value === 'shift_available' || value === 'shift_changed' || value === 'shift_swap' || value === 'designation_offer' || value === 'secondment_offer' || value === 'time_off_decision'
}

function isDayMark(value: unknown): value is DayMark {
  return value === 'it_sucked' || value === 'good_day' || value === 'helpful' || value === 'confused'
}

function isBlockKind(value: unknown): value is CalendarBlockKind {
  return value === 'task' || value === 'meeting'
}

function parseBlock(row: Record<string, unknown>): CalendarBlock | null {
  if (typeof row.id !== 'string' || !isBlockKind(row.kind) || typeof row.starts_at !== 'string' || typeof row.ends_at !== 'string') {
    return null
  }
  return {
    id: row.id,
    kind: row.kind,
    title: text(row.title) || row.kind,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    taskId: text(row.task_id),
    meetUrl: text(row.meet_url)
  }
}

function rows(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter(isRecord) : []
}

function parseSlot(row: Record<string, unknown>): ShiftSlot | null {
  if (typeof row.id !== 'string' || !isKind(row.kind) || !isStatus(row.status) || typeof row.starts_at !== 'string' || typeof row.ends_at !== 'string') {
    return null
  }
  return {
    id: row.id,
    kind: row.kind,
    label: text(row.label) || row.kind,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    status: row.status,
    assigneePersonId: text(row.assignee_person_id),
    assigneeName: text(row.assignee_name),
    assigneeTierKey: isTierKey(row.assignee_tier_key) ? row.assignee_tier_key : null,
    offeredByPersonId: text(row.offered_by_person_id),
    sourcedByPersonId: text(row.sourced_by_person_id),
    onCallPersonId: text(row.on_call_person_id),
    onCallName: text(row.on_call_name),
    onCallTierKey: isTierKey(row.on_call_tier_key) ? row.on_call_tier_key : null,
    note: text(row.note)
  }
}

function parseBoard(data: unknown): ShiftBoard {
  const row = isRecord(data) ? data : {}
  const standing = isStanding(row.standing) ? row.standing : 'clear'
  const conflicts = new Map<string, string[]>()
  for (const entry of rows(row.assignment_conflicts)) {
    if (typeof entry.slot_id !== 'string' || typeof entry.reason !== 'string') continue
    const reasons = conflicts.get(entry.slot_id) ?? []
    reasons.push(entry.reason)
    conflicts.set(entry.slot_id, reasons)
  }
  return {
    personId: text(row.person_id) || '',
    standing,
    slots: rows(row.slots).flatMap((entry) => {
      const slot = parseSlot(entry)
      return slot ? [{ ...slot, conflicts: conflicts.get(slot.id) ?? [] }] : []
    }),
    unavailability: [...rows(row.unavailability).flatMap((entry) => {
      if (typeof entry.id !== 'string' || typeof entry.starts_at !== 'string' || typeof entry.ends_at !== 'string') return []
      return [{ id: entry.id, startsAt: entry.starts_at, endsAt: entry.ends_at, note: text(entry.note) }]
    }), ...rows(row.busy_windows).flatMap((entry) => {
      if (typeof entry.starts_at !== 'string' || typeof entry.ends_at !== 'string') return []
      return [{ id: `busy:${entry.starts_at}/${entry.ends_at}`, startsAt: entry.starts_at, endsAt: entry.ends_at, note: null, projected: true }]
    })],
    swaps: rows(row.swaps).flatMap((entry) => {
      if (typeof entry.id !== 'string' || typeof entry.slot_id !== 'string' || typeof entry.counter_slot_id !== 'string') return []
      return [{
        id: entry.id,
        status: text(entry.status) || 'proposed',
        proposerPersonId: text(entry.proposer_person_id) || '',
        proposerName: text(entry.proposer_name) || 'someone',
        counterpartyPersonId: text(entry.counterparty_person_id) || '',
        counterpartyName: text(entry.counterparty_name) || 'someone',
        slotId: entry.slot_id,
        slotLabel: text(entry.slot_label) || 'shift',
        slotStartsAt: text(entry.slot_starts_at) || '',
        counterSlotId: entry.counter_slot_id,
        counterLabel: text(entry.counter_label) || 'shift',
        counterStartsAt: text(entry.counter_starts_at) || ''
      }]
    }),
    notices: rows(row.notices).flatMap((entry) => {
      if (typeof entry.id !== 'string' || !isNoticeKind(entry.kind) || typeof entry.created_at !== 'string') return []
      return [{
        id: entry.id,
        kind: entry.kind,
        subjectId: text(entry.subject_id),
        title: text(entry.title) || entry.kind,
        body: text(entry.body),
        payload: isRecord(entry.payload) ? entry.payload : {},
        readAt: text(entry.read_at),
        createdAt: entry.created_at
      }]
    }),
    reports: rows(row.reports).flatMap((entry) => {
      if (typeof entry.id !== 'string' || typeof entry.slot_id !== 'string' || (entry.kind !== 'huddle' && entry.kind !== 'eotd')) return []
      if (!isKind(entry.slot_kind) || typeof entry.starts_at !== 'string' || typeof entry.ends_at !== 'string') return []
      const dayMark = isDayMark(entry.day_mark) ? entry.day_mark : null
      return [{
        id: entry.id,
        slotId: entry.slot_id,
        personId: text(entry.person_id) || '',
        kind: entry.kind,
        willDo: text(entry.will_do),
        successMeasure: text(entry.success_measure),
        didDo: text(entry.did_do),
        metMeasures: text(entry.met_measures),
        stucks: text(entry.stucks),
        dayMark,
        supervisionFlag: entry.supervision_flag === true || (dayMark ? dayMarkFlagsSupervision(dayMark) : false),
        submittedAt: text(entry.submitted_at) || entry.starts_at,
        slotLabel: text(entry.slot_label) || entry.slot_kind,
        slotKind: entry.slot_kind,
        startsAt: entry.starts_at,
        endsAt: entry.ends_at
      }]
    }),
    dayNotes: rows(row.day_notes).flatMap((entry) => {
      if (typeof entry.id !== 'string' || typeof entry.on_date !== 'string') return []
      return [{
        id: entry.id,
        onDate: entry.on_date.slice(0, 10),
        body: typeof entry.body === 'string' ? entry.body : '',
        createdAt: typeof entry.created_at === 'string' ? entry.created_at : ''
      }]
    }),
    calendarBlocks: rows(row.calendar_blocks).flatMap((entry) => {
      const block = parseBlock(entry)
      return block ? [block] : []
    }),
    attendance: rows(row.attendance).flatMap((entry) => {
      if (typeof entry.id !== 'string' || typeof entry.slot_id !== 'string' || (entry.kind !== 'callout' && entry.kind !== 'no_call_no_show')) return []
      return [{
        id: entry.id,
        slotId: entry.slot_id,
        personId: text(entry.person_id) || '',
        personName: text(entry.person_name) || 'someone',
        kind: entry.kind,
        note: text(entry.note),
        loggedAt: text(entry.logged_at) || ''
      }]
    })
  }
}

async function callRpc(name: string, args: Record<string, unknown>): Promise<unknown> {
  if (!hasSupabaseConfig || !supabase) throw new Error('Supabase is not configured')
  const { data, error } = await supabase.schema('atlas').rpc(name, args)
  if (error) throw new Error(error.message)
  return data
}

export async function loadShiftPlanner(rangeStart: string, rangeEnd: string): Promise<ShiftBoard> {
  const data = await callRpc('fn_calendar_planner_load', { range_start: rangeStart, range_end: rangeEnd })
  return parseBoard(data)
}

export async function loadMyAvailability(): Promise<AvailabilitySet[]> {
  const data = await callRpc('fn_calendar_my_availability', {})
  if (!Array.isArray(data)) throw new Error('Your saved availability could not be read.')
  return data.map((s: unknown) => {
    if (!isRecord(s) || typeof s.id !== 'string' || typeof s.label !== 'string' || typeof s.zone !== 'string'
      || typeof s.weekly !== 'boolean' || !Array.isArray(s.blocks) || !s.blocks.length) throw new Error('A saved availability set could not be read.')
    return {
      id: s.id, label: s.label, zone: s.zone, weekly: s.weekly, until_date: text(s.until_date),
      effective_from: text(s.effective_from) ?? undefined,
      blocks: s.blocks.map((b: unknown) => {
        if (!isRecord(b) || typeof b.local_date !== 'string' || typeof b.start_minute !== 'number'
          || typeof b.end_minute !== 'number' || typeof b.all_day !== 'boolean') throw new Error('A saved time block could not be read.')
        return { local_date: b.local_date, start_minute: b.start_minute, end_minute: b.end_minute, all_day: b.all_day }
      })
    }
  })
}

export async function saveAvailabilitySet(set: AvailabilitySet, effectiveFrom = set.effective_from): Promise<string> {
  return await callRpc('fn_calendar_save_availability', {
    target_id: set.id, set_label: set.label, set_zone: set.zone, repeats_weekly: set.weekly,
    until_date: set.until_date, blocks: set.blocks, ...(effectiveFrom ? { effective_from: effectiveFrom } : {})
  }) as string
}

export function deleteAvailabilitySet(id: string): Promise<unknown> {
  return callRpc('fn_calendar_delete_availability', { target_id: id })
}

export function updateOneOff(id: string, startsAt: string, endsAt: string, note: string): Promise<unknown> {
  return callRpc('fn_calendar_update_one_off', { target_id: id, window_starts: startsAt, window_ends: endsAt, window_note: note })
}

export function blockHeldShifts(ids: string[]): Promise<unknown> {
  return callRpc('fn_calendar_block_held_shifts', { slot_ids: ids })
}

export async function loadEligibleStaff(kind: ShiftKind | 'travel'): Promise<EligiblePerson[]> {
  const data = await callRpc('fn_shift_eligible_staff', { slot_kind: kind })
  return rows(data).flatMap((entry) => {
    if (typeof entry.person_id !== 'string') return []
    return [{
      personId: entry.person_id,
      displayName: text(entry.display_name) || 'someone',
      standing: isStanding(entry.standing) ? entry.standing : 'clear'
    }]
  })
}

export function publishShift(input: {
  slotId: string | null
  kind: ShiftKind
  label: string
  startsAt: string
  endsAt: string
  note: string
  assigneePersonId: string | null
  sourcedByPersonId: string | null
}): Promise<unknown> {
  return callRpc('fn_shift_publish', {
    target_slot_id: input.slotId,
    slot_kind: input.kind,
    slot_label: input.label,
    slot_starts: input.startsAt,
    slot_ends: input.endsAt,
    slot_note: input.note,
    next_assignee_person_id: input.assigneePersonId,
    next_sourced_by_person_id: input.sourcedByPersonId
  })
}

export function takeShift(slotId: string): Promise<unknown> {
  return callRpc('fn_shift_take', { target_slot_id: slotId })
}

export function assignOnCall(slotId: string, personId: string | null): Promise<unknown> {
  return callRpc('fn_shift_on_call_assign', { target_slot_id: slotId, target_person_id: personId })
}

export function claimOnCall(slotId: string): Promise<unknown> {
  return callRpc('fn_shift_on_call_claim', { target_slot_id: slotId })
}

export function releaseOnCall(slotId: string): Promise<unknown> {
  return callRpc('fn_shift_on_call_release', { target_slot_id: slotId })
}

export function offerShift(slotId: string): Promise<unknown> {
  return callRpc('fn_shift_offer', { target_slot_id: slotId })
}

export function reclaimShift(slotId: string): Promise<unknown> {
  return callRpc('fn_shift_reclaim', { target_slot_id: slotId })
}

export function proposeSwap(slotId: string, counterSlotId: string): Promise<unknown> {
  return callRpc('fn_shift_swap_propose', { target_slot_id: slotId, counter_slot_id: counterSlotId })
}

export function respondSwap(swapId: string, accept: boolean): Promise<unknown> {
  return callRpc('fn_shift_swap_respond', { target_swap_id: swapId, accept })
}

export function setUnavailability(startsAt: string, endsAt: string, note: string): Promise<unknown> {
  return callRpc('fn_shift_set_unavailability', { window_starts: startsAt, window_ends: endsAt, window_note: note })
}

export function clearUnavailability(id: string): Promise<unknown> {
  return callRpc('fn_shift_clear_unavailability', { target_id: id })
}

export function saveShiftReport(slotId: string, kind: 'huddle' | 'eotd', payload: Record<string, string>): Promise<unknown> {
  return callRpc('fn_shift_save_report', { target_slot_id: slotId, report_kind: kind, payload })
}

export function saveDayNote(onDate: string, body: string): Promise<unknown> {
  return callRpc('fn_shift_save_day_note', { on_date: onDate, body })
}

export function saveCalendarBlock(input: {
  id: string | null
  kind: CalendarBlockKind
  title: string
  startsAt: string
  endsAt: string
  taskId: string | null
  meetUrl: string | null
}): Promise<unknown> {
  return callRpc('fn_calendar_save_block', {
    target_id: input.id,
    block_kind: input.kind,
    block_title: input.title,
    block_starts: input.startsAt,
    block_ends: input.endsAt,
    block_task_id: input.taskId,
    block_meet_url: input.meetUrl
  })
}

export function deleteCalendarBlock(id: string): Promise<unknown> {
  return callRpc('fn_calendar_delete_block', { target_id: id })
}

export async function listMyCalendarBlocks(): Promise<CalendarBlock[]> {
  const data = await callRpc('fn_calendar_my_blocks', {})
  return rows(data).flatMap((entry) => {
    const block = parseBlock(entry)
    return block ? [block] : []
  })
}

export function updateDayNote(id: string, body: string): Promise<unknown> {
  return callRpc('fn_shift_update_day_note', { target_id: id, body })
}

export function deleteDayNote(id: string): Promise<unknown> {
  return callRpc('fn_shift_delete_day_note', { target_id: id })
}

/** The caller's priority lines. Row-Level Security (RLS) returns only rows they wrote. */
export async function listMyDayNotes(): Promise<DayNote[]> {
  if (!hasSupabaseConfig || !supabase) throw new Error('Supabase is not configured')
  const { data, error } = await supabase
    .schema('atlas')
    .from('shift_day_notes')
    .select('id, on_date, body, created_at')
    .order('on_date', { ascending: false })
    .order('created_at', { ascending: true })
  if (error) throw new Error(error.message)
  return ((data ?? []) as Array<Record<string, unknown>>).flatMap((entry) => {
    if (typeof entry.id !== 'string' || typeof entry.on_date !== 'string') return []
    return [{
      id: entry.id,
      onDate: entry.on_date.slice(0, 10),
      body: typeof entry.body === 'string' ? entry.body : '',
      createdAt: typeof entry.created_at === 'string' ? entry.created_at : ''
    }]
  })
}

export function logAttendance(slotId: string, personId: string, kind: 'callout' | 'no_call_no_show', note: string): Promise<unknown> {
  return callRpc('fn_shift_log_attendance', {
    target_slot_id: slotId,
    target_person_id: personId,
    attendance_kind: kind,
    attendance_note: note
  })
}

export function offerDesignation(personId: string, designation: string): Promise<unknown> {
  return callRpc('fn_shift_offer_designation', { target_person_id: personId, designation })
}

export function offerSecondment(personId: string, host: string, startsOn: string, endsOn: string): Promise<unknown> {
  return callRpc('fn_shift_offer_secondment', {
    target_person_id: personId,
    host_organization: host,
    starts_on: startsOn,
    ends_on: endsOn || null
  })
}

export function respondNotice(noticeId: string, accept: boolean): Promise<unknown> {
  return callRpc('fn_shift_respond_notice', { target_notice_id: noticeId, accept })
}

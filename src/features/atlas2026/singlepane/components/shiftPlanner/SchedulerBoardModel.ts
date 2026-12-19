import type { DraftShift, RosterAssignment, WeekDraft, WeekStaff } from '../../data-access/calendarWeekRepository'
import type { ShiftKind } from '../../domain/shiftPlannerRules'

export interface BoardFilters {
  person: string
  position: ShiftKind | ''
  location: string
  group: string
}

export const clearBoardFilters: BoardFilters = { person: '', position: '', location: '', group: '' }

export function matchesRoster(person: string | null, filters: BoardFilters, assignment?: RosterAssignment) {
  return (!filters.person || filters.person === (person ?? 'open')) &&
    (!filters.location || filters.location === assignment?.work_location) &&
    (!filters.group || filters.group === assignment?.scheduling_group)
}

export function selectableShift(row: DraftShift, draft: WeekDraft) {
  const start = Date.parse(row.starts_at)
  return !row.completed_at && row.change !== 'cancel' && start >= Date.parse(draft.range_start) && start < Date.parse(draft.range_end)
}

export function eligibleForBatch(rows: DraftShift[], staff: WeekStaff) {
  if (!rows.length) return []
  const byKind = {
    respite: new Map(staff.respite.map(p => [p.personId, p])),
    warmline: new Map(staff.warmline.map(p => [p.personId, p]))
  }
  return staff[rows[0].kind].filter(p => rows.every(row => {
    const candidate = byKind[row.kind].get(p.personId)
    return candidate && candidate.standing !== 'separation_recommended' &&
      (candidate.standing !== 'schedule_removed' || row.sourced_by_person_id === candidate.personId)
  }))
}

// Date-only arithmetic counts calendar days even when the week crosses a clock change.
export function targetWeekOffset(sunday: string, target: string) {
  if (!target) return null
  const day = new Date(`${target}T00:00:00Z`)
  const source = Date.parse(`${sunday}T00:00:00Z`)
  const offset = (day.getTime() - source) / 86_400_000 - day.getUTCDay()
  return Number.isInteger(offset) ? offset : null
}

const dateTime = new Intl.DateTimeFormat(undefined, {
  year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short'
})
export function reviewTime(starts: string, ends: string) {
  return `${dateTime.format(new Date(starts))} – ${dateTime.format(new Date(ends))}`
}

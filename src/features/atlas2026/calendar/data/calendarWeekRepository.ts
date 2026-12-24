import { hasSupabaseConfig, supabase } from '@/lib/supabaseClient'
import type { ShiftKind, ShiftStatus } from '../domain/shiftPlannerRules'
import { loadEligibleStaff } from './shiftPlannerRepository'

export interface DraftShift {
  id: string
  kind: ShiftKind
  label: string
  starts_at: string
  ends_at: string
  assignee_person_id: string | null
  assignee_name: string | null
  on_call_person_id: string | null
  on_call_name: string | null
  sourced_by_person_id: string | null
  note: string | null
  completed_at: string | null
  status: ShiftStatus
  change: 'new' | 'revise' | 'cancel' | null
  conflicts: string[]
}

export type ShiftFields = Pick<DraftShift, 'kind' | 'label' | 'starts_at' | 'ends_at' | 'assignee_person_id' | 'on_call_person_id'>
export type WeekStaff = Awaited<ReturnType<typeof loadWeekStaff>>
export interface WeekDraft {
  id: string
  version: number
  range_start: string
  range_end: string
  stale: boolean
  can_undo_batch?: boolean
  rows: DraftShift[]
  busy: { person_id: string; starts_at: string; ends_at: string }[]
}

async function weekCall<T>(name: string, args: Record<string, unknown>): Promise<T> {
  if (!hasSupabaseConfig || !supabase) throw new Error('Supabase is not configured.')
  const { data, error } = await supabase.schema('atlas').rpc(name, args)
  if (error) throw new Error(error.message)
  if (data == null) throw new Error('No scheduler result returned.')
  return data as T
}

export async function loadWeekStaff() {
  const [respite, warmline] = await Promise.all([loadEligibleStaff('respite'), loadEligibleStaff('warmline')])
  return { respite, warmline }
}

export function openWeek(weekOf: string, zone: string) {
  return weekCall<WeekDraft>('fn_calendar_week_open', { week_of: weekOf, zone })
}

export function editWeek(draft: WeekDraft, operation: 'save' | 'preview' | 'undo' | 'cancel' | 'reset', slotId?: string, fields?: ShiftFields) {
  return weekCall<WeekDraft>('fn_calendar_week_edit', {
    draft_id: draft.id, expected_version: draft.version, operation, slot_id: slotId ?? null, fields: fields ?? {}
  })
}

export function publishWeek(draft: WeekDraft) {
  return weekCall<string>('fn_calendar_week_publish', { draft_id: draft.id, expected_version: draft.version })
}

export interface RosterAssignment {
  person_id: string
  work_location: string | null
  scheduling_group: string | null
  version: number
}

export function loadRosterAssignments() {
  return weekCall<RosterAssignment[]>('fn_calendar_roster_facets', {})
}

export function saveRosterAssignment(person: string, location: string, group: string, expectedVersion: number) {
  return weekCall<RosterAssignment>('fn_calendar_set_roster_facets', {
    roster_person: person, location_name: location.trim() || null, group_name: group.trim() || null, expected_version: expectedVersion
  })
}

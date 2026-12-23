import { hasSupabaseConfig, supabase } from '@/lib/supabaseClient'
import { respondNotice, type AvailabilitySet } from './shiftPlannerRepository'

export interface ImpactShift {
  id: string
  label: string
  startsAt: string
  endsAt: string
}

interface DatedRequest {
  id: string
  from: string
  through: string
  zone: string
  shifts: ImpactShift[]
}

export interface MyTimeOff extends DatedRequest {
  status: 'pending' | 'approved' | 'denied'
  privateNote: string | null
  decidedAt: string | null
  unreadNoticeId: string | null
}

export interface TeamTimeOff extends DatedRequest {
  personName: string | null
  status: 'pending' | 'approved'
}

export interface AvailabilityChange {
  personId: string
  personName: string | null
  version: number
  changedAt: string
  reviewed: boolean
  shifts: ImpactShift[]
}

export interface TeamAttention {
  availability: AvailabilityChange[]
  timeOff: TeamTimeOff[]
}

async function calendarCall<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  if (!supabase || !hasSupabaseConfig) throw new Error('Supabase is not configured.')
  const { data, error } = await supabase.schema('atlas').rpc(name, args)
  if (error) throw new Error(error.message)
  return data as T
}

export function previewAvailabilityImpact(set: AvailabilitySet, from: string, through: string): Promise<ImpactShift[]> {
  return calendarCall('fn_calendar_preview_availability', {
    set_zone: set.zone, repeats_weekly: set.weekly, until_date: set.until_date,
    blocks: set.blocks, first_day: from, last_day: through
  })
}

export function loadMyTimeOff(): Promise<MyTimeOff[]> {
  return calendarCall('fn_calendar_my_time_off')
}

export function loadTeamAttention(): Promise<TeamAttention> {
  return calendarCall('fn_calendar_team_attention')
}

export function requestTimeOff(requestId: string, from: string, through: string, zone: string, note: string): Promise<string> {
  return calendarCall('fn_calendar_request_time_off', {
    request_id: requestId, first_day: from, last_day: through, zone, private_note: note
  })
}

export function decideTimeOff(id: string, approve: boolean): Promise<string> {
  return calendarCall('fn_calendar_decide_time_off', { request_id: id, approve })
}

export function markAvailabilityReviewed(change: AvailabilityChange): Promise<void> {
  return calendarCall('fn_calendar_review_change', { owner_id: change.personId, expected_version: change.version })
}

export function markTimeOffDecisionRead(noticeId: string) {
  return respondNotice(noticeId, false)
}

import { supabase } from '@/lib/supabaseClient'
import {
  googleCalendarTestSummary, googleCalendarTestUrl, isGoogleCalendarTestId
} from '../../../../../supabase/functions/_shared/googleCalendarTest'

export { googleCalendarTestSummary }

export type GoogleCalendarTestWrite = 'enable' | 'disable' | 'revise' | 'confirm'

export type GoogleCalendarTestStatus = {
  enabled: true
  generation: string
  revision: number
  starts_at: string
  ends_at: string
  confirmed_revision: number | null
} | {
  enabled: false
  generation: null
  revision: number
  starts_at: null
  ends_at: null
  confirmed_revision: null
}

export class CalendarTestConflict extends Error {}

function isInstant(value: unknown): value is string {
  return typeof value === 'string' && /(?:Z|[+-]\d{2}:\d{2})$/i.test(value) && Number.isFinite(Date.parse(value))
}

function isTestStatus(value: unknown): value is GoogleCalendarTestStatus {
  if (!value || typeof value !== 'object') return false
  const { enabled, generation, revision, starts_at, ends_at, confirmed_revision } = value as Partial<GoogleCalendarTestStatus>
  if (enabled === false) {
    return generation === null && Number.isInteger(revision) && revision >= 0 &&
      starts_at === null && ends_at === null && confirmed_revision === null
  }
  return enabled === true && isGoogleCalendarTestId(generation) &&
    Number.isInteger(revision) && revision >= 1 && isInstant(starts_at) && isInstant(ends_at) &&
    Date.parse(ends_at) > Date.parse(starts_at) &&
    (confirmed_revision === null || (Number.isInteger(confirmed_revision) && confirmed_revision > 0 && confirmed_revision <= revision))
}

export function publicGoogleTestAddress(generation: string): string | null {
  try {
    return googleCalendarTestUrl(import.meta.env.VITE_SUPABASE_URL, generation)
  } catch {
    return null
  }
}

export async function requestGoogleCalendarTest(
  signal: AbortSignal,
  request: { action: 'status' } | { action: GoogleCalendarTestWrite; current: GoogleCalendarTestStatus }
): Promise<GoogleCalendarTestStatus> {
  if (!supabase) throw new Error('The calendar test service is not configured.')
  const args = request.action === 'status' ? { action: 'status' } : {
    action: request.action,
    expected_generation: request.current.generation,
    expected_revision: request.current.revision
  }
  const { data, error } = await supabase.schema('atlas').rpc('fn_admin_google_calendar_test', args).abortSignal(signal)
  if (error?.code === '40001') throw new CalendarTestConflict('Another administrator changed the test.')
  if (error?.code === '42501') throw new Error('System administrator access is required.')
  if (error) throw new Error('The calendar test service could not be reached.')
  if (!isTestStatus(data)) throw new Error('The calendar test service returned an unreadable status.')
  return data
}

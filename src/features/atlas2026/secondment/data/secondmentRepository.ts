/**
 * Secondment rows and their weekly schedule.
 */
import { hasSupabaseConfig, supabase } from '@/lib/supabaseClient'
import {
  TIER_FEATURE_UNAVAILABLE,
  loadPeopleNames,
  nullableText,
  integer,
  oneOf,
  personName,
  requireSupabase,
  text,
  throwOnError,
  unavailable,
  type TierFeatureList,
  type TierFeatureRow
} from '@/features/atlas2026/shared/tierFeatureSupport'

export type SecondmentStatus = 'planned' | 'active' | 'completed' | 'cancelled'

export interface SecondmentScheduleRow {
  id: string
  dayOfWeek: number
  startsTime: string
  endsTime: string
  location: string | null
}

export interface SecondmentRecord {
  id: string
  personId: string
  personName: string
  hostOrganization: string
  partnerId: string | null
  startsOn: string
  endsOn: string | null
  status: SecondmentStatus
  schedule: SecondmentScheduleRow[]
}

/** Reads `atlas.secondments` and nests each one's `atlas.secondment_schedule` rows ordered by day and start time. */
export async function listSecondments(): Promise<TierFeatureList<SecondmentRecord>> {
  if (!hasSupabaseConfig || !supabase) return TIER_FEATURE_UNAVAILABLE
  const { data, error } = await (supabase as any)
    .schema('atlas')
    .from('secondments')
    .select('id, person_id, host_organization, partner_id, starts_on, ends_on, status')
    .order('starts_on', { ascending: false })
  if (error) return unavailable('secondments', error)
  const rows = (data || []) as TierFeatureRow[]
  if (!rows.length) return { source: 'table', rows: [] }
  const [names, scheduleResult] = await Promise.all([
    loadPeopleNames(rows.map((row) => text(row.person_id))),
    (supabase as any)
      .schema('atlas')
      .from('secondment_schedule')
      .select('id, secondment_id, day_of_week, starts_time, ends_time, location')
      .in('secondment_id', rows.map((row) => text(row.id)))
      .order('day_of_week', { ascending: true })
      .order('starts_time', { ascending: true })
  ])
  if (scheduleResult.error) console.warn('secondment_schedule read failed', scheduleResult.error.message)
  const scheduleBySecondment = new Map<string, SecondmentScheduleRow[]>()
  for (const row of ((scheduleResult.data || []) as TierFeatureRow[])) {
    const secondmentId = text(row.secondment_id)
    const current = scheduleBySecondment.get(secondmentId) || []
    current.push({
      id: text(row.id),
      dayOfWeek: integer(row.day_of_week) ?? 0,
      startsTime: text(row.starts_time),
      endsTime: text(row.ends_time),
      location: nullableText(row.location)
    })
    scheduleBySecondment.set(secondmentId, current)
  }
  return {
    source: 'table',
    rows: rows.map((row) => ({
      id: text(row.id),
      personId: text(row.person_id),
      personName: personName(names, text(row.person_id)),
      hostOrganization: text(row.host_organization),
      partnerId: nullableText(row.partner_id),
      startsOn: text(row.starts_on),
      endsOn: nullableText(row.ends_on),
      status: oneOf<SecondmentStatus>(row.status, ['planned', 'active', 'completed', 'cancelled'], 'planned'),
      schedule: scheduleBySecondment.get(text(row.id)) || []
    }))
  }
}

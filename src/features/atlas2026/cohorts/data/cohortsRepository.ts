/**
 * Intentional Peer Support (IPS) cohort tables and Remote Procedure Calls (RPCs).
 */
import { hasSupabaseConfig, supabase } from '@/lib/supabaseClient'
import {
  TIER_FEATURE_UNAVAILABLE,
  loadPeopleNames,
  nullableText,
  oneOf,
  personName,
  requireSupabase,
  text,
  throwOnError,
  unavailable,
  type TierFeatureList,
  type TierFeatureRow
} from '@/features/atlas2026/shared/tierFeatureSupport'

export type IpsCohortStatus = 'planned' | 'active' | 'completed'

export interface IpsCohortRecord {
  id: string
  name: string
  startsOn: string | null
  endsOn: string | null
  status: IpsCohortStatus
}

export type IpsCohortEnrollmentStatus = 'enrolled' | 'completed' | 'withdrawn'

export interface IpsCohortEnrollmentRecord {
  id: string
  cohortId: string
  personId: string
  personName: string
  enrolledAtIso: string
  enrolledByPersonId: string | null
  status: IpsCohortEnrollmentStatus
}

/** Reads `atlas.ips_cohorts`, newest start date first. */
export async function listCohorts(): Promise<TierFeatureList<IpsCohortRecord>> {
  if (!hasSupabaseConfig || !supabase) return TIER_FEATURE_UNAVAILABLE
  const { data, error } = await (supabase as any)
    .schema('atlas')
    .from('ips_cohorts')
    .select('id, name, starts_on, ends_on, status')
    .order('starts_on', { ascending: false, nullsFirst: false })
  if (error) return unavailable('ips_cohorts', error)
  return {
    source: 'table',
    rows: ((data || []) as TierFeatureRow[]).map((row) => ({
      id: text(row.id),
      name: text(row.name),
      startsOn: nullableText(row.starts_on),
      endsOn: nullableText(row.ends_on),
      status: oneOf<IpsCohortStatus>(row.status, ['planned', 'active', 'completed'], 'planned')
    }))
  }
}

/** Reads `atlas.ips_cohort_enrollments` with person names, newest enrollment first. */
export async function listCohortEnrollments(): Promise<TierFeatureList<IpsCohortEnrollmentRecord>> {
  if (!hasSupabaseConfig || !supabase) return TIER_FEATURE_UNAVAILABLE
  const { data, error } = await (supabase as any)
    .schema('atlas')
    .from('ips_cohort_enrollments')
    .select('id, cohort_id, person_id, enrolled_at, enrolled_by, status')
    .order('enrolled_at', { ascending: false })
  if (error) return unavailable('ips_cohort_enrollments', error)
  const rows = (data || []) as TierFeatureRow[]
  const names = await loadPeopleNames(rows.map((row) => text(row.person_id)))
  return {
    source: 'table',
    rows: rows.map((row) => ({
      id: text(row.id),
      cohortId: text(row.cohort_id),
      personId: text(row.person_id),
      personName: personName(names, text(row.person_id)),
      enrolledAtIso: text(row.enrolled_at),
      enrolledByPersonId: nullableText(row.enrolled_by),
      status: oneOf<IpsCohortEnrollmentStatus>(row.status, ['enrolled', 'completed', 'withdrawn'], 'enrolled')
    }))
  }
}

/** Inserts an `atlas.ips_cohorts` row (RLS: `supervision.give`) and returns its id. */
export async function createCohort(input: { name: string; startsOn: string | null; endsOn: string | null }): Promise<string> {
  const client = requireSupabase()
  const { data, error } = await client
    .schema('atlas')
    .from('ips_cohorts')
    .insert({ name: input.name.trim(), starts_on: input.startsOn || null, ends_on: input.endsOn || null })
    .select('id')
    .single()
  throwOnError(error, 'Unable to create the cohort.')
  return text((data as TierFeatureRow | null)?.id)
}

/** Calls `fn_enroll_in_cohort(cohort_id, target_person_id)`; the database trigger moves an active t1 to t2. */
export async function enrollInCohort(cohortId: string, personId: string): Promise<string> {
  const client = requireSupabase()
  const { data, error } = await client.schema('atlas').rpc('fn_enroll_in_cohort', { cohort_id: cohortId, target_person_id: personId })
  throwOnError(error, 'Unable to enroll the person in the cohort.')
  return text(data)
}

/**
 * Sponsorship tables and Remote Procedure Calls (RPCs).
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

export { resolveViewerPersonId } from '@/features/atlas2026/shared/tierFeatureSupport'

export type SponsorshipStatus = 'active' | 'ended'

export interface SponsorshipRecord {
  id: string
  sponsorPersonId: string
  sponsorName: string
  sponsoredPersonId: string
  sponsoredName: string
  status: SponsorshipStatus
  startedAtIso: string
  endedAtIso: string | null
  note: string | null
}

/** Reads `atlas.sponsorships` with both names; RLS returns the caller's own rows or every row for `sponsorship.give`. */
export async function listSponsorships(): Promise<TierFeatureList<SponsorshipRecord>> {
  if (!hasSupabaseConfig || !supabase) return TIER_FEATURE_UNAVAILABLE
  const { data, error } = await (supabase as any)
    .schema('atlas')
    .from('sponsorships')
    .select('id, sponsor_person_id, sponsored_person_id, status, started_at, ended_at, note')
    .order('started_at', { ascending: false })
  if (error) return unavailable('sponsorships', error)
  const rows = (data || []) as TierFeatureRow[]
  const names = await loadPeopleNames(rows.flatMap((row) => [text(row.sponsor_person_id), text(row.sponsored_person_id)]))
  return {
    source: 'table',
    rows: rows.map((row) => ({
      id: text(row.id),
      sponsorPersonId: text(row.sponsor_person_id),
      sponsorName: personName(names, text(row.sponsor_person_id)),
      sponsoredPersonId: text(row.sponsored_person_id),
      sponsoredName: personName(names, text(row.sponsored_person_id)),
      status: oneOf<SponsorshipStatus>(row.status, ['active', 'ended'], 'active'),
      startedAtIso: text(row.started_at),
      endedAtIso: nullableText(row.ended_at),
      note: nullableText(row.note)
    }))
  }
}

/** Calls `fn_create_sponsorship(sponsor_person_id, sponsored_person_id)` and returns the sponsorship id. */
export async function createSponsorship(sponsorPersonId: string, sponsoredPersonId: string): Promise<string> {
  const client = requireSupabase()
  const { data, error } = await client
    .schema('atlas')
    .rpc('fn_create_sponsorship', { sponsor_person_id: sponsorPersonId, sponsored_person_id: sponsoredPersonId })
  throwOnError(error, 'Unable to create the sponsorship.')
  return text(data)
}

/** Updates the sponsorship row to `ended` with `ended_at` now. */
export async function endSponsorship(sponsorshipId: string): Promise<void> {
  const client = requireSupabase()
  const { error } = await client
    .schema('atlas')
    .from('sponsorships')
    .update({ status: 'ended', ended_at: new Date().toISOString() })
    .eq('id', sponsorshipId)
  throwOnError(error, 'Unable to end the sponsorship.')
}

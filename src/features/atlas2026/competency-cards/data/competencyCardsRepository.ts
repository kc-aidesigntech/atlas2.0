/**
 * Competency card catalog, earned cards, and the issue Remote Procedure Call (RPC).
 */
import { isTierKey, type TierKey } from '@/features/atlas2026/shared/tiers'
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

export interface CompetencyCardRecord {
  id: string
  cardKey: string
  title: string
  description: string | null
  tierMin: TierKey | null
}

export interface PersonCompetencyCardRecord {
  id: string
  personId: string
  personName: string
  cardId: string
  cardKey: string
  cardTitle: string
  earnedAtIso: string
  issuedByPersonId: string | null
  issuedByName: string | null
  assessmentId: string | null
  note: string | null
}

export interface CompetencyAssessmentOption {
  id: string
  navigatorPersonId: string
  assessedAtIso: string
}

/** Reads the `atlas.competency_cards` catalog ordered by card key. */
export async function listCompetencyCards(): Promise<TierFeatureList<CompetencyCardRecord>> {
  if (!hasSupabaseConfig || !supabase) return TIER_FEATURE_UNAVAILABLE
  const { data, error } = await (supabase as any)
    .schema('atlas')
    .from('competency_cards')
    .select('id, card_key, title, description, tier_min')
    .order('card_key', { ascending: true })
  if (error) return unavailable('competency_cards', error)
  return {
    source: 'table',
    rows: ((data || []) as TierFeatureRow[]).map((row) => ({
      id: text(row.id),
      cardKey: text(row.card_key),
      title: text(row.title),
      description: nullableText(row.description),
      tierMin: isTierKey(row.tier_min) ? row.tier_min : null
    }))
  }
}

/** Reads `atlas.people_competency_cards` joined to the catalog, newest first; `personId` narrows to one person. */
export async function listPersonCompetencyCards(personId?: string): Promise<TierFeatureList<PersonCompetencyCardRecord>> {
  if (!hasSupabaseConfig || !supabase) return TIER_FEATURE_UNAVAILABLE
  let query = (supabase as any)
    .schema('atlas')
    .from('people_competency_cards')
    .select('id, person_id, card_id, earned_at, issued_by_person_id, assessment_id, note, competency_cards(card_key, title)')
    .order('earned_at', { ascending: false })
  if (personId) query = query.eq('person_id', personId)
  const { data, error } = await query
  if (error) return unavailable('people_competency_cards', error)
  const rows = (data || []) as TierFeatureRow[]
  const names = await loadPeopleNames(rows.flatMap((row) => [text(row.person_id), text(row.issued_by_person_id)]))
  return {
    source: 'table',
    rows: rows.map((row) => {
      const card = (row.competency_cards || {}) as TierFeatureRow
      return {
        id: text(row.id),
        personId: text(row.person_id),
        personName: personName(names, text(row.person_id)),
        cardId: text(row.card_id),
        cardKey: text(card.card_key),
        cardTitle: text(card.title) || text(card.card_key) || 'card',
        earnedAtIso: text(row.earned_at),
        issuedByPersonId: nullableText(row.issued_by_person_id),
        issuedByName: nullableText(row.issued_by_person_id) ? personName(names, text(row.issued_by_person_id)) : null,
        assessmentId: nullableText(row.assessment_id),
        note: nullableText(row.note)
      }
    })
  }
}

/** Reads `atlas.navigator_competency_assessments` for one navigator; the ids feed `fn_issue_competency_card.assessment_id`. */
export async function listCompetencyAssessmentsForPerson(personId: string): Promise<TierFeatureList<CompetencyAssessmentOption>> {
  if (!hasSupabaseConfig || !supabase || !personId) return TIER_FEATURE_UNAVAILABLE
  const { data, error } = await (supabase as any)
    .schema('atlas')
    .from('navigator_competency_assessments')
    .select('id, navigator_person_id, assessed_at')
    .eq('navigator_person_id', personId)
    .order('assessed_at', { ascending: false })
  if (error) return unavailable('navigator_competency_assessments', error)
  return {
    source: 'table',
    rows: ((data || []) as TierFeatureRow[]).map((row) => ({
      id: text(row.id),
      navigatorPersonId: text(row.navigator_person_id),
      assessedAtIso: text(row.assessed_at)
    }))
  }
}

/** Calls `fn_issue_competency_card(target_person_id, card_id, assessment_id)` and returns the earned-card row id. */
export async function issueCompetencyCard(personId: string, cardId: string, assessmentId: string | null = null): Promise<string> {
  const client = requireSupabase()
  const { data, error } = await client
    .schema('atlas')
    .rpc('fn_issue_competency_card', { target_person_id: personId, card_id: cardId, assessment_id: assessmentId })
  throwOnError(error, 'Unable to issue the competency card.')
  return text(data)
}

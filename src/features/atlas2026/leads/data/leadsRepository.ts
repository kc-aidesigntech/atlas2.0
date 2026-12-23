/**
 * Lead pickup, claim, admit, and upsert Remote Procedure Calls (RPCs).
 */
import { enrichAdmittedReferral } from '@/features/atlas2026/singlepane/data-access/admittedReferralInference'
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

export type LeadStage = 'new' | 'contacted' | 'engaged' | 'referred' | 'closed'

export const LEAD_STAGES: LeadStage[] = ['new', 'contacted', 'engaged', 'referred', 'closed']

export interface LeadRecord {
  id: string
  personId: string | null
  displayName: string
  phone: string | null
  email: string | null
  source: string | null
  stage: LeadStage
  ownerPersonId: string | null
  ownerName: string | null
  notes: string | null
  lastContactAtIso: string | null
  updatedAtIso: string
  coverageName: string | null
  insuranceNumber: string | null
  /** `needed` queues a single case agreement (SCA). `cleared` lets the lead be referred. */
  scaStatus: 'needed' | 'cleared' | null
}

/** Keys `fn_upsert_lead` reads from its payload. `id` present means update. */
export interface LeadUpsertInput {
  id?: string
  personId?: string | null
  displayName?: string
  phone?: string | null
  email?: string | null
  source?: string | null
  stage?: LeadStage
  ownerPersonId?: string | null
  notes?: string | null
  lastContactAtIso?: string | null
  coverageName?: string | null
  insuranceNumber?: string | null
  scaStatus?: 'needed' | 'cleared' | null
}

/** Unowned rows contain pickup fields only; owned details are scoped by the database. */
export async function listLeads(): Promise<TierFeatureList<LeadRecord>> {
  if (!hasSupabaseConfig || !supabase) return TIER_FEATURE_UNAVAILABLE
  const atlas = (supabase as any).schema('atlas')
  const [detail, cards] = await Promise.all([
    atlas.from('leads')
      .select('id,person_id,display_name,phone,email,source,stage,owner_person_id,notes,last_contact_at,updated_at,coverage_name,insurance_number,sca_status')
      .not('owner_person_id', 'is', null).order('updated_at', { ascending: false }),
    atlas.rpc('fn_lead_pickup_cards')
  ])
  const error = detail.error || cards.error
  if (error) return unavailable('leads', error)
  const byId = new Map<string, TierFeatureRow>()
  for (const row of [...(cards.data ?? []), ...(detail.data ?? [])]) byId.set(text(row.id), row)
  const rows = [...byId.values()].sort((a, b) => text(b.updated_at).localeCompare(text(a.updated_at)))
  const names = await loadPeopleNames(rows.map((row) => text(row.owner_person_id)))
  return {
    source: 'table',
    rows: rows.map((row) => ({
      id: text(row.id),
      personId: nullableText(row.person_id),
      displayName: text(row.display_name),
      phone: nullableText(row.phone),
      email: nullableText(row.email),
      source: nullableText(row.source),
      stage: oneOf<LeadStage>(row.stage, LEAD_STAGES, 'new'),
      ownerPersonId: nullableText(row.owner_person_id),
      ownerName: nullableText(row.owner_person_id) ? personName(names, text(row.owner_person_id)) : null,
      notes: nullableText(row.notes),
      lastContactAtIso: nullableText(row.last_contact_at),
      updatedAtIso: text(row.updated_at),
      coverageName: nullableText(row.coverage_name),
      insuranceNumber: nullableText(row.insurance_number),
      scaStatus: row.sca_status === 'needed' || row.sca_status === 'cleared' ? row.sca_status : null
    }))
  }
}

/** Calls `fn_upsert_lead(payload)`; only the keys present in `input` are sent, so an update leaves other columns alone. */
export async function upsertLead(input: LeadUpsertInput): Promise<string> {
  const client = requireSupabase()
  const payload: Record<string, unknown> = {}
  if (input.id !== undefined) payload.id = input.id
  if (input.personId !== undefined) payload.person_id = input.personId
  if (input.displayName !== undefined) payload.display_name = input.displayName
  if (input.phone !== undefined) payload.phone = input.phone
  if (input.email !== undefined) payload.email = input.email
  if (input.source !== undefined) payload.source = input.source
  if (input.stage !== undefined) payload.stage = input.stage
  if (input.ownerPersonId !== undefined) payload.owner_person_id = input.ownerPersonId
  if (input.notes !== undefined) payload.notes = input.notes
  if (input.lastContactAtIso !== undefined) payload.last_contact_at = input.lastContactAtIso
  if (input.coverageName !== undefined) payload.coverage_name = input.coverageName
  if (input.insuranceNumber !== undefined) payload.insurance_number = input.insuranceNumber
  if (input.scaStatus !== undefined) payload.sca_status = input.scaStatus
  const { data, error } = await client.schema('atlas').rpc('fn_upsert_lead', { payload })
  throwOnError(error, 'Unable to save the lead.')
  return text(data)
}

/** Calls `fn_claim_lead`; the signed-in person becomes the owner of an unowned lead. */
export async function claimLead(leadId: string): Promise<void> {
  const client = requireSupabase()
  const { error } = await client.schema('atlas').rpc('fn_claim_lead', { lead_id: leadId })
  throwOnError(error, 'Unable to pick up the lead.')
}

/** Calls `fn_admit_lead`; coverage and the agreement must already be ready. Returns the enrollee person id. */
export async function admitLead(leadId: string): Promise<string> {
  const client = requireSupabase()
  const { data, error } = await client.schema('atlas').rpc('fn_admit_lead', { lead_id: leadId })
  throwOnError(error, 'Unable to admit the lead.')
  if (data) await enrichAdmittedReferral(leadId)
  return text(data)
}

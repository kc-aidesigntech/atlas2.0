/**
 * Reads `atlas.ipscc_domain_crosswalk` and the caller's Intentional Peer
 * Support Core Competencies (IPSCC) strain Remote Procedure Call (RPC).
 * Row-Level Security (RLS) lets every signed-in person read the crosswalk.
 * The RPC returns only the caller's aggregates.
 */
import type { IpsccCompetencyKey } from '@/features/atlas2026/shared/contracts'
import {
  DEFAULT_IPSCC_DOMAIN_CROSSWALK,
  isDomainLoadBucket,
  isIpsccCompetencyKey,
  type IpsccDomainCrosswalkRow
} from '@/features/atlas2026/wallet/domain/ipsccDomainStrain'
import { hasSupabaseConfig, isSinglePaneSupabaseBootstrapEnabled, supabase } from '@/lib/supabaseClient'

type Row = Record<string, unknown>

export interface IpsccDomainStrainRpcRow {
  competencyKey: IpsccCompetencyKey
  selfMovingAverage: number | null
  selfLastThree: number[]
  enrolleeMovingAverage: number | null
  enrolleeLastThree: number[]
  enrolleeSubmissionCount: number
  enrolleeAveragesRevealed: boolean
}

function atlas() {
  if (!hasSupabaseConfig || !supabase || !isSinglePaneSupabaseBootstrapEnabled) return null
  return (supabase as any).schema('atlas')
}

function asNumber(value: unknown): number | null {
  const parsed = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN
  return Number.isFinite(parsed) ? parsed : null
}

function asNumberList(value: unknown): number[] {
  if (!Array.isArray(value)) return []
  return value.map(asNumber).filter((item): item is number => item !== null)
}

function parseCrosswalkRow(row: Row): IpsccDomainCrosswalkRow | null {
  if (!isIpsccCompetencyKey(row.competency_key) || !isDomainLoadBucket(row.mapped_domain)) return null
  const competencyNumber = asNumber(row.competency_number)
  const sortOrder = asNumber(row.sort_order)
  const pocItemIndexes = asNumberList(row.poc_item_indexes)
  if (competencyNumber === null || sortOrder === null || !pocItemIndexes.length) return null
  const fallback = DEFAULT_IPSCC_DOMAIN_CROSSWALK.find((entry) => entry.competencyKey === row.competency_key)
  return {
    competencyKey: row.competency_key,
    competencyNumber,
    label: typeof row.label === 'string' && row.label.trim() ? row.label : fallback?.label || row.competency_key,
    mappedDomain: row.mapped_domain,
    pocItemIndexes,
    sortOrder
  }
}

export async function loadIpsccDomainCrosswalk(): Promise<IpsccDomainCrosswalkRow[]> {
  const client = atlas()
  if (!client) return DEFAULT_IPSCC_DOMAIN_CROSSWALK
  const { data, error } = await client.from('ipscc_domain_crosswalk').select('competency_key,competency_number,label,mapped_domain,poc_item_indexes,sort_order').order('sort_order')
  if (error) throw error
  const rows = (data || []).map(parseCrosswalkRow).filter((row): row is IpsccDomainCrosswalkRow => row !== null)
  return rows.length === 10 ? rows : DEFAULT_IPSCC_DOMAIN_CROSSWALK
}

export async function loadMyIpsccDomainStrain(): Promise<IpsccDomainStrainRpcRow[]> {
  const client = atlas()
  if (!client) return []
  const { data, error } = await client.rpc('fn_my_ipscc_domain_strain')
  if (error) throw error
  return (data || []).flatMap((row: Row) => {
    if (!isIpsccCompetencyKey(row.competency_key)) return []
    return [{
      competencyKey: row.competency_key,
      selfMovingAverage: asNumber(row.self_moving_average),
      selfLastThree: asNumberList(row.self_last_three),
      enrolleeMovingAverage: asNumber(row.enrollee_moving_average),
      enrolleeLastThree: asNumberList(row.enrollee_last_three),
      enrolleeSubmissionCount: asNumber(row.enrollee_submission_count) ?? 0,
      enrolleeAveragesRevealed: row.enrollee_averages_revealed === true
    }]
  })
}

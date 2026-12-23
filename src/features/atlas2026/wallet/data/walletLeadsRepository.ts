/**
 * Wallet pad lead rows from `fn_my_wallet_leads`. The pad shows these names
 * without opening the leads screen.
 */
import {
  nullableText,
  oneOf,
  requireSupabase,
  text,
  throwOnError,
  type TierFeatureRow
} from '@/features/atlas2026/shared/tierFeatureSupport'

const WALLET_LEAD_STAGES = ['new', 'contacted', 'engaged', 'referred', 'closed'] as const

export async function listMyWalletLeads() {
  const client = requireSupabase()
  const { data, error } = await client.schema('atlas').rpc('fn_my_wallet_leads')
  throwOnError(error, 'Unable to load your leads.')
  return ((data ?? []) as TierFeatureRow[]).map((row) => ({
    id: text(row.id),
    displayName: text(row.display_name),
    stage: oneOf(row.stage, WALLET_LEAD_STAGES, 'new'),
    coverageName: nullableText(row.coverage_name),
    scaStatus: row.sca_status === 'needed' || row.sca_status === 'cleared' ? row.sca_status : null
  }))
}

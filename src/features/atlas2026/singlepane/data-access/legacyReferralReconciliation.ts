import { captureWorkspaceSession } from '@/auth/workspacePrivacy'
import { hasSupabaseConfig, supabase } from '@/lib/supabaseClient'

const LEGACY_KEY = 'atlas2026.public.referral-queue.v1'

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
  if (value !== null && typeof value === 'object') {
    const object = value as Record<string, unknown>
    return `{${Object.keys(object).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(object[key])}`).join(',')}}`
  }
  return JSON.stringify(value)
}

export async function confirmLegacyDeviceReferrals(): Promise<'absent' | 'removed' | 'retained'> {
  const owner = captureWorkspaceSession()
  if (!owner.accountId || !hasSupabaseConfig || !supabase) return 'retained'
  try {
    const atlas = (supabase as any).schema('atlas')
    const auth = await atlas.rpc('fn_is_system_admin')
    if (auth.error || auth.data !== true || owner !== captureWorkspaceSession()) return 'retained'
    const storage = window.localStorage
    const before = storage.getItem(LEGACY_KEY)
    if (before === null) return 'absent'
    const rows: unknown = JSON.parse(before)
    if (!Array.isArray(rows) || !rows.length) return 'retained'
    for (const row of rows) {
      if (!row || typeof row.id !== 'string' || !/^pickup-(referral|inquiry)-[a-z0-9-]+$/.test(row.id)) return 'retained'
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonicalJson(row)))
      if (owner !== captureWorkspaceSession()) return 'retained'
      const hex = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
      const { data, error } = await atlas.rpc('fn_confirm_legacy_referral', { p_record_id: row.id, p_digest: hex })
      if (error || data !== true) return 'retained'
    }
    if (owner !== captureWorkspaceSession() || storage.getItem(LEGACY_KEY) !== before) return 'retained'
    // Nothing rewrites the old array: one unknown entry preserves the entire original.
    storage.removeItem(LEGACY_KEY)
    return 'removed'
  } catch {
    return 'retained'
  }
}

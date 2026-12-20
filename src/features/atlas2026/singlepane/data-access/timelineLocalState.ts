import type { TimelineConfig } from '@/features/atlas2026/shared/contracts'
import { hasSupabaseConfig, supabase } from '@/lib/supabaseClient'

function records() {
  if (!hasSupabaseConfig || !supabase) throw new Error('Sign in to load timeline settings.')
  return (supabase as any).schema('atlas')
}

export async function loadTimelineConfigs(): Promise<Record<string, TimelineConfig>> {
  if (!hasSupabaseConfig || !supabase) return {}
  const { data, error } = await records().from('enrollee_timeline_configs').select('enrollee_id,enrollment_id,payload')
  if (error) throw error
  const normalized: Record<string, TimelineConfig> = {}
  for (const row of data || []) {
    const payload = row.payload as TimelineConfig | null
    if (!row.enrollee_id || !payload) continue
    // Bootstrap still looks up enrollment and enrollee aliases from the same row.
    normalized[`enrollee:${row.enrollee_id}`] = payload
    normalized[row.enrollee_id] = payload
    if (row.enrollment_id) normalized[`enrollment:${row.enrollment_id}`] = payload
  }
  return normalized
}

export async function saveTimelineConfig(
  ids: { enrolleeId: string; enrollmentId?: string | null },
  config: TimelineConfig
): Promise<TimelineConfig> {
  const enrollmentId = ids.enrollmentId?.trim() || null
  const { error } = await records().from('enrollee_timeline_configs').upsert(
    { enrollee_id: ids.enrolleeId, enrollment_id: enrollmentId, payload: config },
    { onConflict: 'enrollee_id' }
  )
  if (error) throw error
  const verify = await records().from('enrollee_timeline_configs').select('payload').eq('enrollee_id', ids.enrolleeId).maybeSingle()
  if (verify.error) throw verify.error
  if (!verify.data?.payload || verify.data.payload.planStartIso !== config.planStartIso) {
    throw new Error(`Timeline config verification failed for enrollee ${ids.enrolleeId}.`)
  }
  return config
}

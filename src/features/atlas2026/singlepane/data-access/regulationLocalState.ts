import type {
  IntervalCadence,
  RegulationReviewEnrolleeSetting,
  RegulationReviewSettings
} from '@/features/atlas2026/shared/contracts'
import {
  loadLatestConfigPayload,
  upsertConfigPayload
} from '@/features/atlas2026/singlepane/data-access/configDocumentPersistence'
import { hasSupabaseConfig, supabase } from '@/lib/supabaseClient'

const REGULATION_REVIEW_SETTINGS_CONFIG_KEY = 'regulation_review_settings'
let loadedEnrolleeSettingIds = new Set<string>()

function records() {
  if (!hasSupabaseConfig || !supabase) throw new Error('A database connection is required to save review settings.')
  return (supabase as any).schema('atlas')
}

function normalizeIntervalCadence(value: unknown, fallback: IntervalCadence): IntervalCadence {
  return value === 'weekly' || value === 'monthly' || value === 'quarterly' ? value : fallback
}

export function getDefaultRegulationReviewSettings(): RegulationReviewSettings {
  return {
    // Client mandate: the review is weekly and active by default for new enrollees.
    defaultCadence: 'weekly',
    isActiveForNewEnrollees: true,
    enrolleeSettings: {},
    updatedAtIso: new Date().toISOString()
  }
}

function normalizeEnrolleeSetting(
  payload: Partial<RegulationReviewEnrolleeSetting> | null | undefined,
  enrolleeId: string
): RegulationReviewEnrolleeSetting {
  return {
    enrolleeId,
    enrolleeName: String(payload?.enrolleeName || '').trim(),
    // Missing flags stay active so partial records cannot silently disable reviews.
    isActive: payload?.isActive !== false,
    cadence: payload?.cadence === 'weekly' || payload?.cadence === 'monthly' || payload?.cadence === 'quarterly'
      ? payload.cadence
      : null,
    updatedAtIso: payload?.updatedAtIso || new Date().toISOString()
  }
}

export function normalizeRegulationReviewSettings(
  payload: Partial<RegulationReviewSettings> | null | undefined
): RegulationReviewSettings {
  const fallback = getDefaultRegulationReviewSettings()
  const rawEntries = payload?.enrolleeSettings && typeof payload.enrolleeSettings === 'object'
    ? payload.enrolleeSettings
    : {}
  return {
    defaultCadence: normalizeIntervalCadence(payload?.defaultCadence, fallback.defaultCadence),
    isActiveForNewEnrollees: payload?.isActiveForNewEnrollees !== false,
    enrolleeSettings: Object.fromEntries(Object.entries(rawEntries)
      .filter(([id]) => String(id).trim())
      .map(([id, entry]) => [id, normalizeEnrolleeSetting(entry as Partial<RegulationReviewEnrolleeSetting>, id)])),
    updatedAtIso: payload?.updatedAtIso || fallback.updatedAtIso
  }
}

export async function loadRegulationReviewSettings(): Promise<RegulationReviewSettings> {
  const { payload, error } = await loadLatestConfigPayload<Partial<RegulationReviewSettings>>(REGULATION_REVIEW_SETTINGS_CONFIG_KEY)
  if (error) throw error
  const defaults = normalizeRegulationReviewSettings({ ...payload, enrolleeSettings: {} })
  if (!hasSupabaseConfig || !supabase) return defaults
  const scoped = await records().from('enrollee_regulation_review_settings').select('enrollee_id,payload')
  if (scoped.error) throw scoped.error
  const enrolleeSettings = Object.fromEntries((scoped.data || []).flatMap((row: { enrollee_id?: string; payload?: Partial<RegulationReviewEnrolleeSetting> }) => {
    return row.enrollee_id ? [[row.enrollee_id, normalizeEnrolleeSetting(row.payload, row.enrollee_id)]] : []
  }))
  loadedEnrolleeSettingIds = new Set(Object.keys(enrolleeSettings))
  return { ...defaults, enrolleeSettings }
}

export async function saveRegulationReviewSettings(settings: RegulationReviewSettings): Promise<RegulationReviewSettings> {
  const normalized = normalizeRegulationReviewSettings({ ...settings, updatedAtIso: new Date().toISOString() })
  const defaults = { ...normalized, enrolleeSettings: {} }
  const error = await upsertConfigPayload(REGULATION_REVIEW_SETTINGS_CONFIG_KEY, defaults)
  if (error) throw error
  const atlas = records()
  const rows = Object.values(normalized.enrolleeSettings)
  if (rows.length) {
    const written = await atlas.from('enrollee_regulation_review_settings').upsert(
      rows.map((row) => ({ enrollee_id: row.enrolleeId, payload: row })),
      { onConflict: 'enrollee_id' }
    )
    if (written.error) throw written.error
  }
  const nextIds = new Set(rows.map((row) => row.enrolleeId))
  const removed = [...loadedEnrolleeSettingIds].filter((id) => !nextIds.has(id))
  if (removed.length) {
    const deleted = await atlas.from('enrollee_regulation_review_settings').delete().in('enrollee_id', removed)
    if (deleted.error) throw deleted.error
  }
  loadedEnrolleeSettingIds = nextIds
  return loadRegulationReviewSettings()
}

import { supabase } from '@/lib/supabaseClient'
import { inferZCodesForReferral } from '@/services/atlas2026/inferZCodesService'
import { upsertEnrollmentInferredZCodes } from './enrollmentAssignmentRepository'

/** Admission has already committed. A missing input, denied write or unavailable model cannot undo it. */
export async function enrichAdmittedReferral(leadId: string): Promise<void> {
  if (!supabase) return
  try {
    const { data, error } = await (supabase as any).schema('atlas')
      .rpc('fn_admitted_referral_inference', { p_lead_id: leadId })
    if (error) throw new Error('Referral source unavailable')
    const row = Array.isArray(data) ? data[0] : null
    if (!row?.enrollment_id) return
    const result = await inferZCodesForReferral({
      situationCategories: Array.isArray(row.situation_categories)
        ? row.situation_categories.filter((item: unknown) => typeof item === 'string' && item.trim()).map((item: string) => item.trim()) : [],
      backgroundNotes: typeof row.background_notes === 'string' ? row.background_notes : ''
    })
    await upsertEnrollmentInferredZCodes(row.enrollment_id, result.zCodes,
      result.fallback ? 'atlas_referral_local' : 'atlas_referral_processor')
  } catch {
    console.warn('Admission completed; optional referral classification was not saved.')
  }
}

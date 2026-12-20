import { listLatestCompletedEnrolleeBurdenSubmissions } from '@atlas/shared'
import type { EnrolleeBurdenSurveySubmissionRecord } from '@/features/atlas2026/shared/contracts'
import { hasSupabaseConfig, supabase } from '@/lib/supabaseClient'

export async function loadLatestEnrolleeBurdenSurveySubmissions(): Promise<
  EnrolleeBurdenSurveySubmissionRecord[]
> {
  if (!hasSupabaseConfig || !supabase) {
    return []
  }

  return listLatestCompletedEnrolleeBurdenSubmissions(supabase)
}

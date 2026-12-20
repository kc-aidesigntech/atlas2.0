import type {
  RegulationTestAnswer,
  RegulationTestSubmissionInput,
  RegulationTestSubmissionRecord,
  RegulationTestType
} from '@/features/atlas2026/shared/contracts'
import { hasSupabaseConfig, supabase } from '@/lib/supabaseClient'
import { computeAssessmentScoreSummary } from '@/features/atlas2026/singlepane/data/assessmentCatalog'
import {
  isRegulationCadenceInstrument,
  type RegulationCadenceInstrument,
  type RegulationInstrumentCompletionMap
} from '@/features/atlas2026/singlepane/data/regulationCadence'

function computePassThreshold(testType: RegulationTestType, answers: RegulationTestAnswer[]) {
  return computeAssessmentScoreSummary(testType, answers).passThreshold
}

function computeScore(testType: RegulationTestType, answers: RegulationTestAnswer[]) {
  return computeAssessmentScoreSummary(testType, answers).gateScore
}

function mapSubmissionRow(
  submission: {
    id: string
    draft_key: string
    enrollee_id: string
    enrollment_id: string | null
    test_type: RegulationTestType
    status: 'draft' | 'completed'
    submitted_at: string
    updated_at: string
    enrollee_name: string
    enrollee_case_id: string
    enrollee_email: string
    total_score: number | null
    pass_threshold: number
    passed: boolean | null
  },
  answers: RegulationTestAnswer[]
): RegulationTestSubmissionRecord {
  return {
    id: submission.id,
    draftKey: submission.draft_key || submission.id,
    enrolleeId: submission.enrollee_id,
    enrollmentId: submission.enrollment_id || null,
    testType: submission.test_type,
    status: submission.status,
    submittedAtIso: submission.submitted_at,
    updatedAtIso: submission.updated_at || submission.submitted_at,
    enrolleeName: submission.enrollee_name,
    enrolleeCaseId: submission.enrollee_case_id,
    enrolleeEmail: submission.enrollee_email || '',
    score: submission.total_score,
    passThreshold: submission.pass_threshold,
    passed: submission.passed,
    answers
  }
}

// Forced weekly cadence tracks only Stress Vulnerability Scale (SVS) and Mental Health
// Self-Care Agency (MH-SCA). Renewal instruments never satisfy the regulation review
// cycle even when they share the regulation-tests table.
const REGULATION_CADENCE_TEST_TYPES: RegulationCadenceInstrument[] = ['mh_sca', 'svs']

/**
 * Latest completed SVS and MH-SCA submission times per enrollee.
 *
 * Feeds the forced regulation review due computation: both instruments must have a
 * completed submission inside the cadence window before the cycle is considered satisfied
 * (one instrument alone never clears the due item).
 */
export async function loadLatestCompletedRegulationReviewTimes(
  enrolleeIds: string[]
): Promise<RegulationInstrumentCompletionMap> {
  const normalizedIds = Array.from(new Set(enrolleeIds.map((id) => id.trim()).filter(Boolean)))
  if (!normalizedIds.length) return {}

  const reduceToLatestByInstrument = (
    rows: Array<{ enrolleeId: string; testType: RegulationCadenceInstrument; submittedAtIso: string }>
  ): RegulationInstrumentCompletionMap =>
    rows.reduce<RegulationInstrumentCompletionMap>((latest, row) => {
      const current = latest[row.enrolleeId] || {}
      const existing = current[row.testType]
      if (!existing || new Date(row.submittedAtIso).getTime() > new Date(existing).getTime()) {
        current[row.testType] = row.submittedAtIso
        latest[row.enrolleeId] = current
      }
      return latest
    }, {})

  if (!hasSupabaseConfig || !supabase) return {}

  const { data, error } = await (supabase as any)
    .schema('atlas')
    .from('navigator_regulation_test_submissions')
    .select('enrollee_id,test_type,submitted_at')
    .in('enrollee_id', normalizedIds)
    .in('test_type', REGULATION_CADENCE_TEST_TYPES)
    .eq('status', 'completed')
  if (error) throw error
  return reduceToLatestByInstrument(
    ((data || []) as Array<{ enrollee_id: string; test_type: string; submitted_at: string }>)
      .filter((row) => isRegulationCadenceInstrument(row.test_type as RegulationTestType))
      .map((row) => ({
        enrolleeId: row.enrollee_id,
        testType: row.test_type as RegulationCadenceInstrument,
        submittedAtIso: row.submitted_at
      }))
  )
}

export async function loadRegulationTestHistory(enrolleeId: string, testType: RegulationTestType): Promise<RegulationTestSubmissionRecord[]> {
  if (!enrolleeId.trim()) return []
  if (!hasSupabaseConfig || !supabase) return []

  const { data: submissions, error } = await (supabase as any)
    .schema('atlas')
    .from('navigator_regulation_test_submissions')
    .select('*')
    .eq('enrollee_id', enrolleeId)
    .eq('test_type', testType)
    .order('updated_at', { ascending: false })

  if (error) throw error

  const submissionIds = (submissions || []).map((submission: { id: string }) => submission.id)
  const answersBySubmissionId = new Map<string, RegulationTestAnswer[]>()
  if (submissionIds.length) {
    const { data: answers, error: answersError } = await (supabase as any)
      .schema('atlas')
      .from('navigator_regulation_test_answers')
      .select('*')
      .in('submission_id', submissionIds)
      .order('created_at', { ascending: true })
    if (answersError) throw answersError
    ;(answers || []).forEach((answer: { submission_id: string; prompt_id: string; prompt_label: string; response_value: number | null }) => {
      const existing = answersBySubmissionId.get(answer.submission_id) || []
      existing.push({ promptId: answer.prompt_id, promptLabel: answer.prompt_label, responseValue: answer.response_value })
      answersBySubmissionId.set(answer.submission_id, existing)
    })
  }

  return (submissions || []).map((submission: any) => mapSubmissionRow(submission, answersBySubmissionId.get(submission.id) || []))
}

export async function saveRegulationTestSubmission(input: RegulationTestSubmissionInput): Promise<RegulationTestSubmissionRecord> {
  const threshold = computePassThreshold(input.testType, input.answers)
  const score = computeScore(input.testType, input.answers)
  const passed = typeof score === 'number' ? score >= threshold : null
  const draftKey = input.draftKey?.trim() || `reg-test-${Date.now().toString(36)}`

  if (!hasSupabaseConfig || !supabase) throw new Error('A database connection is required to save assessments.')

  const now = new Date().toISOString()
  // The database writes the header and answers in one transaction.
  const payload = {
    draftKey,
    enrolleeId: input.enrolleeId,
    enrollmentId: input.enrollmentId || null,
    testType: input.testType,
    status: input.status,
    enrolleeName: input.enrolleeName,
    enrolleeCaseId: input.enrolleeCaseId,
    enrolleeEmail: input.enrolleeEmail,
    totalScore: score,
    passThreshold: threshold,
    passed,
    answers: input.answers.map((answer) => ({
      promptId: answer.promptId,
      promptLabel: answer.promptLabel,
      responseValue: answer.responseValue
    }))
  }

  const { data: submissionId, error } = await (supabase as any)
    .schema('atlas')
    .rpc('fn_save_regulation_test_submission', { payload })

  if (error) throw error
  if (!submissionId) throw new Error('Assessment save was not confirmed.')

  return {
    id: submissionId as string,
    draftKey,
    enrolleeId: input.enrolleeId,
    enrollmentId: input.enrollmentId || null,
    testType: input.testType,
    status: input.status,
    submittedAtIso: now,
    updatedAtIso: now,
    enrolleeName: input.enrolleeName,
    enrolleeCaseId: input.enrolleeCaseId,
    enrolleeEmail: input.enrolleeEmail,
    score,
    passThreshold: threshold,
    passed,
    answers: input.answers
  }
}

export async function deleteRegulationTestDraft(
  submissionId: string
): Promise<{ id: string; draftKey: string } | null> {
  const trimmedSubmissionId = submissionId.trim()
  if (!trimmedSubmissionId) return null
  if (!hasSupabaseConfig || !supabase) throw new Error('A database connection is required to delete a draft.')

  const { data: submission, error: fetchError } = await (supabase as any)
    .schema('atlas')
    .from('navigator_regulation_test_submissions')
    .select('id,draft_key,status')
    .eq('id', trimmedSubmissionId)
    .single()
  if (fetchError) throw fetchError
  if (!submission || submission.status !== 'draft') return null

  const { error: deleteError } = await (supabase as any)
    .schema('atlas')
    .rpc('fn_delete_regulation_test_draft', { target_submission_id: trimmedSubmissionId })
  if (deleteError) throw deleteError
  return { id: submission.id, draftKey: submission.draft_key || submission.id }
}

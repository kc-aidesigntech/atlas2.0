import { createPartnerServiceCapacityDraftKey } from '@atlas/shared'
import { buildDefaultPartnerServiceCapacityAnswers } from '@/features/atlas2026/singlepane/data/serviceCapacitySurveyCatalog'
import type {
  PartnerServiceCapacityAnswer,
  PartnerServiceCapacityHeader,
  PartnerServiceCapacitySubmissionRecord,
  ZCodeSurveyPrompt
} from '@/features/atlas2026/shared/contracts'

export type DraftAnswer = PartnerServiceCapacityAnswer

export interface DraftState {
  header: PartnerServiceCapacityHeader
  answers: DraftAnswer[]
}

export function createBlankHeader(): PartnerServiceCapacityHeader {
  return {
    firstName: '',
    lastName: '',
    email: '',
    organizationName: '',
    jobTitle: '',
    respondentRoles: [],
    otherRoleText: ''
  }
}

export function createDraftKey() {
  return createPartnerServiceCapacityDraftKey('service-capacity')
}

export function hasMeaningfulDraftContent(header: PartnerServiceCapacityHeader, answers: DraftAnswer[]) {
  return (
    Boolean(header.firstName.trim()) ||
    Boolean(header.lastName.trim()) ||
    Boolean(header.email.trim()) ||
    Boolean(header.organizationName.trim()) ||
    Boolean(header.jobTitle.trim()) ||
    header.respondentRoles.length > 0 ||
    Boolean(header.otherRoleText.trim()) ||
    answers.some((answer) => typeof answer.score === 'number' || answer.notEncountered)
  )
}

export function buildDraftAnswers(savedSubmission: PartnerServiceCapacitySubmissionRecord | null, prompts: ZCodeSurveyPrompt[]) {
  const defaults = buildDefaultPartnerServiceCapacityAnswers(prompts)
  const answersByPromptId = new Map(savedSubmission?.answers.map((answer) => [answer.promptId, answer]) || [])
  // Keep full prompt coverage by overlaying saved answers on catalog defaults.
  return defaults.map((answer) => answersByPromptId.get(answer.promptId) || answer)
}

export function formatDateTimeLabel(value: string | null | undefined) {
  if (!value) return null
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return value
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit'
  }).format(date)
}

export function getRecordSortTime(record: PartnerServiceCapacitySubmissionRecord) {
  return new Date(record.updatedAtIso || record.submittedAtIso).getTime()
}

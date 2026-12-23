import { useEffect, useMemo, useState } from 'react'
import { useServiceCapacitySurveyCatalog } from '../../hooks/useServiceCapacitySurveyCatalog'
import type {
  PartnerServiceCapacitySubmissionInput,
  PartnerServiceCapacitySubmissionRecord
} from '@/features/atlas2026/shared/contracts'
import {
  formatDateTimeLabel,
  getRecordSortTime
} from './draft'
import { getSurveyCardConfig, type ServiceCapacitySurveyPanelProps } from './config'
import { RecordManagementView } from './RecordManagementView'
import { ServiceCapacitySurveyForm } from './ServiceCapacitySurveyForm'

type PanelView = 'history' | 'survey'

export default function ServiceCapacitySurveyPanel({
  submissionHistory,
  defaultHeader,
  isSaving,
  saveError,
  onBackToWorkspace,
  onSearchPartnerIdentifiers,
  onEnsurePartnerIdentifier,
  onSubmit,
  onDeleteDraft,
  surveyVariant = 'burden',
  myStationDebutRequirements = null,
  canDebutMyStation = true
}: ServiceCapacitySurveyPanelProps) {
  const { scale, sections, isLoading: isLoadingCatalog } = useServiceCapacitySurveyCatalog()
  const surveyConfig = getSurveyCardConfig(surveyVariant)
  const effectiveScale = surveyConfig.scale || scale
  const totalSurveyCardCount = useMemo(
    () => sections.reduce((count, section) => count + section.prompts.length, 0),
    [sections]
  )
  // Keep each survey mode's history isolated so burden and domain-spectrum
  // records sharing backend tables cannot be confused in the user interface.
  const sortedSubmissionHistory = useMemo(
    () =>
      submissionHistory
        .filter((record) => record.formVersion === surveyConfig.formVersion)
        .slice()
        .sort((left, right) => getRecordSortTime(right) - getRecordSortTime(left)),
    [submissionHistory, surveyConfig.formVersion]
  )
  const [activeView, setActiveView] = useState<PanelView>('history')
  const [surveySessionKey, setSurveySessionKey] = useState(0)
  const [initialSubmission, setInitialSubmission] = useState<PartnerServiceCapacitySubmissionRecord | null>(null)
  const [latestSavedSubmission, setLatestSavedSubmission] = useState<PartnerServiceCapacitySubmissionRecord | null>(null)
  const resumeDraftRecord = sortedSubmissionHistory.find((record) => record.status === 'draft') ?? null

  useEffect(() => {
    setLatestSavedSubmission((current) => {
      if (!current) return current
      return sortedSubmissionHistory.find(
        (record) => record.draftKey === current.draftKey || record.id === current.id
      ) || current
    })
  }, [sortedSubmissionHistory])

  function openSurvey(
    nextInitialSubmission: PartnerServiceCapacitySubmissionRecord | null,
    nextLatestSavedSubmission: PartnerServiceCapacitySubmissionRecord | null
  ) {
    setInitialSubmission(nextInitialSubmission)
    setLatestSavedSubmission(nextLatestSavedSubmission)
    // Force a fresh form instance so refs and autosave timers cannot cross survey sessions.
    setSurveySessionKey((current) => current + 1)
    setActiveView('survey')
  }

  function handleCheckoutNewRecord() {
    openSurvey(null, null)
  }

  function handleEditDraftRecord(record: PartnerServiceCapacitySubmissionRecord) {
    openSurvey(record, record)
  }

  function handleResumeDraft() {
    if (resumeDraftRecord) handleEditDraftRecord(resumeDraftRecord)
  }

  function handleReturnToHistory() {
    setInitialSubmission(null)
    setActiveView('history')
  }

  async function handleSubmit(payload: PartnerServiceCapacitySubmissionInput) {
    const savedRecord = await onSubmit(payload)
    if (savedRecord) setLatestSavedSubmission(savedRecord)
    return savedRecord
  }

  async function handleDeleteDraftRecord(record: PartnerServiceCapacitySubmissionRecord) {
    const confirmed = window.confirm(`Delete draft record for ${record.header.organizationName || 'this survey'}?`)
    if (!confirmed) return
    await onDeleteDraft(record.id)
  }

  if (activeView === 'history') {
    return (
      <RecordManagementView
        surveyKicker={surveyConfig.historyKicker}
        historyTitle={surveyConfig.historyTitle}
        historyDescription={surveyConfig.historyDescription}
        startButtonLabel={surveyConfig.historyStartButtonLabel}
        records={sortedSubmissionHistory}
        totalSurveyCardCount={totalSurveyCardCount}
        resumeDraftRecord={resumeDraftRecord}
        resumeDraftPersistedAtLabel={formatDateTimeLabel(resumeDraftRecord?.updatedAtIso)}
        myStationDebutRequirements={surveyVariant === 'burden' ? myStationDebutRequirements : null}
        canDebutMyStation={canDebutMyStation}
        onBackToWorkspace={onBackToWorkspace}
        onCheckoutNewRecord={handleCheckoutNewRecord}
        onResumeDraft={handleResumeDraft}
        onEditDraftRecord={handleEditDraftRecord}
        onDeleteDraftRecord={handleDeleteDraftRecord}
      />
    )
  }

  return (
    <ServiceCapacitySurveyForm
      key={surveySessionKey}
      initialSubmission={initialSubmission}
      latestSavedSubmission={latestSavedSubmission}
      defaultHeader={defaultHeader}
      isSaving={isSaving}
      saveError={saveError}
      scale={effectiveScale}
      scoreRange={surveyConfig.scoreRange}
      sections={sections}
      isLoadingCatalog={isLoadingCatalog}
      surveyConfig={surveyConfig}
      onSearchPartnerIdentifiers={onSearchPartnerIdentifiers}
      onEnsurePartnerIdentifier={onEnsurePartnerIdentifier}
      onSubmit={handleSubmit}
      onBackToRecords={handleReturnToHistory}
      onCheckoutNewRecord={handleCheckoutNewRecord}
      onCompleted={(record) => {
        if (record) setLatestSavedSubmission(record)
        handleReturnToHistory()
      }}
    />
  )
}

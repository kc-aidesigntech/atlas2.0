import React from 'react'
import { AtlasTextButton } from '@/features/atlas2026/components/AtlasPrimitives'
import { SP_COLORS } from '@/features/atlas2026/shared/theme'
import type {
  CreateSessionRecord,
  NavigatorCreateReflectionRecord,
  SupervisorIpsAssessmentRecord,
  SupervisorNavigatorCompetencySummary
} from '@/features/atlas2026/shared/contracts'
import CreateSessionDesk from '@/features/atlas2026/singlepane/components/CreateSessionDesk'
import IpsCompetencySurvey, {
  isIpsCompetencySurveyComplete,
  scoresMapToCompetencyRecord,
  type IpsCompetencyScoreMap
} from '@/features/atlas2026/singlepane/components/IpsCompetencySurvey'

export interface SupervisorNavigatorDirectoryEntry {
  navigatorPersonId: string
  navigatorName: string
  assignedEnrolleeCount: number
  isManagedByCurrentSupervisor: boolean
}

export type SupervisorProfileOverlayKey =
  | 'section_1_weekly_ips'
  | 'section_2_assigned_navigators'
  | 'section_3_assessment_rollup'
  | 'section_4_create_reflections'

interface SupervisorProfileOverlayProps {
  activeOverlay: SupervisorProfileOverlayKey
  title: string
  currentSupervisorName: string
  navigatorDirectory: SupervisorNavigatorDirectoryEntry[]
  competencyByNavigator: SupervisorNavigatorCompetencySummary[]
  allSupervisorIpsAssessments: SupervisorIpsAssessmentRecord[]
  managedCreateReflections: NavigatorCreateReflectionRecord[]
  isSavingAssignments: boolean
  onClose: () => void
  onToggleManagedNavigator?: (navigatorPersonId: string, isManaged: boolean) => Promise<void> | void
  onSaveSupervisorIpsAssessment: (record: SupervisorIpsAssessmentRecord) => Promise<unknown> | unknown
  onSaveCreateReflectionOverride: (input: { navigatorPersonId: string; navigatorName: string; reflectionText: string }) => Promise<unknown> | unknown
  onRestoreCreateReflectionGenerated: (navigatorPersonId: string) => Promise<unknown> | unknown
  createSessions?: CreateSessionRecord[]
  onSaveCreateSession?: (record: CreateSessionRecord) => Promise<unknown> | unknown
  /** The weekly review and session selectors start on the pad row's person id. */
  focusNavigatorId?: string
}

function formatDateLabel(value: string | null | undefined) {
  if (!value) return 'not recorded'
  const parsed = new Date(value)
  if (!Number.isFinite(parsed.getTime())) return value
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(parsed)
}

export default function SupervisorProfileOverlay({
  activeOverlay,
  title,
  currentSupervisorName,
  navigatorDirectory,
  competencyByNavigator,
  allSupervisorIpsAssessments,
  managedCreateReflections,
  isSavingAssignments,
  onClose,
  onToggleManagedNavigator,
  onSaveSupervisorIpsAssessment,
  onSaveCreateReflectionOverride,
  onRestoreCreateReflectionGenerated,
  createSessions = [],
  onSaveCreateSession,
  focusNavigatorId
}: SupervisorProfileOverlayProps) {
  const [selectedNavigatorId, setSelectedNavigatorId] = React.useState('')
  const [assessmentNote, setAssessmentNote] = React.useState('')
  const [draftScores, setDraftScores] = React.useState<IpsCompetencyScoreMap>({})
  const [reflectionDrafts, setReflectionDrafts] = React.useState<Record<string, string>>({})
  const [saveStates, setSaveStates] = React.useState<Record<string, 'idle' | 'saving' | 'saved' | 'error'>>({})
  const [saveMessages, setSaveMessages] = React.useState<Record<string, string | null>>({})
  const managedNavigators = React.useMemo(
    () => navigatorDirectory.filter((row) => row.isManagedByCurrentSupervisor),
    [navigatorDirectory]
  )
  const selectedNavigator = managedNavigators.find((row) => row.navigatorPersonId === selectedNavigatorId)
  const reflectionById = React.useMemo(
    () => new Map(managedCreateReflections.map((row) => [row.navigatorPersonId, row])),
    [managedCreateReflections]
  )

  React.useEffect(() => {
    if (selectedNavigator) return
    const focused = managedNavigators.find((row) => row.navigatorPersonId === focusNavigatorId)
    setSelectedNavigatorId(focused?.navigatorPersonId || managedNavigators[0]?.navigatorPersonId || '')
  }, [focusNavigatorId, managedNavigators, selectedNavigator])

  React.useEffect(() => {
    // Initialize only missing drafts so an incoming refresh cannot overwrite active supervisor edits.
    setReflectionDrafts((current) => {
      const next = { ...current }
      managedNavigators.forEach((row) => {
        if (!Object.prototype.hasOwnProperty.call(next, row.navigatorPersonId) && reflectionById.has(row.navigatorPersonId)) {
          next[row.navigatorPersonId] = reflectionById.get(row.navigatorPersonId)?.reflectionText || ''
        }
      })
      return next
    })
  }, [managedNavigators, reflectionById])

  async function saveOverride(row: SupervisorNavigatorDirectoryEntry) {
    const id = row.navigatorPersonId
    setSaveStates((current) => ({ ...current, [id]: 'saving' }))
    setSaveMessages((current) => ({ ...current, [id]: null }))
    try {
      await onSaveCreateReflectionOverride({ navigatorPersonId: id, navigatorName: row.navigatorName, reflectionText: (reflectionDrafts[id] || '').trim() })
      setSaveStates((current) => ({ ...current, [id]: 'saved' }))
      setSaveMessages((current) => ({ ...current, [id]: 'Supervisor override saved. Navigator profile will show this text.' }))
    } catch (error) {
      setSaveStates((current) => ({ ...current, [id]: 'error' }))
      setSaveMessages((current) => ({ ...current, [id]: error instanceof Error ? error.message : 'Unable to save reflection override.' }))
    }
  }

  async function restoreGenerated(id: string) {
    setSaveStates((current) => ({ ...current, [id]: 'saving' }))
    setSaveMessages((current) => ({ ...current, [id]: null }))
    try {
      const restored = (await onRestoreCreateReflectionGenerated(id)) as NavigatorCreateReflectionRecord | undefined
      if (restored?.reflectionText) setReflectionDrafts((current) => ({ ...current, [id]: restored.reflectionText }))
      setSaveStates((current) => ({ ...current, [id]: 'saved' }))
      setSaveMessages((current) => ({ ...current, [id]: 'Restored the last auto-generated reflection.' }))
    } catch (error) {
      setSaveStates((current) => ({ ...current, [id]: 'error' }))
      setSaveMessages((current) => ({ ...current, [id]: error instanceof Error ? error.message : 'Unable to restore generated reflection.' }))
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4">
      <div className="atlas-surface-panel max-h-[90vh] w-full max-w-[980px] overflow-y-auto p-5">
        <div className="mb-4 flex items-center justify-between">
          <div className="text-[18px] font-medium text-white">{title}</div>
          <AtlasTextButton onClick={onClose} className="px-3 py-1 text-[12px]">close</AtlasTextButton>
        </div>

        {activeOverlay === 'section_1_weekly_ips' ? (
          <div className="space-y-3">
            <IpsCompetencySurvey
              scores={draftScores}
              onChangeScore={(key, score) => setDraftScores((current) => ({ ...current, [key]: score }))}
              assignmentLabel="rate this navigator on the competency"
              accentColor={SP_COLORS.blue}
              headerSlot={
                <label className="block">
                  <small className="atlas-overline block text-[#9eacb9]">Navigator being assessed</small>
                  <select className="atlas-select mt-1 h-10 w-full bg-transparent text-white" value={selectedNavigatorId} onChange={(event) => setSelectedNavigatorId(event.target.value)}>
                    {managedNavigators.map((row) => <option key={row.navigatorPersonId} value={row.navigatorPersonId} className="bg-black text-white">
                      {row.navigatorName}{managedNavigators.some((other) => other !== row && other.navigatorName === row.navigatorName) ? ` · ${row.navigatorPersonId.slice(-6)}` : ''}
                    </option>)}
                  </select>
                </label>
              }
              footerSlot={
                <div className="space-y-3">
                  <textarea className="atlas-textarea min-h-[90px] bg-transparent text-white" value={assessmentNote} onChange={(event) => setAssessmentNote(event.target.value)} placeholder="Weekly supervisor IPSCC assessment note..." />
                  <div className="flex justify-end">
                    <AtlasTextButton
                      disabled={!selectedNavigator || !isIpsCompetencySurveyComplete(draftScores)}
                      onClick={async () => {
                        if (!selectedNavigator) return
                        const now = new Date().toISOString()
                        await onSaveSupervisorIpsAssessment({
                          id: `supervisor-ips-${Date.now()}`, supervisorName: currentSupervisorName,
                          navigatorPersonId: selectedNavigator.navigatorPersonId, navigatorName: selectedNavigator.navigatorName,
                          weekStartIso: now, submittedAtIso: now,
                          competencyScores: scoresMapToCompetencyRecord(draftScores), note: assessmentNote
                        })
                        setDraftScores({})
                        setAssessmentNote('')
                      }}
                      className="px-4 py-2 text-[12px]"
                    >save section 1 entry</AtlasTextButton>
                  </div>
                </div>
              }
            />
            <div className="atlas-surface-raised px-3 py-3">
              <div className="text-[13px] font-medium text-white">Navigator assessment rollup</div>
              <div className="mt-2 space-y-2">
                {competencyByNavigator.length ? competencyByNavigator.map((row) => (
                  <div key={row.navigatorName} className="atlas-surface-raised flex items-center justify-between px-3 py-2">
                    <div><small className="block text-[12px] text-white">{row.navigatorName}</small><small className="text-[11px] text-[#cfcfcf]">{row.assessmentCount} assessments{row.lastAssessmentAtIso ? ` • last ${new Date(row.lastAssessmentAtIso).toLocaleDateString()}` : ''}</small></div>
                    <small className="text-[12px] font-medium text-white">{row.weightedRollingAverage.toFixed(2)}</small>
                  </div>
                )) : <small className="block text-[12px] text-[#cfcfcf]">No navigator assessments recorded yet.</small>}
              </div>
            </div>
            <div className="atlas-surface-raised px-3 py-3">
              <div className="text-[13px] font-medium text-white">Historical supervisor assessments</div>
              <div className="mt-2 space-y-2">
                {allSupervisorIpsAssessments.slice(0, 14).map((record) => (
                  <div key={record.id} className="atlas-surface-raised grid grid-cols-[auto_auto_minmax(0,1fr)] items-center gap-2 px-3 py-2 text-[12px]">
                    <span className="text-white">{formatDateLabel(record.submittedAtIso)}</span>
                    <span className="text-[#9eacb9]">{record.navigatorName}</span>
                    <span className="truncate text-[#d7e0e9]">{record.note || 'no note'}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : null}

        {activeOverlay === 'section_2_assigned_navigators' ? (
          <div className="space-y-2">
            {navigatorDirectory.length ? navigatorDirectory.map((row) => (
              <label key={row.navigatorPersonId} className="atlas-surface-raised flex items-center justify-between px-3 py-2">
                <div><small className="block text-[12px] text-white">{row.navigatorName}</small><small className="text-[11px] text-[#cfcfcf]">{row.assignedEnrolleeCount} assigned enrollees</small></div>
                <input type="checkbox" checked={row.isManagedByCurrentSupervisor} onChange={() => onToggleManagedNavigator?.(row.navigatorPersonId, !row.isManagedByCurrentSupervisor)} className="h-4 w-4 accent-white" disabled={isSavingAssignments} />
              </label>
            )) : <small className="block text-[12px] text-[#cfcfcf]">No navigator identities are available yet.</small>}
          </div>
        ) : null}

        {activeOverlay === 'section_3_assessment_rollup' ? (
          <div className="space-y-2">
            {competencyByNavigator.length ? competencyByNavigator.map((row) => (
              <div key={row.navigatorName} className="atlas-surface-raised flex items-center justify-between px-3 py-2">
                <div><small className="block text-[12px] text-white">{row.navigatorName}</small><small className="text-[11px] text-[#cfcfcf]">{row.assessmentCount} assessments{row.lastAssessmentAtIso ? ` • last ${new Date(row.lastAssessmentAtIso).toLocaleDateString()}` : ''}</small></div>
                <small className="text-[12px] font-medium text-white">{row.weightedRollingAverage.toFixed(2)}</small>
              </div>
            )) : <small className="block text-[12px] text-[#cfcfcf]">No navigator assessments recorded yet.</small>}
          </div>
        ) : null}

        {activeOverlay === 'section_4_create_reflections' ? (
          <div className="space-y-3">
            {onSaveCreateSession ? (
              <CreateSessionDesk
                role="supervisor"
                selfName={currentSupervisorName}
                counterparts={navigatorDirectory
                  .filter((row) => row.isManagedByCurrentSupervisor)
                  .map((row) => ({ id: row.navigatorPersonId, name: row.navigatorName }))}
                sessions={createSessions}
                onSave={onSaveCreateSession}
                focusCounterpartId={focusNavigatorId}
              />
            ) : null}
            <div className="atlas-surface-raised px-3 py-3 text-[12px] text-white">
              <div className="font-medium">Connect, Recognize, Encourage, Acknowledge, Train, and Empower (C.R.E.A.T.E.) reflections</div>
              <div className="mt-1 text-[#9eacb9]">Review the auto-generated supervisor-to-navigator narrative for each managed navigator. Edit and save to override what appears on the navigator my wallet card.</div>
            </div>
            {managedNavigators.length ? managedNavigators.map((row) => {
              const reflection = reflectionById.get(row.navigatorPersonId)
              const draft = reflectionDrafts[row.navigatorPersonId] ?? reflection?.reflectionText ?? ''
              const saveState = saveStates[row.navigatorPersonId] || 'idle'
              const canRestore = Boolean(reflection?.generatedReflectionText?.trim()) && reflection?.generatedReflectionText.trim() !== draft.trim()
              return (
                <div key={row.navigatorPersonId} className="atlas-surface-raised space-y-2 px-3 py-3">
                  <div className="text-[14px] font-medium text-white">{row.navigatorName}</div>
                  <small className="atlas-meta block text-[#9eacb9]">{reflection ? `Updated ${formatDateLabel(reflection.generatedAtIso)}${reflection.supervisorOverriddenAtIso ? ` · overridden by ${reflection.supervisorOverriddenBy || 'supervisor'} on ${formatDateLabel(reflection.supervisorOverriddenAtIso)}` : reflection.usedFallback ? ' · offline summary' : ' · auto-generated'}` : 'No reflection generated yet for this navigator'}</small>
                  <textarea className="atlas-textarea min-h-[120px] w-full bg-transparent text-[13px] leading-relaxed text-white" value={draft} onChange={(event) => setReflectionDrafts((current) => ({ ...current, [row.navigatorPersonId]: event.target.value }))} placeholder="No C.R.E.A.T.E. reflection yet. After a supervision session is saved, the generated text appears here for review and override." />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <small style={{ color: saveState === 'error' ? SP_COLORS.red : '#9eacb9' }}>{saveMessages[row.navigatorPersonId] || (draft.trim() ? 'Edit freely, then save override to replace the navigator-facing text.' : 'Waiting for a generated reflection from a saved C.R.E.A.T.E. session.')}</small>
                    <div className="flex flex-wrap items-center gap-2">
                      {canRestore ? <AtlasTextButton disabled={saveState === 'saving'} onClick={() => void restoreGenerated(row.navigatorPersonId)} className="px-3 py-1 text-[12px]">restore generated</AtlasTextButton> : null}
                      <AtlasTextButton disabled={saveState === 'saving' || !draft.trim()} onClick={() => void saveOverride(row)} className="px-3 py-1 text-[12px]">{saveState === 'saving' ? 'saving...' : 'save override'}</AtlasTextButton>
                    </div>
                  </div>
                </div>
              )
            }) : <div className="text-[12px] text-[#9eacb9]">Assign navigators in Section 2 first. Reflection review is limited to navigators you supervise.</div>}
          </div>
        ) : null}
      </div>
    </div>
  )
}

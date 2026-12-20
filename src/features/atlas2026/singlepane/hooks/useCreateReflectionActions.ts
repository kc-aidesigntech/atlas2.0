import { useCallback, useEffect, useState, type Dispatch, type SetStateAction } from 'react'

import type {
  CreateSessionRecord,
  NavigatorCreateReflectionRecord,
  NavigatorProgramState
} from '@/features/atlas2026/shared/contracts'
import {
  loadNavigatorCreateReflection,
  loadNavigatorCreateReflections,
  loadNavigatorCreateSessions,
  loadNavigatorIpsSelfAssessments,
  loadNavigatorIpsccEncounterSubmissions,
  loadSupervisorIpsAssessments,
  saveNavigatorCreateReflection as persistNavigatorCreateReflection,
  saveNavigatorCreateSession as persistNavigatorCreateSession
} from '@/features/atlas2026/singlepane/data-access/singlepaneRepository'
import { toSupabaseErrorMessage } from '@/features/atlas2026/singlepane/data-access/supabaseOptionalData'
import {
  CREATE_REFLECTION_SESSION_LIMIT,
  generateCreateReflection
} from '@/services/atlas2026/createReflectionService'

interface UseCreateReflectionActionsInput {
  currentSupervisorName: string
  canGiveSupervision: boolean
  activeMenu: string
  managedNavigatorIds: string[]
  mergedNavigatorProgramState: NavigatorProgramState
  setNavigatorProgramState: Dispatch<SetStateAction<NavigatorProgramState>>
  setNavigatorProgramError: Dispatch<SetStateAction<string | null>>
  ensureWriteAllowed: (capability: 'navigatorProgram.write', actionDescription: string) => void
}

/**
 * Owns Connect, Recognize, Encourage, Acknowledge, Train, and Empower
 * (C.R.E.A.T.E.) reflection loading, generation, and supervisor overrides.
 */
export function useCreateReflectionActions({
  currentSupervisorName,
  canGiveSupervision,
  activeMenu,
  managedNavigatorIds,
  mergedNavigatorProgramState,
  setNavigatorProgramState,
  setNavigatorProgramError,
  ensureWriteAllowed
}: UseCreateReflectionActionsInput) {
  const [navigatorCreateReflection, setNavigatorCreateReflection] =
    useState<NavigatorCreateReflectionRecord | null>(null)
  const [supervisorManagedCreateReflections, setSupervisorManagedCreateReflections] = useState<
    NavigatorCreateReflectionRecord[]
  >([])

  const personId = mergedNavigatorProgramState.recordPersonId || ''
  useEffect(() => {
    const wallet = activeMenu === 'my wallet'
    const adminPanel = activeMenu === 'system operations' || activeMenu === 'governance'
    if (!personId || (!wallet && !adminPanel)) return
    let isMounted = true
    setNavigatorCreateReflection(null)
    setNavigatorProgramState((current) => ({ ...current, ipsccEncounterSubmissions: [], ipsSelfAssessments: [], createSessions: [], supervisorIpsAssessments: [] }))
    Promise.all([
      loadNavigatorIpsccEncounterSubmissions(),
      wallet ? loadNavigatorIpsSelfAssessments() : [],
      wallet ? loadNavigatorCreateSessions() : [],
      wallet ? loadSupervisorIpsAssessments() : [],
      wallet && !canGiveSupervision ? loadNavigatorCreateReflection(personId) : null
    ])
      .then(
        ([
          ipsccEncounterSubmissions,
          ipsSelfAssessments,
          createSessions,
          supervisorIpsAssessments,
          createReflection
        ]) => {
          if (!isMounted) return
          setNavigatorProgramState((current) => ({
            ...current,
            ipsccEncounterSubmissions, ipsSelfAssessments, createSessions, supervisorIpsAssessments
          }))
          setNavigatorCreateReflection(createReflection)
        }
      )
      .catch((error) => {
        if (!isMounted) return
        setNavigatorProgramError(
          toSupabaseErrorMessage(error, 'Unable to load IPSCC or C.R.E.A.T.E. supervision records.')
        )
      })
    return () => {
      isMounted = false
    }
  }, [activeMenu, personId, canGiveSupervision, setNavigatorProgramError, setNavigatorProgramState])

  const managedNavigatorIdsKey = managedNavigatorIds.join('|')
  useEffect(() => {
    const ids = managedNavigatorIdsKey ? managedNavigatorIdsKey.split('|') : []
    setSupervisorManagedCreateReflections([])
    if (!personId || !ids.length || activeMenu !== 'my wallet' || !canGiveSupervision) return
    let isMounted = true
    // Supervisor profiles load only reflections for navigators in their managed directory.
    loadNavigatorCreateReflections(personId, ids)
      .then((rows) => {
        if (isMounted) setSupervisorManagedCreateReflections(rows)
      })
      .catch((error) => {
        if (isMounted) console.warn('Unable to load managed navigator C.R.E.A.T.E. reflections.', error)
      })
    return () => {
      isMounted = false
    }
  }, [activeMenu, personId, canGiveSupervision, managedNavigatorIdsKey])

  const saveNavigatorCreateSession = useCallback(
    async (record: CreateSessionRecord) => {
      ensureWriteAllowed('navigatorProgram.write', 'save C.R.E.A.T.E. supervision sessions')
      const savedRecord = await persistNavigatorCreateSession(record)
      const nextCreateSessions = [
        savedRecord,
        ...mergedNavigatorProgramState.createSessions.filter((item) => item.id !== savedRecord.id)
      ]
      setNavigatorProgramState((current) => ({
        ...current, createSessions: [savedRecord, ...current.createSessions.filter((session) => session.id !== savedRecord.id)]
      }))

      // Regenerate the reflection from the latest session and at most nine prior sessions.
      const sessionsForReflection = nextCreateSessions
        .filter((item) => item.navigatorPersonId === savedRecord.navigatorPersonId && item.supervisorPersonId === savedRecord.supervisorPersonId && item.id !== savedRecord.id)
        .slice()
        .sort((left, right) => new Date(left.sessionAtIso).getTime() - new Date(right.sessionAtIso).getTime())
        .slice(-(CREATE_REFLECTION_SESSION_LIMIT - 1)).concat(savedRecord)

      try {
        const generated = await generateCreateReflection({
          navigatorName: savedRecord.navigatorName,
          supervisorName: savedRecord.supervisorName,
          sessions: sessionsForReflection
        })
        const reflection = await persistNavigatorCreateReflection({
          navigatorPersonId: savedRecord.navigatorPersonId, supervisorPersonId: savedRecord.supervisorPersonId,
          navigatorName: savedRecord.navigatorName,
          reflectionText: generated.reflectionText,
          // Fresh generation replaces any prior supervisor edit of the display narrative.
          generatedReflectionText: generated.reflectionText,
          sourceSessionIds: sessionsForReflection.map((session) => session.id),
          sourceLatestSessionId: savedRecord.id,
          model: generated.model,
          generatedAtIso: new Date().toISOString(),
          usedFallback: generated.usedFallback,
          supervisorOverriddenAtIso: null,
          supervisorOverriddenBy: ''
        })
        if (personId === reflection.navigatorPersonId) setNavigatorCreateReflection(reflection)
        setSupervisorManagedCreateReflections((current) => [
          reflection,
          ...current.filter(
            (item) => item.navigatorPersonId !== reflection.navigatorPersonId || item.supervisorPersonId !== reflection.supervisorPersonId
          )
        ])
      } catch (error) {
        // Session persistence remains authoritative even if narrative generation fails afterward.
        console.warn('Unable to persist C.R.E.A.T.E. reflection after session save.', error)
      }
      return savedRecord
    },
    [ensureWriteAllowed, mergedNavigatorProgramState, personId, setNavigatorProgramState]
  )

  const saveSupervisorCreateReflectionOverride = useCallback(
    async (input: { navigatorPersonId: string; navigatorName: string; reflectionText: string }) => {
      ensureWriteAllowed('navigatorProgram.write', 'override C.R.E.A.T.E. reflection')
      const navigatorName = input.navigatorName.trim()
      const reflectionText = input.reflectionText.trim()
      if (!navigatorName) throw new Error('Select a navigator before overriding the reflection.')
      if (!reflectionText) throw new Error('Reflection text cannot be empty.')

      const existing =
        supervisorManagedCreateReflections.find(
          (row) => row.navigatorPersonId === input.navigatorPersonId && row.supervisorPersonId === personId
        ) || (await loadNavigatorCreateReflection(input.navigatorPersonId, personId))
      const nowIso = new Date().toISOString()
      // Preserve the generated copy so a supervisor can restore it after an override.
      const generatedReflectionText =
        existing?.generatedReflectionText?.trim() || existing?.reflectionText?.trim() || reflectionText
      const saved = await persistNavigatorCreateReflection({
        id: existing?.id,
        navigatorPersonId: input.navigatorPersonId, supervisorPersonId: personId,
        navigatorName,
        reflectionText,
        generatedReflectionText,
        sourceSessionIds: existing?.sourceSessionIds || [],
        sourceLatestSessionId: existing?.sourceLatestSessionId || '',
        model: existing?.model || 'supervisor-override',
        generatedAtIso: existing?.generatedAtIso || nowIso,
        usedFallback: existing?.usedFallback || false,
        supervisorOverriddenAtIso: nowIso,
        supervisorOverriddenBy: currentSupervisorName.trim() || 'supervisor'
      })
      setSupervisorManagedCreateReflections((current) => [
        saved,
        ...current.filter(
          (item) => item.navigatorPersonId !== saved.navigatorPersonId || item.supervisorPersonId !== saved.supervisorPersonId
        )
      ])
      return saved
    },
    [
      personId,
      currentSupervisorName,
      ensureWriteAllowed,
      supervisorManagedCreateReflections
    ]
  )

  const restoreSupervisorCreateReflectionGenerated = useCallback(
    async (navigatorPersonId: string) => {
      ensureWriteAllowed('navigatorProgram.write', 'restore generated C.R.E.A.T.E. reflection')
      if (!navigatorPersonId) throw new Error('Select a navigator before restoring the generated reflection.')
      const existing =
        supervisorManagedCreateReflections.find(
          (row) => row.navigatorPersonId === navigatorPersonId && row.supervisorPersonId === personId
        ) || (await loadNavigatorCreateReflection(navigatorPersonId, personId))
      if (!existing) throw new Error('No C.R.E.A.T.E. reflection exists for this navigator yet.')
      const restoredText = existing.generatedReflectionText.trim() || existing.reflectionText.trim()
      if (!restoredText) throw new Error('No generated reflection is available to restore.')

      const saved = await persistNavigatorCreateReflection({
        ...existing,
        reflectionText: restoredText,
        generatedReflectionText: restoredText,
        supervisorOverriddenAtIso: null,
        supervisorOverriddenBy: ''
      })
      setSupervisorManagedCreateReflections((current) => [
        saved,
        ...current.filter(
          (item) => item.navigatorPersonId !== saved.navigatorPersonId || item.supervisorPersonId !== saved.supervisorPersonId
        )
      ])
      return saved
    },
    [personId, ensureWriteAllowed, supervisorManagedCreateReflections]
  )

  return {
    navigatorCreateReflection,
    supervisorManagedCreateReflections,
    saveNavigatorCreateSession,
    saveSupervisorCreateReflectionOverride,
    restoreSupervisorCreateReflectionGenerated
  }
}

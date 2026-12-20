import type { Dispatch, SetStateAction } from 'react'
import type {
  AccountSettings,
  AtlasRole,
  IntervalAssessmentRule,
  IpsCompetencySelfAssessmentRecord,
  IpsccEncounterSubmissionRecord,
  NavigatorProgramState,
  NavigatorSelfAssessmentRecord,
  PartnerReferralSubmissionInput,
  PartnerStationProfile,
  SupervisionSessionRecord,
  SupervisorIpsAssessmentRecord,
  UnassignedEnrolleePickupRecord
} from '@/features/atlas2026/shared/contracts'
import {
  saveNavigatorIpsSelfAssessment as persistNavigatorIpsSelfAssessment,
  saveNavigatorIpsccEncounterSubmission as persistNavigatorIpsccEncounterSubmission,
  saveNavigatorProgramState as persistNavigatorProgramState,
  saveSupervisorIpsAssessment as persistSupervisorIpsAssessment
} from '@/features/atlas2026/singlepane/data-access/singlepaneRepository'
import {
  enqueuePublicReferralQueueRecord,
  loadPublicReferralQueueRecords,
  setPublicReferralQueueRecordStatus
} from '@/features/atlas2026/singlepane/data-access/publicReferralRepository'
import { buildReferralQueueUpdate } from '@/features/atlas2026/singlepane/referralWorkflowUtils'

type EnsureWriteAllowed = (
  actionKey: 'navigatorProgram.write' | 'partnerReferral.submit',
  actionLabel: string
) => void

interface UsePickupQueueActionsInput {
  role: AtlasRole
  accountSettings: AccountSettings
  effectiveAccountSettings: AccountSettings
  effectivePartnerStationProfile: PartnerStationProfile | null
  mergedNavigatorProgramState: NavigatorProgramState
  setNavigatorProgramState: Dispatch<SetStateAction<NavigatorProgramState>>
  setNavigatorProgramError: Dispatch<SetStateAction<string | null>>
  setPublicQueueRecords: Dispatch<SetStateAction<UnassignedEnrolleePickupRecord[]>>
  ensureWriteAllowed: EnsureWriteAllowed
  refreshAssignmentParityViews: () => Promise<void>
}

/**
 * Coordinates referral queue claims and the navigator program records that
 * share the same persistence boundary. Claiming a queue row does not admit it.
 */
export function usePickupQueueActions({
  role,
  accountSettings,
  effectiveAccountSettings,
  effectivePartnerStationProfile,
  mergedNavigatorProgramState,
  setNavigatorProgramState,
  setNavigatorProgramError,
  setPublicQueueRecords,
  ensureWriteAllowed,
  refreshAssignmentParityViews
}: UsePickupQueueActionsInput) {
  async function saveNavigatorProgramState(state: NavigatorProgramState, saveSchedule = false) {
    ensureWriteAllowed('navigatorProgram.write', 'save navigator program state')
    setNavigatorProgramError(null)
    try {
      const saved = await persistNavigatorProgramState({ ...state, pickupQueue: [] }, saveSchedule)
      setNavigatorProgramState(saved)
      return saved
    } catch (error) {
      setNavigatorProgramError(error instanceof Error ? error.message : 'Unable to save navigator program state.')
      throw error
    }
  }

  async function updatePickupQueueStatus(
    recordId: string,
    status: 'available' | 'accepted' | 'claimed' | 'archived'
  ) {
    ensureWriteAllowed('navigatorProgram.write', 'update referral queue status')
    const trimmedId = recordId.trim()
    if (!trimmedId) throw new Error('Missing referral queue record id.')
    if (!mergedNavigatorProgramState.pickupQueue.some((record) => record.id === trimmedId)) {
      throw new Error(`No referral queue row with id "${trimmedId}" is loaded. Refresh the assignment board and try again.`)
    }
    await setPublicReferralQueueRecordStatus(trimmedId, status)
    setPublicQueueRecords((current) => current.map((record) => record.id === trimmedId ? { ...record, status } : record))
  }

  async function claimPickupQueueRecord(recordId: string) {
    await updatePickupQueueStatus(recordId, 'claimed')
    await refreshAssignmentParityViews()
  }

  async function saveNavigatorSelfAssessment(record: NavigatorSelfAssessmentRecord) {
    return saveNavigatorProgramState({
      ...mergedNavigatorProgramState,
      selfAssessments: [
        record,
        ...mergedNavigatorProgramState.selfAssessments.filter((item) => item.id !== record.id)
      ]
    })
  }

  async function saveNavigatorIpsSelfAssessment(record: IpsCompetencySelfAssessmentRecord) {
    ensureWriteAllowed('navigatorProgram.write', 'save Intentional Peer Support self-assessments')
    const saved = await persistNavigatorIpsSelfAssessment(record)
    setNavigatorProgramState((current) => ({ ...current, ipsSelfAssessments: [saved, ...current.ipsSelfAssessments.filter((item) => item.id !== saved.id)] }))
    return saved
  }

  async function saveSupervisorIpsAssessment(record: SupervisorIpsAssessmentRecord) {
    ensureWriteAllowed('navigatorProgram.write', 'save supervisor Intentional Peer Support assessments')
    const saved = await persistSupervisorIpsAssessment(record)
    setNavigatorProgramState((current) => ({ ...current, supervisorIpsAssessments: [saved, ...current.supervisorIpsAssessments.filter((item) => item.id !== saved.id)] }))
    return saved
  }

  async function saveNavigatorIpsccEncounterSubmission(record: IpsccEncounterSubmissionRecord) {
    ensureWriteAllowed('navigatorProgram.write', 'save Intentional Peer Support Core Competencies encounter submissions')
    const saved = await persistNavigatorIpsccEncounterSubmission(record)
    setNavigatorProgramState((current) => ({
      ...current,
      ipsccEncounterSubmissions: [
        saved, ...current.ipsccEncounterSubmissions.filter((item) => item.id !== saved.id).map((item) =>
          item.navigatorPersonId === saved.navigatorPersonId && item.instrument === saved.instrument
            ? { ...item, instrumentItemMeans: saved.instrumentItemMeans } : item)
      ]
    }))
    return saved
  }

  async function saveSupervisionSession(record: SupervisionSessionRecord) {
    return saveNavigatorProgramState({
      ...mergedNavigatorProgramState,
      supervisionSessions: [
        record,
        ...mergedNavigatorProgramState.supervisionSessions.filter((item) => item.id !== record.id)
      ]
    })
  }

  async function saveIntervalAssessmentRule(rule: IntervalAssessmentRule) {
    return saveNavigatorProgramState({
      ...mergedNavigatorProgramState,
      intervalAssessmentRules: [
        rule,
        ...mergedNavigatorProgramState.intervalAssessmentRules.filter((item) => item.id !== rule.id)
      ]
    }, true)
  }

  async function submitPartnerReferral(input: PartnerReferralSubmissionInput) {
    ensureWriteAllowed('partnerReferral.submit', 'submit partner referrals')
    const { nextRecord } = buildReferralQueueUpdate(input, mergedNavigatorProgramState, {
      accountFullName: accountSettings.fullName,
      accountOrganization: effectiveAccountSettings.organization,
      partnerStationOrganizationName: effectivePartnerStationProfile?.organizationName || null,
      actorRoleLabel: role,
      sourceLabel: 'single-pane referral portal'
    })
    await enqueuePublicReferralQueueRecord(nextRecord, input)
    // A failed follow-up list does not turn a confirmed submission into a second intake.
    setPublicQueueRecords(await loadPublicReferralQueueRecords().catch(() => []))
    return nextRecord
  }

  return {
    saveNavigatorProgramState,
    updatePickupQueueStatus,
    claimPickupQueueRecord,
    saveNavigatorSelfAssessment,
    saveNavigatorIpsSelfAssessment,
    saveSupervisorIpsAssessment,
    saveNavigatorIpsccEncounterSubmission,
    saveSupervisionSession,
    saveIntervalAssessmentRule,
    submitPartnerReferral
  }
}

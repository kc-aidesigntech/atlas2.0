import { useState, type Dispatch, type SetStateAction } from 'react'
import type {
  AccountSettings,
  PartnerServiceCapacitySubmissionInput,
  PartnerServiceCapacitySubmissionRecord
} from '@/features/atlas2026/shared/contracts'
import {
  deletePartnerServiceCapacityDraftRecord,
  loadPartnerServiceCapacitySurveyHistory,
  loadPartnerStationProfile,
  saveAccountSettings,
  savePartnerServiceCapacitySurvey
} from '@/features/atlas2026/singlepane/data-access/singlepaneRepository'
import {
  buildPartnerBurdenBreakdownFromHistory,
  derivePartnerStationSpecialtyGroups,
  selectCompletedPartnerSurveysNewestFirst,
  toNormalizedRadialDomainLoad
} from '@/features/atlas2026/singlepane/data-access/domainLoadMapping'
import { toSupabaseErrorMessage } from '@/features/atlas2026/singlepane/data-access/supabaseOptionalData'
import type { SinglePaneBootstrapState } from '@/features/atlas2026/singlepane/hooks/useSinglePaneBootstrapState'
import { upsertServiceCapacitySubmissionHistory } from '@/features/atlas2026/singlepane/useSinglePaneDataTransforms'

interface PartnerSurveyActionsInput {
  viewerRole: string
  effectivePartnerOrganizationName: string
  accountSettings: AccountSettings
  partnerServiceCapacitySurveyHistory: PartnerServiceCapacitySubmissionRecord[]
  setPartnerServiceCapacitySurveyHistory: Dispatch<SetStateAction<PartnerServiceCapacitySubmissionRecord[]>>
  setPartnerServiceCapacitySurveyError: Dispatch<SetStateAction<string | null>>
  setBootstrapState: Dispatch<SetStateAction<SinglePaneBootstrapState>>
  ensurePartnerSurveyWriteAllowed: () => void
}

export function usePartnerSurveyActions({
  viewerRole,
  effectivePartnerOrganizationName,
  accountSettings,
  partnerServiceCapacitySurveyHistory,
  setPartnerServiceCapacitySurveyHistory,
  setPartnerServiceCapacitySurveyError,
  setBootstrapState,
  ensurePartnerSurveyWriteAllowed
}: PartnerSurveyActionsInput) {
  const [isSavingPartnerServiceCapacitySurvey, setIsSavingPartnerServiceCapacitySurvey] = useState(false)

  async function savePartnerCapacitySurvey(input: PartnerServiceCapacitySubmissionInput) {
    ensurePartnerSurveyWriteAllowed()
    setIsSavingPartnerServiceCapacitySurvey(true)
    setPartnerServiceCapacitySurveyError(null)
    try {
      const saved = await savePartnerServiceCapacitySurvey(input)
      setPartnerServiceCapacitySurveyHistory((current) => {
        const nextHistory = upsertServiceCapacitySubmissionHistory(current, saved)
        if (saved.status === 'completed') {
          const completedHistory = selectCompletedPartnerSurveysNewestFirst(nextHistory)
          const latestCompleted = completedHistory[0] || null
          const nextBreakdown = buildPartnerBurdenBreakdownFromHistory(completedHistory, {
            subjectId: latestCompleted?.partnerId || input.header.organizationName,
            subjectLabel: latestCompleted?.header.organizationName || input.header.organizationName
          })
          setBootstrapState((bootstrapCurrent) => ({
            ...bootstrapCurrent,
            partnerLoadBreakdown: nextBreakdown,
            partnerLoad: toNormalizedRadialDomainLoad(nextBreakdown),
            partnerStationSpecialties: derivePartnerStationSpecialtyGroups(latestCompleted)
          }))
        }
        return nextHistory
      })
      const nextAccountSettings = {
        ...accountSettings,
        fullName: `${input.header.firstName} ${input.header.lastName}`.trim() || accountSettings.fullName,
        email: input.header.email || accountSettings.email,
        organization: input.header.organizationName
      }
      const refreshedStationProfile = await loadPartnerStationProfile(input.header.organizationName, {
        fullName: nextAccountSettings.fullName,
        email: nextAccountSettings.email
      })
      setBootstrapState((current) => ({
        ...current,
        accountSettings: nextAccountSettings,
        partnerStationProfile: refreshedStationProfile
      }))
      void saveAccountSettings(nextAccountSettings)
      return saved
    } catch (error) {
      setPartnerServiceCapacitySurveyError(toSupabaseErrorMessage(error, 'Unable to save service capacity survey.'))
      throw error
    } finally {
      setIsSavingPartnerServiceCapacitySurvey(false)
    }
  }

  async function reloadPartnerServiceCapacitySurveyHistory() {
    if (viewerRole !== 'partner') return
    const organizationName = effectivePartnerOrganizationName.trim()
    if (!organizationName) return
    setPartnerServiceCapacitySurveyError(null)
    try {
      setPartnerServiceCapacitySurveyHistory(await loadPartnerServiceCapacitySurveyHistory(organizationName))
    } catch (error) {
      setPartnerServiceCapacitySurveyError(toSupabaseErrorMessage(error, 'Unable to load service capacity survey.'))
    }
  }

  async function deletePartnerServiceCapacityDraft(submissionId: string) {
    ensurePartnerSurveyWriteAllowed()
    setIsSavingPartnerServiceCapacitySurvey(true)
    setPartnerServiceCapacitySurveyError(null)
    try {
      const deleted = await deletePartnerServiceCapacityDraftRecord(submissionId)
      setPartnerServiceCapacitySurveyHistory((current) =>
        current.filter((record) => record.id !== deleted.id && record.draftKey !== deleted.draftKey)
      )
      return deleted
    } catch (error) {
      setPartnerServiceCapacitySurveyError(toSupabaseErrorMessage(error, 'Unable to delete service capacity draft.'))
      throw error
    } finally {
      setIsSavingPartnerServiceCapacitySurvey(false)
    }
  }

  return {
    isSavingPartnerServiceCapacitySurvey,
    savePartnerServiceCapacitySurvey: savePartnerCapacitySurvey,
    reloadPartnerServiceCapacitySurveyHistory,
    deletePartnerServiceCapacityDraft
  }
}

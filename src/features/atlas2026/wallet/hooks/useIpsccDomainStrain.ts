import { useEffect, useMemo, useState } from 'react'
import type {
  IpsCompetencySelfAssessmentRecord,
  IpsccEncounterSubmissionRecord,
  IpsccEnrolleeFeedbackPrivacy
} from '@/features/atlas2026/shared/contracts'
import { loadIpsccDomainCrosswalk, loadMyIpsccDomainStrain } from '@/features/atlas2026/wallet/data/ipsccDomainCrosswalkRepository'
import {
  DEFAULT_IPSCC_DOMAIN_CROSSWALK,
  buildIpsccDomainStrainView,
  type IpsccDomainCrosswalkRow,
  type IpsccDomainStrainView
} from '@/features/atlas2026/wallet/domain/ipsccDomainStrain'

/**
 * Wallet radial-load strain from the Intentional Peer Support Core
 * Competencies (IPSCC) crosswalk, the caller's self-assessments, and
 * privacy-gated enrollee receipts.
 */
export function useIpsccDomainStrain(input: {
  selfAssessments: IpsCompetencySelfAssessmentRecord[]
  encounters: IpsccEncounterSubmissionRecord[]
  privacy: IpsccEnrolleeFeedbackPrivacy
}): IpsccDomainStrainView {
  const [crosswalk, setCrosswalk] = useState<IpsccDomainCrosswalkRow[]>(DEFAULT_IPSCC_DOMAIN_CROSSWALK)
  const [enrolleeLastThreeByKey, setEnrolleeLastThreeByKey] = useState<
    Partial<Record<IpsccDomainCrosswalkRow['competencyKey'], number[]>>
  >({})

  useEffect(() => {
    let cancelled = false
    void loadIpsccDomainCrosswalk()
      .then((rows) => {
        if (!cancelled) setCrosswalk(rows)
      })
      .catch(() => {
        if (!cancelled) setCrosswalk(DEFAULT_IPSCC_DOMAIN_CROSSWALK)
      })
    void loadMyIpsccDomainStrain()
      .then((rows) => {
        if (cancelled) return
        setEnrolleeLastThreeByKey(
          Object.fromEntries(rows.map((row) => [row.competencyKey, row.enrolleeLastThree]))
        )
      })
      .catch(() => {
        if (!cancelled) setEnrolleeLastThreeByKey({})
      })
    return () => {
      cancelled = true
    }
  }, [input.encounters.length, input.selfAssessments.length])

  return useMemo(
    () =>
      buildIpsccDomainStrainView({
        crosswalk,
        selfAssessments: input.selfAssessments,
        encounters: input.encounters,
        privacy: input.privacy,
        enrolleeLastThreeByKey
      }),
    [crosswalk, enrolleeLastThreeByKey, input.encounters, input.privacy, input.selfAssessments]
  )
}

import { useMemo } from 'react'
import type {
  AccessMatrixDataset,
  AdminPortalRegistry,
  EnrolleeIntakeRecord,
  EnrolleeProfile
} from '@/features/atlas2026/shared/contracts'
import type { CombinedEnrolleeRow, NavigatorCoverageOption } from './types'
import { getEmptyRegistry } from './adminDataControlPanelModel'
import {
  buildAdminDirectoryPeople,
  buildAdminEnrolleeRows,
  buildAdminOrganizations
} from './adminDirectorySource'
import { isNavigatorTier, isSupervisorClaimableTier, isSupervisorTier } from '@/features/atlas2026/singlepane/domain/roles'

interface AdminRegistryViewModelInput {
  registry: AdminPortalRegistry | null
  accessMatrixDataset: AccessMatrixDataset | null
  enrollees: EnrolleeProfile[]
  intakeFormsByEnrolleeId: Record<string, EnrolleeIntakeRecord>
}

// Live people, role assignments, enrollments, and partner organizations are the
// records this view reads. Registry rows only overlay directory notes.
export function useAdminRegistryViewModel({
  registry,
  accessMatrixDataset,
  enrollees,
  intakeFormsByEnrolleeId
}: AdminRegistryViewModelInput) {
  const effectiveRegistry = registry || getEmptyRegistry()
  const combinedPeople = useMemo(
    () => buildAdminDirectoryPeople(accessMatrixDataset, effectiveRegistry),
    [accessMatrixDataset, effectiveRegistry]
  )
  const combinedOrganizations = useMemo(
    () => buildAdminOrganizations(accessMatrixDataset, effectiveRegistry),
    [accessMatrixDataset, effectiveRegistry]
  )
  const visibleEnrollees = useMemo<CombinedEnrolleeRow[]>(
    () =>
      buildAdminEnrolleeRows({
        dataset: accessMatrixDataset,
        people: combinedPeople,
        enrollees,
        intakeFormsByEnrolleeId
      }),
    [accessMatrixDataset, combinedPeople, enrollees, intakeFormsByEnrolleeId]
  )

  // navigators lists t3a people, the tier an enrollee is assigned to. supervisedPeople
  // lists t3a and t2b people, the tiers a supervisor claims. Supervisor tiers are t4 and t4plus.
  const navigators = useMemo(() => combinedPeople.filter((person) => person.roles.some(isNavigatorTier)), [combinedPeople])
  const supervisedPeople = useMemo(() => combinedPeople.filter((person) => person.roles.some(isSupervisorClaimableTier)), [combinedPeople])
  const supervisors = useMemo(() => combinedPeople.filter((person) => person.roles.some(isSupervisorTier)), [combinedPeople])
  const navigatorCoverageOptions = useMemo<NavigatorCoverageOption[]>(
    () => (accessMatrixDataset?.people || [])
      .filter((person) => person.roleKeys.some(isNavigatorTier))
      .map((person) => ({
        id: person.id,
        label: person.fullName.trim() || person.email.trim() || person.id,
        email: person.email.trim()
      }))
      .sort((left, right) => left.label.localeCompare(right.label)),
    [accessMatrixDataset?.people]
  )

  return {
    effectiveRegistry,
    combinedOrganizations,
    combinedPeople,
    visibleEnrollees,
    navigators,
    supervisedPeople,
    supervisors,
    navigatorCoverageOptions
  }
}

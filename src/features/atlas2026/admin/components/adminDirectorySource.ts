import type {
  AccessMatrixDataset,
  AccessMatrixEnrollmentRecord,
  AdminPortalOrganizationRecord,
  AdminPortalPersonRecord,
  AdminPortalRegistry,
  EnrolleeIntakeRecord,
  EnrolleeProfile
} from '@/features/atlas2026/shared/contracts'
import type { CombinedEnrolleeRow } from './types'
import { buildExistingEnrolleeIntake, createDefaultFeaturePolicy } from './adminDataControlPanelModel'
import { isSystemAdmin } from '@/features/atlas2026/singlepane/domain/roles'

function registryPersonById(registry: AdminPortalRegistry) {
  return new Map(registry.people.map((person) => [person.id, person]))
}

function overlayDirectoryFields(
  live: AccessMatrixDataset['people'][number],
  stored: AdminPortalPersonRecord | undefined
): AdminPortalPersonRecord {
  // Live role keys stay on the row. Registry fields fill title, approval, and notes.
  return {
    id: live.id,
    fullName: live.fullName,
    email: live.email,
    title: stored?.title || '',
    roles: live.roleKeys,
    canViewNavigatorAssignmentNames: stored?.canViewNavigatorAssignmentNames ?? live.roleKeys.some(isSystemAdmin),
    approvalState: stored?.approvalState || 'approved',
    identityGroupId: stored?.identityGroupId || live.id,
    linkedEmails: stored?.linkedEmails?.length ? stored.linkedEmails : live.email ? [live.email.trim().toLowerCase()] : [],
    featurePolicy: stored?.featurePolicy || createDefaultFeaturePolicy(),
    organizationId: stored?.organizationId || null,
    reportsToPersonId: stored?.reportsToPersonId || null,
    linkedEnrolleeId: stored?.linkedEnrolleeId || null,
    status: stored?.status || 'active',
    notes: stored?.notes || ''
  }
}

/** Directory rows from `atlas.people` and active `atlas.people_role_assignments`. */
export function buildAdminDirectoryPeople(
  dataset: AccessMatrixDataset | null,
  registry: AdminPortalRegistry
): AdminPortalPersonRecord[] {
  const storedById = registryPersonById(registry)
  return (dataset?.people || []).map((person) => overlayDirectoryFields(person, storedById.get(person.id)))
}

function profileForEnrollment(
  assignment: AccessMatrixEnrollmentRecord,
  enrollees: EnrolleeProfile[]
): EnrolleeProfile {
  const existing = enrollees.find(
    (profile) => profile.enrollmentId === assignment.enrollmentId || profile.id === assignment.enrolleeId
  )
  if (existing) return existing
  // The roster row is missing, so the matrix assignment supplies the visible fields.
  return {
    id: assignment.enrolleeId,
    enrollmentId: assignment.enrollmentId,
    fullName: assignment.enrolleeName,
    dob: '',
    caseId: assignment.caseId,
    email: '',
    phones: [],
    assignedNavigator: '',
    zCodeTags: [],
    activeZCodeDetails: [],
    completedParentCodes: []
  }
}

/**
 * People whose active role assignment is enrollee.
 * Enrollment and intake fields attach when a live enrollment exists.
 */
export function buildAdminEnrolleeRows(input: {
  dataset: AccessMatrixDataset | null
  people: AdminPortalPersonRecord[]
  enrollees: EnrolleeProfile[]
  intakeFormsByEnrolleeId: Record<string, EnrolleeIntakeRecord>
}): CombinedEnrolleeRow[] {
  const assignmentsByPersonId = new Map(
    (input.dataset?.enrollmentAssignments || [])
      .filter((assignment) => assignment.enrolleePersonId)
      .map((assignment) => [assignment.enrolleePersonId, assignment])
  )
  return input.people
    .filter((person) => person.roles.includes('enrollee'))
    .map((person) => {
      const assignment = assignmentsByPersonId.get(person.id)
      const profile = assignment
        ? profileForEnrollment(assignment, input.enrollees)
        : {
            id: person.id,
            fullName: person.fullName,
            dob: '',
            caseId: '',
            email: person.email,
            phones: [],
            assignedNavigator: '',
            zCodeTags: [],
            activeZCodeDetails: [],
            completedParentCodes: []
          }
      return {
        kind: 'existing' as const,
        id: profile.id,
        profile,
        intake: buildExistingEnrolleeIntake(profile, input.intakeFormsByEnrolleeId[profile.id])
      }
    })
}

/** Partner organizations from the live access-matrix partner list. */
export function buildAdminOrganizations(
  dataset: AccessMatrixDataset | null,
  registry: AdminPortalRegistry
): AdminPortalOrganizationRecord[] {
  const storedById = new Map(registry.organizations.map((organization) => [organization.id, organization]))
  return (dataset?.partnerAssignments || []).map((partner) => {
    const stored = storedById.get(partner.partnerId)
    return {
      id: partner.partnerId,
      name: partner.organizationName,
      type: stored?.type || 'partner',
      countyName: stored?.countyName || '',
      primaryContactPersonId: partner.primaryContactPersonIds[0] || stored?.primaryContactPersonId || null,
      status: stored?.status || 'active',
      notes: stored?.notes || ''
    }
  })
}

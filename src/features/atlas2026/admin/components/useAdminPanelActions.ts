import { useMemo, type MutableRefObject } from 'react'
import type { AdminPortalFeaturePolicy, AdminPortalOrganizationRecord, AdminPortalPersonRecord, AdminPortalRegistry, AdminRoleCapabilityPolicies, AtlasRole, IntervalAssessmentRule, RegulationReviewSettings } from '@/features/atlas2026/shared/contracts'
import { isCapabilityAllowedForAnyRole } from '@/features/atlas2026/shared/roleCapabilityPolicy'
import { ADMIN_Z_CODE_PARENT_CODES, createDefaultFeaturePolicy, toAtlasRoles, type AdminDataControlPanelProps } from './adminDataControlPanelModel'
import type { CombinedEnrolleeRow, NavigatorCoverageOption, RegulationReviewRosterRow, SetState } from './types'

type AdminPanelActionContext = Pick<AdminDataControlPanelProps,
  | 'onSaveRegistry' | 'onOverrideEnrolleeZCodes' | 'onSaveIntake' | 'onSaveEnrollmentNavigators'
  | 'onSaveAccessMatrixPersonRoles' | 'onSaveIntervalAssessmentRule' | 'regulationReviewSettings' | 'onSaveRegulationReviewSettings'
> & {
  effectiveRegistry: AdminPortalRegistry
  enrolleeDraft: CombinedEnrolleeRow | null
  personDraft: AdminPortalPersonRecord | null
  organizationDraft: AdminPortalOrganizationRecord | null
  intervalRuleDraft: IntervalAssessmentRule | null
  regulationReviewDraft: RegulationReviewSettings | null
  combinedPeople: AdminPortalPersonRecord[]
  visibleEnrollees: CombinedEnrolleeRow[]
  navigatorCoverageOptions: NavigatorCoverageOption[]
  selectedDraftZCodes: string[]
  selectedDraftParentCodes: string[]
  previousZCodeOverlayHeightRef: MutableRefObject<number | null>
  setPortalMessage: SetState<string | null>
  setEnrolleeDraft: SetState<CombinedEnrolleeRow | null>
  setPersonDraft: SetState<AdminPortalPersonRecord | null>
  setOrganizationDraft: SetState<AdminPortalOrganizationRecord | null>
  setRegulationReviewDraft: SetState<RegulationReviewSettings | null>
  setActiveZCodeParentFilters: SetState<string[]>
  setIsZCodePickerOpen: SetState<boolean>
  setIsSubmittingEnrollee: SetState<boolean>
  setIsSavingRegulationReview: SetState<boolean>
}

export function useAdminPanelActions(context: AdminPanelActionContext) {
  const {
    effectiveRegistry,
    onSaveRegistry,
    setPortalMessage,
    setEnrolleeDraft,
    selectedDraftZCodes,
    selectedDraftParentCodes,
    setActiveZCodeParentFilters,
    previousZCodeOverlayHeightRef,
    setIsZCodePickerOpen,
    enrolleeDraft,
    setIsSubmittingEnrollee,
    onOverrideEnrolleeZCodes,
    onSaveIntake,
    personDraft,
    setPersonDraft,
    organizationDraft,
    setOrganizationDraft,
    navigatorCoverageOptions,
    onSaveEnrollmentNavigators,
    onSaveAccessMatrixPersonRoles,
    combinedPeople,
    intervalRuleDraft,
    onSaveIntervalAssessmentRule,
    regulationReviewDraft,
    regulationReviewSettings,
    visibleEnrollees,
    setRegulationReviewDraft,
    setIsSavingRegulationReview,
    onSaveRegulationReviewSettings,
  } = context

  async function commitRegistry(nextRegistry: AdminPortalRegistry, successMessage: string) {
    await onSaveRegistry({ ...nextRegistry, updatedAtIso: new Date().toISOString() })
    setPortalMessage(successMessage)
  }

  function withRegistryPerson(person: AdminPortalPersonRecord) {
    return { ...effectiveRegistry, people: [...effectiveRegistry.people.filter((entry) => entry.id !== person.id), person] }
  }

  function withRegistryOrganization(organization: AdminPortalOrganizationRecord) {
    return {
      ...effectiveRegistry,
      organizations: [...effectiveRegistry.organizations.filter((entry) => entry.id !== organization.id), organization],
    }
  }

  function updateEnrolleeDraftZCodes(nextTags: string[]) {
    const normalizedTags = Array.from(new Set(nextTags.map((value) => value.trim().toUpperCase()).filter(Boolean)))
    setEnrolleeDraft((current) => {
      if (!current) return current
      return current.kind === 'existing' ? { ...current, intake: { ...current.intake, zCodeTags: normalizedTags } } : { ...current, record: { ...current.record, zCodeTags: normalizedTags } }
    })
  }

  function toggleEnrolleeDraftZCode(code: string) {
    const normalizedCode = code.trim().toUpperCase()
    if (!normalizedCode) return
    updateEnrolleeDraftZCodes(selectedDraftZCodes.includes(normalizedCode) ? selectedDraftZCodes.filter((tag) => tag !== normalizedCode) : [...selectedDraftZCodes, normalizedCode])
  }

  function openZCodePicker() {
    setActiveZCodeParentFilters(selectedDraftParentCodes.length ? selectedDraftParentCodes : ADMIN_Z_CODE_PARENT_CODES.slice(0, 1))
    previousZCodeOverlayHeightRef.current = null
    setIsZCodePickerOpen(true)
  }

  function toggleZCodeParentFilter(parentCode: string) {
    const normalized = parentCode.trim().toUpperCase()
    setActiveZCodeParentFilters((current) => (current.includes(normalized) ? current.filter((value) => value !== normalized) : [...current, normalized]))
  }

  async function handleSaveEnrolleeDraft() {
    if (!enrolleeDraft) return
    setIsSubmittingEnrollee(true)
    try {
      if (enrolleeDraft.kind === 'existing') {
        const activeCodes = Array.from(new Set(enrolleeDraft.profile.activeZCodeDetails.map((detail) => detail.zCode.trim().toUpperCase()).filter(Boolean)))
        const removedWithoutReason = activeCodes.filter((code) => !selectedDraftZCodes.includes(code))
        if (removedWithoutReason.length) {
          setPortalMessage(`Unable to remove ${removedWithoutReason.join(', ')} here because each uncheck requires a reason. Use "update z-codes" on the enrollee page to record removals.`)
          return
        }
        if (!enrolleeDraft.profile.enrollmentId) {
          setPortalMessage(`Unable to save ${enrolleeDraft.intake.fullName || enrolleeDraft.profile.fullName}: enrollment id is missing.`)
          return
        }
        const result = await onOverrideEnrolleeZCodes(enrolleeDraft.profile.enrollmentId, {
          checkedZCodes: selectedDraftZCodes,
          uncheckReasons: [],
        })
        if (!result) throw new Error('Z-code override was not persisted by the database.')
        await onSaveIntake({ ...enrolleeDraft.intake, zCodeTags: result.zCodeTags })
        setEnrolleeDraft((current) => (current?.kind === 'existing' ? { ...current, intake: { ...current.intake, zCodeTags: result.zCodeTags } } : current))
        setPortalMessage(`Saved enrollee intake for ${enrolleeDraft.intake.fullName || enrolleeDraft.profile.fullName} with canonical z-code sync.`)
      } else {
        await commitRegistry(
          {
            ...effectiveRegistry,
            customEnrollees: [...effectiveRegistry.customEnrollees.filter((record) => record.enrolleeId !== enrolleeDraft.record.enrolleeId), enrolleeDraft.record],
          },
          `Saved custom enrollee draft for ${enrolleeDraft.record.fullName || enrolleeDraft.record.caseId || 'new enrollee'}.`,
        )
      }
    } catch (error) {
      setPortalMessage(error instanceof Error ? error.message : 'Unable to save enrollee updates right now.')
    } finally {
      setIsSubmittingEnrollee(false)
    }
  }

  async function handleArchiveEnrollee(row: CombinedEnrolleeRow) {
    // Archive identifiers preserve source history while removing active portal rows.
    await commitRegistry(
      {
        ...effectiveRegistry,
        archivedEnrolleeIds: Array.from(new Set([...effectiveRegistry.archivedEnrolleeIds, row.id])),
        customEnrollees: row.kind === 'custom' ? effectiveRegistry.customEnrollees.filter((record) => record.enrolleeId !== row.id) : effectiveRegistry.customEnrollees,
      },
      'Enrollee record archived from the admin portal.',
    )
    setEnrolleeDraft(null)
  }

  async function handleSavePersonDraft() {
    if (!personDraft) return
    const livePerson = combinedPeople.find((entry) => entry.id === personDraft.id)
    if (!livePerson) {
      setPortalMessage('This directory row is not a live person, so it cannot be saved.')
      return
    }
    const primaryEmail = personDraft.email.trim().toLowerCase()
    const linkedEmails = Array.from(new Set([primaryEmail, ...personDraft.linkedEmails.map((value) => value.trim().toLowerCase())].filter(Boolean)))
    // Tier keys stay on the live assignment. Partner and enrollee follow the draft.
    const nextRoles = [
      ...livePerson.roles.filter((role) => role !== 'partner' && role !== 'enrollee'),
      ...personDraft.roles.filter((role) => role === 'partner' || role === 'enrollee')
    ]
    await onSaveAccessMatrixPersonRoles(personDraft.id, nextRoles)
    await commitRegistry(
      withRegistryPerson({
        ...personDraft,
        roles: nextRoles,
        linkedEmails,
        identityGroupId: personDraft.identityGroupId.trim() || personDraft.id,
      }),
      `Saved ${personDraft.fullName || 'person'} in the directory.`,
    )
  }

  async function handleDeletePerson(person: AdminPortalPersonRecord) {
    setPortalMessage(`${person.fullName || 'This person'} stays on the live directory. Role and standing are changed on the person record.`)
  }

  function syncDirectoryDraftPermissions(personId: string, featurePolicy: AdminPortalFeaturePolicy, canViewNavigatorAssignmentNames: boolean) {
    // Directory identity edits stay in the draft. Only the permission fields move,
    // so saving a name later does not write back a stale exception map.
    setPersonDraft((current) =>
      current && current.id === personId ? { ...current, featurePolicy, canViewNavigatorAssignmentNames } : current
    )
  }

  async function handleSavePersonFeaturePolicy(personId: string, featurePolicy: AdminPortalFeaturePolicy) {
    const person = combinedPeople.find((entry) => entry.id === personId)
    if (!person) return
    const canViewNavigatorAssignmentNames = isCapabilityAllowedForAnyRole(
      toAtlasRoles(person.roles),
      'actionToggles',
      'assignmentBoard.viewNavigatorNames',
      featurePolicy.actionToggles,
      effectiveRegistry.rolePolicies
    )
    const nextPerson = { ...person, featurePolicy, canViewNavigatorAssignmentNames }
    await commitRegistry(withRegistryPerson(nextPerson), `Saved permission record for ${person.fullName || person.email || 'person'}.`)
    syncDirectoryDraftPermissions(personId, featurePolicy, canViewNavigatorAssignmentNames)
  }

  async function handleSaveRolePolicies(rolePolicies: AdminRoleCapabilityPolicies, role: AtlasRole) {
    // The legacy navigator-name flag follows the role unless that person already
    // has an exception, so a role change does not leave stored people behind.
    const people = effectiveRegistry.people.map((person) => {
      if (Object.prototype.hasOwnProperty.call(person.featurePolicy.actionToggles, 'assignmentBoard.viewNavigatorNames')) return person
      const canViewNavigatorAssignmentNames = isCapabilityAllowedForAnyRole(
        toAtlasRoles(person.roles),
        'actionToggles',
        'assignmentBoard.viewNavigatorNames',
        undefined,
        rolePolicies
      )
      return canViewNavigatorAssignmentNames === person.canViewNavigatorAssignmentNames
        ? person
        : { ...person, canViewNavigatorAssignmentNames }
    })
    await commitRegistry({ ...effectiveRegistry, rolePolicies, people }, `Saved ${role} role permissions.`)
  }

  async function handleClearPersonPermissionExceptions(person: AdminPortalPersonRecord) {
    const canViewNames = isCapabilityAllowedForAnyRole(
      toAtlasRoles(person.roles),
      'actionToggles',
      'assignmentBoard.viewNavigatorNames',
      undefined,
      effectiveRegistry.rolePolicies
    )
    const resetPerson = { ...person, canViewNavigatorAssignmentNames: canViewNames, featurePolicy: createDefaultFeaturePolicy() }
    await commitRegistry(withRegistryPerson(resetPerson), `Cleared permission exceptions for ${person.fullName || person.email || 'person'}.`)
    syncDirectoryDraftPermissions(resetPerson.id, resetPerson.featurePolicy, resetPerson.canViewNavigatorAssignmentNames)
  }

  async function handleSaveOrganizationDraft() {
    if (organizationDraft) await commitRegistry(withRegistryOrganization(organizationDraft), `Saved ${organizationDraft.name || 'organization'} in the organization registry.`)
  }

  async function handleDeleteOrganization(organization: AdminPortalOrganizationRecord) {
    // Clear references with the archive command to avoid dangling organization ownership.
    await commitRegistry(
      {
        ...effectiveRegistry,
        organizations: effectiveRegistry.organizations.filter((entry) => entry.id !== organization.id),
        archivedOrganizationIds: Array.from(new Set([...effectiveRegistry.archivedOrganizationIds, organization.id])),
        people: effectiveRegistry.people.map((person) => (person.organizationId === organization.id ? { ...person, organizationId: null } : person)),
      },
      'Organization removed from the active portal view.',
    )
    setOrganizationDraft(null)
  }

  async function handleNavigatorAssignment(row: CombinedEnrolleeRow, navigatorName: string) {
    if (row.kind === 'existing') {
      await onSaveIntake({ ...row.intake, assignedNavigator: navigatorName })
      setPortalMessage(`Reassigned ${row.intake.fullName || row.profile.fullName} to ${navigatorName || 'no navigator'}.`)
      return
    }
    const nextRecord = { ...row.record, assignedNavigator: navigatorName }
    await commitRegistry(
      {
        ...effectiveRegistry,
        customEnrollees: effectiveRegistry.customEnrollees.map((record) => (record.enrolleeId === nextRecord.enrolleeId ? nextRecord : record)),
      },
      `Updated coverage assignment for ${row.record.fullName || row.record.caseId || 'custom enrollee'}.`,
    )
  }

  async function handleNavigatorCoverageSelection(row: CombinedEnrolleeRow, navigatorPersonIds: string[]) {
    if (row.kind !== 'existing') {
      await handleNavigatorAssignment(row, navigatorCoverageOptions.find((option) => option.id === navigatorPersonIds[0])?.label || '')
      return
    }
    if (!row.profile.enrollmentId) {
      setPortalMessage(`Unable to update ${row.intake.fullName || row.profile.fullName}: enrollment id is missing.`)
      return
    }
    await onSaveEnrollmentNavigators(row.profile.enrollmentId, navigatorPersonIds)
    setPortalMessage(`Updated coverage for ${row.intake.fullName || row.profile.fullName} to ${navigatorPersonIds.length} navigator${navigatorPersonIds.length === 1 ? '' : 's'}.`)
  }

  async function handlePersonSupervisorAssignment(personId: string, supervisorId: string | null) {
    const person = combinedPeople.find((entry) => entry.id === personId)
    if (person) await commitRegistry(withRegistryPerson({ ...person, reportsToPersonId: supervisorId }), `Updated reporting line for ${person.fullName || 'selected person'}.`)
  }

  async function handlePersonOrganizationAssignment(personId: string, organizationId: string | null) {
    const person = combinedPeople.find((entry) => entry.id === personId)
    if (person) await commitRegistry(withRegistryPerson({ ...person, organizationId }), `Updated organization ownership for ${person.fullName || 'selected person'}.`)
  }

  async function handleSaveIntervalRule() {
    if (!intervalRuleDraft) return
    await onSaveIntervalAssessmentRule(intervalRuleDraft)
    setPortalMessage(`Saved interval rule for ${intervalRuleDraft.title || 'assessment rule'}.`)
  }

  const effectiveRegulationReview = regulationReviewDraft ?? regulationReviewSettings
  const regulationReviewRoster = useMemo<RegulationReviewRosterRow[]>(() => {
    const rows = visibleEnrollees.map((row) => ({
      enrolleeId: row.kind === 'existing' ? row.profile.id : row.record.enrolleeId,
      enrolleeName: row.kind === 'existing' ? row.profile.fullName : row.record.fullName,
    }))
    const knownIds = new Set(rows.map((row) => row.enrolleeId))
    Object.values(effectiveRegulationReview.enrolleeSettings).forEach((entry) => {
      if (!knownIds.has(entry.enrolleeId)) rows.push({ enrolleeId: entry.enrolleeId, enrolleeName: entry.enrolleeName || entry.enrolleeId })
    })
    return rows.sort((left, right) => left.enrolleeName.localeCompare(right.enrolleeName))
  }, [effectiveRegulationReview.enrolleeSettings, visibleEnrollees])

  function updateRegulationReviewEnrolleeSetting(enrolleeId: string, enrolleeName: string, patch: Partial<Pick<RegulationReviewSettings['enrolleeSettings'][string], 'isActive' | 'cadence'>>) {
    const existing = effectiveRegulationReview.enrolleeSettings[enrolleeId]
    setRegulationReviewDraft({
      ...effectiveRegulationReview,
      enrolleeSettings: {
        ...effectiveRegulationReview.enrolleeSettings,
        [enrolleeId]: {
          enrolleeId,
          enrolleeName,
          isActive: existing ? existing.isActive : effectiveRegulationReview.isActiveForNewEnrollees,
          cadence: existing ? existing.cadence : null,
          ...patch,
          updatedAtIso: new Date().toISOString(),
        },
      },
    })
  }

  async function handleSaveRegulationReviewSettings() {
    if (!regulationReviewDraft) return
    setIsSavingRegulationReview(true)
    try {
      await onSaveRegulationReviewSettings(regulationReviewDraft)
      setRegulationReviewDraft(null)
      setPortalMessage('Saved forced regulation review settings.')
    } finally {
      setIsSavingRegulationReview(false)
    }
  }

  return {
    toggleEnrolleeDraftZCode,
    openZCodePicker,
    toggleZCodeParentFilter,
    handleSaveEnrolleeDraft,
    handleArchiveEnrollee,
    handleSavePersonDraft,
    handleDeletePerson,
    handleSavePersonFeaturePolicy,
    handleSaveRolePolicies,
    handleClearPersonPermissionExceptions,
    handleSaveOrganizationDraft,
    handleDeleteOrganization,
    handleNavigatorAssignment,
    handleNavigatorCoverageSelection,
    handlePersonSupervisorAssignment,
    handlePersonOrganizationAssignment,
    handleSaveIntervalRule,
    effectiveRegulationReview,
    regulationReviewRoster,
    updateRegulationReviewEnrolleeSetting,
    handleSaveRegulationReviewSettings,
  }
}

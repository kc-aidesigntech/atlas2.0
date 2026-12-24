import { useCallback, useMemo, useRef, useState } from 'react'
import type {
  AdminDeletableServiceCapacitySubmissionRecord, AtlasRole, EnrolleeIntakeRecord,
  EnrolleeProfile, NavigatorEnrollmentAssignmentRecord, NavigatorProgramState,
  PartnerIdentifierRecord, PartnerTroubleshootingGrant, TroubleshootingSessionState,
  UnassignedEnrolleePickupRecord, ZCodeDomainSurveyHistorySummary,
} from '@/features/atlas2026/shared/contracts'
import {
  ensurePartnerIdentifierRecordForSurvey, loadNavigatorEnrollmentAssignments,
  loadPartnerStationProfile, searchPartnerIdentifierRecordMatches,
} from '@/features/atlas2026/singlepane/data-access/singlepaneRepository'
import { useAdminAccessMatrixState } from '@/features/atlas2026/singlepane/hooks/useAdminAccessMatrixState'
import { useRemoteTroubleshootingSession } from '@/features/atlas2026/singlepane/hooks/useRemoteTroubleshootingSession'
import { useSinglePaneBootstrapEffects } from '@/features/atlas2026/singlepane/hooks/useSinglePaneBootstrapEffects'
import { useSinglePaneBootstrapState, patchCachedScribeMenu } from '@/features/atlas2026/singlepane/hooks/useSinglePaneBootstrapState'
import { setScribeOnMenuList } from '@/features/atlas2026/scribe/scribeMenuVisibility'
import { useSinglePaneViewerState } from '@/features/atlas2026/singlepane/hooks/useSinglePaneViewerState'
import { useSinglePaneWorkspaceDerivedState } from '@/features/atlas2026/singlepane/hooks/useSinglePaneWorkspaceDerivedState'
import { useSinglePaneWorkspaceActions, type SinglePaneWriteActionKey } from '@/features/atlas2026/singlepane/hooks/useSinglePaneWorkspaceActions'
import { DEFAULT_SERVICE_CAPACITY_SURVEY_DEFINITION, flattenSurveyPrompts } from '@/features/atlas2026/singlepane/data/serviceCapacitySurveyCatalog'
import { SESSION_ACTIVE_MENU_KEY, readSessionRole, readSessionStorageValue } from '@/features/atlas2026/singlepane/domain/sessionStorage'
import { createNavigatorProgramState } from '@/features/atlas2026/singlepane/domain/ipsccSeeds'
import { normalizeZCode } from '@/features/atlas2026/singlepane/domain/loadsRoutes'
import { isNavigatorTier, isSystemAdmin } from '@/features/atlas2026/singlepane/domain/roles'

export function useSinglePaneWorkspaceState(initialRole: AtlasRole = 't3a') {
  const [role, setRoleState] = useState<AtlasRole>(() => readSessionRole(initialRole))
  const adminDefaultAppliedForEmailRef = useRef<string | null>(null)
  const [activeMenu, setActiveMenu] = useState<string>(() => readSessionStorageValue(SESSION_ACTIVE_MENU_KEY) || '')
  const [navigatorProgramState, setNavigatorProgramState] = useState<NavigatorProgramState>(createNavigatorProgramState())
  const [partnerTroubleshootingGrants, setPartnerTroubleshootingGrants] = useState<Record<string, PartnerTroubleshootingGrant>>({})
  const [remoteSession, setRemoteSession] = useState<TroubleshootingSessionState | null>(null)
  const [remotePartnerStationProfile, setRemotePartnerStationProfile] = useState<Awaited<ReturnType<typeof loadPartnerStationProfile>> | null>(null)
  const [navigatorProgramError, setNavigatorProgramError] = useState<string | null>(null)
  const [sessionEmail, setSessionEmail] = useState('')
  const [authoritativeAccountRoles, setAuthoritativeAccountRoles] = useState<AtlasRole[]>([])
  const [navigatorEnrollmentAssignments, setNavigatorEnrollmentAssignments] = useState<NavigatorEnrollmentAssignmentRecord[]>([])
  const [navigatorEnrollmentAssignmentsError, setNavigatorEnrollmentAssignmentsError] = useState<string | null>(null)
  const [isLoadingNavigatorEnrollmentAssignments, setIsLoadingNavigatorEnrollmentAssignments] = useState(false)
  const [assigningNavigatorEnrollmentId, setAssigningNavigatorEnrollmentId] = useState<string | null>(null)
  // The dropdown shows new assignments until the roster returns the matching enrollees.
  const [pendingAssignmentEnrollees, setPendingAssignmentEnrollees] = useState<EnrolleeProfile[]>([])
  const [demoTaggedEnrollmentIds, setDemoTaggedEnrollmentIds] = useState<string[]>([])
  const [publicQueueRecords, setPublicQueueRecords] = useState<UnassignedEnrolleePickupRecord[]>([])
  const [zCodeDomainSurveyHistorySummary, setZCodeDomainSurveyHistorySummary] = useState<ZCodeDomainSurveyHistorySummary[]>([])
  const [adminDeletableServiceCapacitySubmissions, setAdminDeletableServiceCapacitySubmissions] = useState<AdminDeletableServiceCapacitySubmissionRecord[]>([])
  const [isLoadingAdminDeletableServiceCapacitySubmissions, setIsLoadingAdminDeletableServiceCapacitySubmissions] = useState(false)
  const [deletingAdminServiceCapacitySubmissionId, setDeletingAdminServiceCapacitySubmissionId] = useState<string | null>(null)
  const [adminServiceCapacityDeletionError, setAdminServiceCapacityDeletionError] = useState<string | null>(null)
  const [isLoadingZCodeDomainSurveyHistorySummary, setIsLoadingZCodeDomainSurveyHistorySummary] = useState(false)
  const [isSavingZCodeDomainSurveyNullification, setIsSavingZCodeDomainSurveyNullification] = useState(false)
  const [zCodeDomainSurveyHistoryError, setZCodeDomainSurveyHistoryError] = useState<string | null>(null)
  const { state: bootstrap, setState: setBootstrapState, reload: reloadBootstrapState } = useSinglePaneBootstrapState(role)
  const {
    isLoading, error: bootstrapError, enrollees, loads, loadBreakdownsByEnrolleeId, timelineConfig,
    timelineConfigsByEnrolleeId, logs, enrollmentRequests, countyHeatmap, adminMetrics, partnerLoad,
    partnerLoadBreakdown, partnerStationSpecialties, accountSettings, partnerStationProfile, intakeFormsByEnrolleeId,
    navigatorCompetencyAssessments
  } = bootstrap

  const viewerRole = remoteSession?.targetRole || role
  const { adminPortalRegistry, accessMatrixDataset, isSavingAdminPortalRegistry, isSavingAccessMatrix, adminPortalRegistryError, accessMatrixError, saveAdminPortalRegistry, saveAccessMatrixPersonRoles, saveAccessMatrixPersonTier, markAccessMatrixPersonTierAlum, saveAccessMatrixPersonLucidEmployee, saveAccessMatrixPersonDesignation, saveAccessMatrixEnrollmentNavigators, saveAccessMatrixSupervisorAssignments, toggleSupervisorManagedNavigator, saveAccessMatrixPartnerPrimaryContacts } = useAdminAccessMatrixState({
    viewerRole,
    role,
    sessionEmail,
    accountSettings,
    remoteSessionActive: Boolean(remoteSession?.isActive),
    getViewerPersonId: () => viewerPerson?.id || null,
    canAccessAdminRegistryCards: () => viewerCanAccessAdminRegistryCards,
    ensureAdminPermissionWrite,
    refreshAssignmentParityViews,
  })
  const remotePartnerAssignment = remoteSession?.targetRole === 'partner' && accessMatrixDataset ? accessMatrixDataset.partnerAssignments.find((partner) => partner.primaryContactPersonIds.includes(remoteSession.targetPersonId)) || null : null
  const isNavigatorMyStationView = isNavigatorTier(viewerRole) && activeMenu.trim().toLowerCase() === 'my station'
  const isPartnerStationView = viewerRole === 'partner' || isNavigatorMyStationView
  const serviceCapacityPromptByNormalizedZCode = useMemo(() => {
    return new Map(flattenSurveyPrompts(DEFAULT_SERVICE_CAPACITY_SURVEY_DEFINITION.sections).map((prompt) => [normalizeZCode(prompt.normalizedZCode || prompt.zCode), prompt]))
  }, [])
  const effectivePartnerOrganizationName = remoteSession?.targetRole === 'partner' ? remotePartnerAssignment?.organizationName || remoteSession.targetOrganizationName || '' : partnerStationProfile?.organizationName?.trim() || accountSettings.organization
  const effectiveAccountSettings = useMemo(
    () =>
      remoteSession
        ? {
            ...accountSettings,
            fullName: remoteSession.targetDisplayName || accountSettings.fullName,
            email: remoteSession.targetEmail || accountSettings.email,
            organization: remoteSession.targetOrganizationName || accountSettings.organization,
          }
        : accountSettings,
    [accountSettings, remoteSession],
  )
  const effectivePartnerStationProfile = remoteSession?.targetRole === 'partner' ? remotePartnerStationProfile : partnerStationProfile
  const viewer = useSinglePaneViewerState({
    role,
    viewerRole,
    sessionEmail,
    authoritativeAccountRoles,
    accountSettings,
    remoteSession,
    accessMatrixDataset,
    adminPortalRegistry,
    demoTaggedEnrollmentIds,
    enrollees,
    loads,
    loadBreakdownsByEnrolleeId,
    isPartnerStationView,
    partnerLoad,
    partnerLoadBreakdown,
    timelineConfig,
    timelineConfigsByEnrolleeId,
    intakeFormsByEnrolleeId,
    logs,
  })
  const {
    isViewerPolicyAllowed, hasPermission, viewerPermissionKeys, viewerTier, permissionSource, viewerPerson,
    viewerCanViewNavigatorAssignmentNames, viewerCanAccessAssignmentBoard, viewerCanUseAssignmentActions,
    viewerCanAddAssignmentBoardReferral, viewerCanAccessAdminRegistryCards, navigatorAssignmentProfiles,
    selectedEnrolleeId, setSelectedEnrolleeId, scopedEnrollees, selectedEnrollee, selectedTimelineConfig,
    selectedIntake, hasSavedIntake, selectedLogs,
  } = viewer
  // Until the tier row loads, the switch uses the account roles and the current pane role.
  const canSwitchActiveExperience = useMemo(
    () => (viewerTier?.tierKey ? isSystemAdmin(viewerTier.tierKey) : authoritativeAccountRoles.some(isSystemAdmin) || isSystemAdmin(role)),
    [authoritativeAccountRoles, role, viewerTier?.tierKey]
  )
  const signedInTier = viewerTier?.tierKey ?? null
  // Menus, the nav label, and the role view read this. A coordinator may keep
  // a preview role; every other account is the tier row, including this render.
  const paneRole: AtlasRole = remoteSession?.targetRole
    ? viewerRole
    : signedInTier && !isSystemAdmin(signedInTier)
      ? signedInTier
      : viewerRole
  if (signedInTier && !remoteSession && !isSystemAdmin(signedInTier) && role !== signedInTier) {
    setRoleState(signedInTier)
  }
  // The timeline calls this after the workspace actions have been initialized.
  function saveEnrolleeIntake(nextIntake: EnrolleeIntakeRecord) {
    return workspaceActions.saveEnrolleeIntake(nextIntake)
  }

  const derived = useSinglePaneWorkspaceDerivedState({
    bootstrap, viewer, viewerRole: paneRole, activeMenu, remoteSession, effectiveAccountSettings,
    effectivePartnerStationProfile, effectivePartnerOrganizationName, isPartnerStationView,
    navigatorProgramState, publicQueueRecords, serviceCapacityPromptByNormalizedZCode,
    setBootstrapState, setNavigatorProgramState, setNavigatorProgramError, setPublicQueueRecords,
    saveEnrolleeIntake, ensureWriteAllowed, refreshAssignmentParityViews, accessMatrixDataset,
    navigatorEnrollmentAssignments, setAssigningNavigatorEnrollmentId, setNavigatorEnrollmentAssignmentsError,
    setPendingAssignmentEnrollees
  })

  const troubleshooting = useRemoteTroubleshootingSession({
    accessMatrixDataset, partnerTroubleshootingGrants, setPartnerTroubleshootingGrants, setRemoteSession,
    ensureAdminPermissionWrite
  })
  const workspaceActions = useSinglePaneWorkspaceActions({
    remoteSession, role, viewerRole, partnerStationProfile, setBootstrapState, refreshAssignmentParityViews,
    ensureWriteAllowed, ensureRegulationReviewSettingForEnrollee:
      derived.ensureRegulationReviewSettingForEnrollee, selectedEnrollee,
    setIsLoadingZCodeDomainSurveyHistorySummary, setZCodeDomainSurveyHistoryError,
    setZCodeDomainSurveyHistorySummary, setIsLoadingAdminDeletableServiceCapacitySubmissions,
    setAdminServiceCapacityDeletionError, setAdminDeletableServiceCapacitySubmissions,
    ensureAdminPermissionWrite, setIsSavingZCodeDomainSurveyNullification,
    effectiveAccountSettings, setDeletingAdminServiceCapacitySubmissionId
  })
  const topMenus = useMemo(() => derived.selectedRoleConfig.topMenus.filter((menu) => Boolean(menu?.trim())), [derived.selectedRoleConfig.topMenus])
  useSinglePaneBootstrapEffects({
    role: paneRole, viewerRole: paneRole, activeMenu, selectedRoleTopMenus: topMenus,
    selectedRoleTopMenusKey: topMenus.join('||'), remoteSession, setRemoteSession,
    setRoleState, setActiveMenu, sessionEmail, setSessionEmail, authoritativeAccountRoles,
    setAuthoritativeAccountRoles, adminDefaultAppliedForEmailRef, accountSettings, viewerPerson, viewerTier,
    remotePartnerOrganizationName: remotePartnerAssignment?.organizationName || null,
    navigatorAssignmentProfiles, scopedEnrollees, enrollees, setBootstrapState,
    setNavigatorProgramState, setNavigatorProgramError, setPartnerTroubleshootingGrants,
    setRemotePartnerStationProfile, setNavigatorEnrollmentAssignments, setNavigatorEnrollmentAssignmentsError,
    setIsLoadingNavigatorEnrollmentAssignments, setPendingAssignmentEnrollees, setDemoTaggedEnrollmentIds,
    setPublicQueueRecords, setZCodeDomainSurveyHistorySummary, setZCodeDomainSurveyHistoryError,
    setAdminDeletableServiceCapacitySubmissions, setAdminServiceCapacityDeletionError,
    reloadZCodeDomainSurveyHistory: workspaceActions.reloadZCodeDomainSurveyHistory,
    reloadAdminDeletableServiceCapacitySubmissions: workspaceActions.reloadAdminDeletableServiceCapacitySubmissions,
  })

  async function refreshAssignmentParityViews() {
    await Promise.all([
      // Assignment board and bootstrap are the canonical read paths for navigator claim state.
      loadNavigatorEnrollmentAssignments({ profileRows: navigatorAssignmentProfiles }).then((rows) => {
        setNavigatorEnrollmentAssignments(rows)
        setNavigatorEnrollmentAssignmentsError(null)
      }),
      reloadBootstrapState(),
    ])
  }

  function ensureWriteAllowed(actionKey: SinglePaneWriteActionKey, actionLabel: string) {
    if (remoteSession?.targetRole === 'partner' && !remoteSession.partnerGrant?.allowWrite) {
      throw new Error('This partner troubleshooting session is read-only until the partner grants write access.')
    }
    if (!isViewerPolicyAllowed('actionToggles', actionKey)) {
      throw new Error(`You do not have permission to ${actionLabel}.`)
    }
  }

  function ensureAdminPermissionWrite(actionLabel: string) {
    if (remoteSession) {
      throw new Error(`Exit troubleshooting mode before attempting to ${actionLabel}.`)
    }
    if (!isSystemAdmin(viewerRole)) {
      throw new Error(`Only coordinators (T4+) can ${actionLabel}.`)
    }
  }

  async function searchPartnerIdentifierMatches(firstName: string, lastName: string): Promise<PartnerIdentifierRecord[]> {
    return searchPartnerIdentifierRecordMatches(firstName, lastName)
  }

  async function ensurePartnerIdentifier(header: { firstName: string; lastName: string; organizationName: string; email?: string | null }): Promise<PartnerIdentifierRecord> {
    return ensurePartnerIdentifierRecordForSurvey(header)
  }

  const setRole = useCallback(
    (nextRole: AtlasRole) => {
      if (!authoritativeAccountRoles.some(isSystemAdmin)) return
      setRoleState(nextRole)
    },
    [authoritativeAccountRoles],
  )

  const applyScribeMenuVisibility = useCallback(
    (targetRole: AtlasRole, visible: boolean) => {
      // The open workspace and any prefetched role payloads both read these
      // menus, so a toggle has to update both or a role switch restores the old list.
      patchCachedScribeMenu(targetRole, visible)
      setBootstrapState((current) => ({
        ...current,
        roleConfigs: current.roleConfigs.map((config) =>
          config.role === targetRole ? { ...config, topMenus: setScribeOnMenuList(config.topMenus, visible) } : config
        )
      }))
    },
    [setBootstrapState]
  )

  return {
    ...derived,
    ...troubleshooting,
    ...workspaceActions,
    role: paneRole, viewerRole: paneRole, setRole, remoteSession, partnerTroubleshootingGrants,
    selectedEnrolleeId, setSelectedEnrolleeId, activeMenu, setActiveMenu,
    isLoading, bootstrapError, enrollees: scopedEnrollees, rosterEnrollees: enrollees, selectedEnrollee,
    selectedLoad: derived.effectiveSelectedLoad,
    selectedLoadBreakdown: derived.effectiveSelectedLoadBreakdown,
    selectedLogs,
    timelineConfig: selectedTimelineConfig, enrollmentRequests, countyHeatmap, adminMetrics,
    zCodeDomainSurveyHistorySummary, adminDeletableServiceCapacitySubmissions,
    isLoadingAdminDeletableServiceCapacitySubmissions, deletingAdminServiceCapacitySubmissionId,
    adminServiceCapacityDeletionError, isLoadingZCodeDomainSurveyHistorySummary,
    isSavingZCodeDomainSurveyNullification, zCodeDomainSurveyHistoryError,
    partnerStationSpecialties, adminPortalRegistry, adminPortalRegistryError,
    accessMatrixDataset, accessMatrixError, navigatorProgramState: derived.mergedNavigatorProgramState,
    navigatorProgramError, partnerStripReferredDots: derived.partnerStripJourneyModel.referredDots,
    partnerStripActiveDots: derived.partnerStripJourneyModel.activeDots,
    partnerStripSuccessHistory: derived.partnerStripJourneyModel.successHistory,
    navigatorSelfAwarenessCorrelationRows: derived.navigatorSelfAwarenessCorrelation.rows,
    navigatorSelfAwarenessSummary: derived.navigatorSelfAwarenessCorrelation.summary,
    navigatorEnrollmentAssignments: derived.navigatorAssignmentBoardRows,
    viewerCanViewNavigatorAssignmentNames, viewerCanAccessAssignmentBoard,
    viewerCanUseAssignmentActions, viewerCanAddAssignmentBoardReferral,
    viewerCanAccessAdminRegistryCards, hasPermission, viewerPermissionKeys, viewerTier,
    permissionSource, navigatorEnrollmentAssignmentsError,
    isLoadingNavigatorEnrollmentAssignments, assigningNavigatorEnrollmentId,
    pendingAssignmentEnrollees, regulationReviewSettings: derived.effectiveRegulationReviewSettings,
    searchPartnerIdentifierMatches, ensurePartnerIdentifier, navigatorCompetencyAssessments,
    accountSettings: effectiveAccountSettings, partnerStationProfile: effectivePartnerStationProfile,
    intakeFormsByEnrolleeId, selectedIntake, hasSavedIntake, canSwitchActiveExperience,
    isSavingAdminPortalRegistry, isSavingAccessMatrix,
    viewerCanWrite: remoteSession?.targetRole === 'partner' ? Boolean(remoteSession.partnerGrant?.allowWrite) : true,
    saveAdminPortalRegistry, saveAccessMatrixPersonRoles, saveAccessMatrixPersonTier,
    markAccessMatrixPersonTierAlum, saveAccessMatrixPersonLucidEmployee, saveAccessMatrixPersonDesignation,
    saveAccessMatrixEnrollmentNavigators,
    saveAccessMatrixSupervisorAssignments, toggleSupervisorManagedNavigator,
    saveAccessMatrixPartnerPrimaryContacts,
    applyScribeMenuVisibility,
    refreshAssignmentParityViews,
  }
}

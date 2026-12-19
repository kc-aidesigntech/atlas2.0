import React from 'react'
import { useSupabaseAuth } from '../../../../auth/SupabaseAuthProvider'
import { hasSupabaseConfig, isSinglePaneSupabaseBootstrapEnabled } from '../../../../lib/supabaseClient'
import { AtlasCloseButton, AtlasTextButton } from '../../components/AtlasPrimitives'
import AccountSettingsPanel from '../components/AccountSettingsPanel'
import ContextPanels from '../components/ContextPanels'
import MobileRouteBoardPanel from '../components/MobileRouteBoardPanel'
// The in-depth enrollee burden survey (EnrolleeBurdenSurveyPanel and its data
// plumbing in useSinglePaneData / enrolleeBurdenSurveyRepository) is preserved
// in the repo for future reincorporation, but is un-wired from this entry
// point in favor of the streamlined Z-code override panel below.
import EnrolleeZCodeOverridePanel from '../components/EnrolleeZCodeOverridePanel'
import RoleMenus from '../components/RoleMenus'
import TopNav from '../components/TopNav'
import { SP_COLORS } from '@/features/atlas2026/shared/theme'
import type { AtlasRole, DomainLoadDrilldownTarget, RouteCandidateRecord, StabilizationPhase } from '../types'
import { useSinglePaneData } from '../useSinglePaneData'
import { workspaceLoadMetrics } from '../workspaceLoadMetrics'
import { useWorkspaceOverlayRouter } from './useWorkspaceOverlayRouter'
import { LazyPanelFallback, WorkspaceLoadingShell, WorkspaceLoadingSpinner } from './WorkspaceLoadingStates'
import WorkspaceFrame from './WorkspaceFrame'
import { isWarmLineMenu, openPrayPhoneAgentFromWorkspace } from '../data-access/prayphoneSubapp'
import { navigateWorkspace, workspaceMenuFromLocation } from '../pages/workspaceRoutes'
import { isTierFeatureScreenId } from '../components/tierFeaturePanels/tierFeatureScreenIds'
import {
  isAdministratorExperience,
  isNavigatorExperience,
  isSupervisorTier,
  isSystemAdmin,
  normalizeRoleKey
} from '../domain/roles'

const AdminDataControlPanel = React.lazy(() => import('../../admin/AdminDataControlPanel'))
// MyWalletPanel composes the tier header with the navigator and supervisor wallet sections by permission.
const MyWalletPanel = React.lazy(() => import('../components/MyWalletPanel'))
const NavigatorEnrollmentAssignmentsPanel = React.lazy(() => import('../components/NavigatorEnrollmentAssignmentsPanel'))
const PartnerReferralWorkflowPanel = React.lazy(() => import('../components/PartnerReferralWorkflowPanel'))
const PartnerStripHistoryOverlay = React.lazy(() => import('../components/PartnerStripHistoryOverlay'))
const PartnerSpecialtyOverlay = React.lazy(() => import('../components/PartnerSpecialtyOverlay'))
const PartnerStationProfilePanel = React.lazy(() => import('../components/PartnerStationProfilePanel'))
const ProfilePanel = React.lazy(() => import('../components/ProfilePanel'))
const SupervisorTeamBurdenPanel = React.lazy(() => import('../components/SupervisorTeamBurdenPanel'))
// TierFeatureScreen switches the leads, respite shifts, secondment schedule, partners, cohorts, sponsorships, and competency cards screens to their panels.
const TierFeatureScreen = React.lazy(() => import('../components/tierFeaturePanels/TierFeatureScreen'))
// Keep recharts out of the workspace chunk so bootstrap can finish while the
// chart graph downloads in parallel with first paint.
const RadialLoadChart = React.lazy(() => import('../components/RadialLoadChart'))
const RadialLoadTableOverlay = React.lazy(() => import('../components/RadialLoadTableOverlay'))
const RegulationTestsOverlay = React.lazy(() => import('../components/RegulationTestsOverlay'))
const ResolvedZCodesOverlay = React.lazy(() => import('../components/ResolvedZCodesOverlay'))
const RoutePlanningOverlay = React.lazy(() => import('../components/RoutePlanningOverlay'))
const StripMapTimeline = React.lazy(() => import('../components/StripMapTimeline'))
const VerticalStripMapTimeline = React.lazy(() => import('../components/VerticalStripMapTimeline'))

const PERSISTED_ACTION_LABELS = new Set([
  'route planning',
  'record navigator assessment'
])

export default function SinglePaneWorkspace() {
  const {
    role,
    viewerRole,
    setRole,
    remoteSession,
    partnerTroubleshootingGrants,
    selectedEnrolleeId,
    setSelectedEnrolleeId,
    activeMenu,
    setActiveMenu,
    isLoading,
    bootstrapError,
    enrollees,
    selectedEnrollee,
    selectedLoad,
    selectedLoadBreakdown,
    selectedLogs,
    selectedRoleConfig,
    timelineConfig,
    enrollmentRequests,
    routeCandidates,
    countyHeatmap,
    adminMetrics,
    zCodeDomainSurveyHistorySummary,
    adminDeletableServiceCapacitySubmissions,
    isLoadingAdminDeletableServiceCapacitySubmissions,
    deletingAdminServiceCapacitySubmissionId,
    adminServiceCapacityDeletionError,
    isLoadingZCodeDomainSurveyHistorySummary,
    isSavingZCodeDomainSurveyNullification,
    zCodeDomainSurveyHistoryError,
    adminPortalRegistry,
    adminPortalRegistryError,
    accessMatrixDataset,
    accessMatrixError,
    navigatorProgramError,
    journeyStationMarkers,
    partnerStripReferredDots,
    partnerStripActiveDots,
    partnerStripSuccessHistory,
    resolvedZCodeStripMarkers,
    currentNavigatorName,
    currentSupervisorName,
    canSwitchActiveExperience,
    navigatorAggregateLoad,
    navigatorLoadContributors,
    navigatorAggregateLoadBreakdown,
    navigatorEnrollmentAssignments,
    viewerCanViewNavigatorAssignmentNames,
    viewerCanAccessAssignmentBoard,
    viewerCanUseAssignmentActions,
    viewerCanAddAssignmentBoardReferral,
    viewerCanAccessAdminRegistryCards,
    hasPermission,
    viewerTier,
    navigatorEnrollmentAssignmentsError,
    isLoadingNavigatorEnrollmentAssignments,
    assigningNavigatorEnrollmentId,
    pendingAssignmentEnrollees,
    pickupQueue,
    navigatorIpsccCompetencyAggregates,
    navigatorIpsccEnrolleeFeedbackPrivacy,
    navigatorIpsSelfAssessments,
    navigatorIpsccEncounterSubmissions,
    navigatorSupervisorIpsAssessments,
    allSupervisorIpsAssessments,
    navigatorSelfAwarenessCorrelationRows,
    navigatorSelfAwarenessSummary,
    navigatorCreateSessions,
    saveNavigatorCreateSession,
    navigatorCreateReflection,
    supervisorManagedCreateReflections,
    navigatorSupervisionSessions,
    navigatorAssignedCompetencySummary,
    supervisorNavigatorDirectory,
    supervisorTeamBurden,
    navigatorIntervalDueItems,
    regulationReviewSettings,
    regulationReviewDueItems,
    regulationReviewError,
    saveRegulationReviewSettings,
    navigatorProgramState,
    enrolleeBurdenSurveyHistoryByEnrollmentId,
    selectedRouteAssignment,
    appendRouteLog,
    deleteRouteLog,
    updateRouteLogTimelinePosition,
    updateRouteLogDate,
    updateTimelineStartDate,
    updateTimelinePhaseDuration,
    updateTimelineConfig,
    accountSettings,
    partnerStationProfile,
    partnerServiceCapacitySurveyHistory,
    intakeFormsByEnrolleeId,
    selectedIntake,
    hasSavedIntake,
    isSavingAdminPortalRegistry,
    isSavingAccessMatrix,
    viewerCanWrite,
    isSavingEnrolleeBurdenSurvey,
    supervisorNavigatorCompetency,
    regulationTestHistory,
    regulationTestStripMarkers,
    isRegulationCleared,
    shouldHideReadinessProgress,
    isSavingRegulationTest,
    regulationTestError,
    isUploadingProfileImage,
    profileImageUploadError,
    isUploadingAccountProfileImage,
    accountProfileImageUploadError,
    enrolleeBurdenSurveyError,
    saveAccountSettings,
    saveAdminPortalRegistry,
    saveAccessMatrixPersonRoles,
    saveAccessMatrixPersonTier,
    markAccessMatrixPersonTierAlum,
    saveAccessMatrixPersonLucidEmployee,
    saveAccessMatrixPersonDesignation,
    saveAccessMatrixEnrollmentNavigators,
    saveAccessMatrixSupervisorAssignments,
    saveAccessMatrixPartnerPrimaryContacts,
    toggleSupervisorManagedNavigator,
    assignNavigatorEnrollmentToSelf,
    startTroubleshootingSession,
    stopTroubleshootingSession,
    savePartnerTroubleshootingGrant,
    claimPickupQueueRecord,
    saveNavigatorIpsSelfAssessment,
    saveSupervisorIpsAssessment,
    saveNavigatorIpsccEncounterSubmission,
    saveSupervisorCreateReflectionOverride,
    restoreSupervisorCreateReflectionGenerated,
    saveSupervisionSession,
    saveIntervalAssessmentRule,
    submitPartnerReferral,
    replaceAccountProfileImage,
    replaceSelectedEnrolleeProfileImage,
    saveEnrolleeIntake,
    setEnrolleeZCodeResolution,
    overrideEnrolleeZCodes,
    saveRouteAssignment,
    saveEnrolleeBurdenSurvey,
    setZCodeDomainSurveyAnswerNullification,
    deleteAdminServiceCapacitySubmission,
    saveNavigatorCompetencyAssessment,
    saveNavigatorRegulationTest,
    deleteNavigatorRegulationTestDraft,
    deleteEnrolleeBurdenSurveyDraft,
    partnerStationSpecialties,
    reloadEnrolleeBurdenSurveyHistoryForEnrollment,
    applyScribeMenuVisibility,
    refreshAssignmentParityViews
  } = useSinglePaneData()
  // Dropdown-only enrollee list: merge in optimistic self-assignment placeholders so a freshly
  // claimed enrollee shows in the navigator dropdown immediately. Kept separate from the
  // authoritative `enrollees` (used for counts/charts) so optimistic UI never skews real metrics.
  const navigatorDropdownEnrollees = React.useMemo(() => {
    if (!pendingAssignmentEnrollees.length) return enrollees
    const existingIds = new Set(enrollees.map((enrollee) => enrollee.id))
    return [...enrollees, ...pendingAssignmentEnrollees.filter((pending) => !existingIds.has(pending.id))]
  }, [enrollees, pendingAssignmentEnrollees])
  const syncingEnrolleeIds = React.useMemo(
    () => pendingAssignmentEnrollees.map((pending) => pending.id),
    [pendingAssignmentEnrollees]
  )
  const { session, signOut, refreshIdentities, linkOAuthProvider } = useSupabaseAuth()
  const canManageSystemSettings = Boolean(session && !remoteSession?.isActive && (
    isSystemAdmin(normalizeRoleKey(session.user.app_metadata?.atlas_role)) ||
    (viewerTier?.tierStatus === 'active' && isSystemAdmin(viewerTier.tierKey))
  ))
  const showLiveAuthSecurity = hasSupabaseConfig && isSinglePaneSupabaseBootstrapEnabled && Boolean(session)
  const [linkedAuthProviders, setLinkedAuthProviders] = React.useState<string[] | null>(null)
  const [linkBusyProvider, setLinkBusyProvider] = React.useState<'google' | 'apple' | null>(null)
  const {
    isAccountSettingsOpen,
    setIsAccountSettingsOpen,
    isRoutePlanningOpen,
    setIsRoutePlanningOpen,
    isRegulationTestsOpen,
    setIsRegulationTestsOpen,
    assessmentInitialTestType,
    setAssessmentInitialTestType,
    isLoadTableOpen,
    setIsLoadTableOpen,
    isReferralPortalOpen,
    setIsReferralPortalOpen,
    isNavigatorAssignmentReferralOpen,
    setIsNavigatorAssignmentReferralOpen,
    isPartnerHistoryOpen,
    setIsPartnerHistoryOpen,
    enrolleeSurveyTargetId,
    setEnrolleeSurveyTargetId,
    requestedAdminDomainSurveyZCode,
    setRequestedAdminDomainSurveyZCode,
    selectedRouteCandidateId,
    setSelectedRouteCandidateId,
    resolutionOverlayState,
    setResolutionOverlayState,
    selectedPartnerSpecialtyGroup,
    setSelectedPartnerSpecialtyGroup
  } = useWorkspaceOverlayRouter<(typeof partnerStationSpecialties)[number]>()
  const [navigatorEnrolleeView, setNavigatorEnrolleeView] = React.useState<'my' | 'add'>('my')
  const [focusLeadId, setFocusLeadId] = React.useState<string | null>(null)
  const [lastContentMenu, setLastContentMenu] = React.useState('enrollees')
  const [contentOpacity, setContentOpacity] = React.useState(1)
  const transitionCycleRef = React.useRef(0)
  const transitionBootstrappedRef = React.useRef(false)
  const hashSyncBootstrappedRef = React.useRef(false)
  const previousUiRoleRef = React.useRef<AtlasRole | null>(null)
  const firstUsableMarkedRoleRef = React.useRef<AtlasRole | null>(null)
  const actionMenus = (selectedRoleConfig.actionMenus || []).filter((label) => PERSISTED_ACTION_LABELS.has(label.trim().toLowerCase()))
  const uiRole = viewerRole
  // One shell per role: t3a renders the navigator strip, t4 the supervisor wallet,
  // t4plus the administrator superset (every t4 menu, plus admin controls). t1, t2, t2b, and t3 render none of the three.
  const isNavigatorUi = isNavigatorExperience(uiRole)
  const isAdministratorUi = isAdministratorExperience(uiRole)
  const activeEnrolleeSurveyTarget = React.useMemo(
    () => enrollees.find((item) => item.id === enrolleeSurveyTargetId) || null,
    [enrollees, enrolleeSurveyTargetId]
  )
  // Preserved burden-survey plumbing: the in-depth survey UI is currently
  // un-wired (replaced by the streamlined Z-code override), but its history
  // selector stays intact for future reincorporation.
  const activeEnrolleeSurveyHistory = React.useMemo(
    () =>
      activeEnrolleeSurveyTarget?.enrollmentId
        ? enrolleeBurdenSurveyHistoryByEnrollmentId[activeEnrolleeSurveyTarget.enrollmentId] || []
        : [],
    [activeEnrolleeSurveyTarget, enrolleeBurdenSurveyHistoryByEnrollmentId]
  )
  const standaloneSurveyUrl = React.useMemo(() => {
    if (typeof window === 'undefined') return '/z-code-surveys'
    return new URL('z-code-surveys', window.location.href.split('#')[0]).toString()
  }, [])
  // Scribe is a standalone subapp, not an in-shell pane: prefer the dedicated
  // subdomain when configured, otherwise fall back to the /scribe path route.
  const scribeUrl = React.useMemo(() => {
    const configuredHost = String(import.meta.env.VITE_ATLAS_SCRIBE_HOSTNAME || '').trim()
    if (configuredHost && typeof window !== 'undefined') {
      return `${window.location.protocol}//${configuredHost}/`
    }
    if (typeof window === 'undefined') return '/scribe'
    return new URL('/scribe', window.location.origin).toString()
  }, [])
  // Fleet is a standalone subapp. Prefer fleet.<domain> when configured, and
  // otherwise stay on this origin at /fleet.
  const fleetUrl = React.useMemo(() => {
    const configuredHost = String(import.meta.env.VITE_ATLAS_FLEET_HOSTNAME || '').trim()
    if (configuredHost && typeof window !== 'undefined') {
      return `${window.location.protocol}//${configuredHost}/`
    }
    if (typeof window === 'undefined') return '/fleet'
    return new URL('/fleet', window.location.origin).toString()
  }, [])

  React.useEffect(() => {
    if (activeMenu !== 'route planning' && activeMenu !== 'referral portal' && activeMenu !== 'refer') {
      setLastContentMenu(activeMenu)
    }
  }, [activeMenu])

  React.useEffect(() => {
    if (uiRole !== 'partner') {
      setIsPartnerHistoryOpen(false)
    }
  }, [uiRole])

  React.useEffect(() => {
    const previousRole = previousUiRoleRef.current
    previousUiRoleRef.current = uiRole
    if (!previousRole || previousRole === uiRole) return

    setIsReferralPortalOpen(false)
    setIsNavigatorAssignmentReferralOpen(false)

    const isReferralPortalSelection = activeMenu === 'referral portal' || activeMenu === 'refer'
    if (!isReferralPortalSelection || uiRole === 'partner') return

    const fallbackMenu =
      (lastContentMenu && lastContentMenu !== 'route planning' && lastContentMenu !== 'referral portal' && lastContentMenu !== 'refer'
        ? lastContentMenu
        : selectedRoleConfig.topMenus.find((menu) => menu !== 'referral portal' && menu !== 'refer')) ||
      selectedRoleConfig.topMenus[0] ||
      'enrollees'
    if (fallbackMenu !== activeMenu) {
      setActiveMenu(fallbackMenu)
    }
  }, [activeMenu, lastContentMenu, selectedRoleConfig.topMenus, setActiveMenu, uiRole])

  React.useEffect(() => {
    if (!isAccountSettingsOpen || !showLiveAuthSecurity) return
    let cancelled = false
    setLinkedAuthProviders(null)
    void refreshIdentities().then((identities) => {
      if (!cancelled) {
        setLinkedAuthProviders(identities.map((identity) => identity.provider))
      }
    })
    return () => {
      cancelled = true
    }
  }, [isAccountSettingsOpen, showLiveAuthSecurity, session?.user?.id, refreshIdentities])

  React.useEffect(() => {
    if (typeof window === 'undefined') return
    if (!selectedRoleConfig.topMenus.length) return
    const locatedMenu = workspaceMenuFromLocation(window.location.pathname, window.location.hash, selectedRoleConfig.topMenus)
    const fallbackMenu = locatedMenu || selectedRoleConfig.topMenus[0]
    if (!fallbackMenu) return
    if (fallbackMenu !== activeMenu) {
      setActiveMenu(fallbackMenu)
      return
    }
    navigateWorkspace(fallbackMenu, 'replace')
    hashSyncBootstrappedRef.current = true
  }, [selectedRoleConfig.topMenus, setActiveMenu])

  // Opens the streamlined Z-code override overlay (the slot previously used to
  // launch the in-depth enrollee burden survey, which is preserved for future
  // reincorporation). The override panel reads the enrollee's live active
  // z-code details, so no history prefetch is needed here.
  const openEnrolleeZCodeOverride = React.useCallback(
    (enrolleeId: string) => {
      const target = enrollees.find((item) => item.id === enrolleeId) || null
      if (!target) return
      setSelectedEnrolleeId(enrolleeId)
      setEnrolleeSurveyTargetId(enrolleeId)
    },
    [enrollees, setSelectedEnrolleeId]
  )

  const handleOpenTrueRecord = React.useCallback(
    (target: DomainLoadDrilldownTarget) => {
      if (target.kind === 'enrolleeZCode' && target.enrolleeId) {
        openEnrolleeZCodeOverride(target.enrolleeId)
        return
      }
      if (target.kind === 'zCodeSurveyHistory' && target.normalizedZCode && isAdministratorUi) {
        setRequestedAdminDomainSurveyZCode(target.normalizedZCode.trim().toUpperCase())
        if (activeMenu !== 'system operations') {
          setActiveMenu('system operations')
        }
      }
    },
    [activeMenu, openEnrolleeZCodeOverride, setActiveMenu, viewerRole]
  )

  React.useEffect(() => {
    if (typeof window === 'undefined') return
    if (!selectedRoleConfig.topMenus.length) return
    if (!selectedRoleConfig.topMenus.includes(activeMenu)) return
    navigateWorkspace(activeMenu, hashSyncBootstrappedRef.current ? 'push' : 'replace')
    hashSyncBootstrappedRef.current = true
  }, [activeMenu])

  React.useEffect(() => {
    if (typeof window === 'undefined') return
    if (!selectedRoleConfig.topMenus.length) return

    function syncMenuFromLocation() {
      const locatedMenu = workspaceMenuFromLocation(window.location.pathname, window.location.hash, selectedRoleConfig.topMenus)
      if (locatedMenu && locatedMenu !== activeMenu) {
        setActiveMenu(locatedMenu)
      }
    }

    window.addEventListener('hashchange', syncMenuFromLocation)
    window.addEventListener('popstate', syncMenuFromLocation)
    return () => {
      window.removeEventListener('hashchange', syncMenuFromLocation)
      window.removeEventListener('popstate', syncMenuFromLocation)
    }
  }, [activeMenu, selectedRoleConfig.topMenus, setActiveMenu])

  React.useEffect(() => {
    if (!selectedEnrolleeId) return
    if (!transitionBootstrappedRef.current) {
      transitionBootstrappedRef.current = true
      return
    }
    const cycle = transitionCycleRef.current + 1
    transitionCycleRef.current = cycle
    setContentOpacity(0)
    const targetAvatarUrl = enrollees.find((enrollee) => enrollee.id === selectedEnrolleeId)?.avatarUrl || null
    void (async () => {
      await sleep(160)
      if (cycle !== transitionCycleRef.current) return
      await preloadImageIfNeeded(targetAvatarUrl)
      if (cycle !== transitionCycleRef.current) return
      setContentOpacity(1)
    })()
  }, [enrollees, selectedEnrolleeId])

  React.useEffect(() => {
    if (!remoteSession?.isActive && uiRole === 'partner' && activeMenu === 'service capacity') {
      window.location.assign(standaloneSurveyUrl)
    }
  }, [activeMenu, remoteSession?.isActive, standaloneSurveyUrl, uiRole])

  React.useEffect(() => {
    if (activeMenu !== 'enrollees' || !isNavigatorUi) {
      setNavigatorEnrolleeView('my')
    }
  }, [activeMenu, uiRole])

  React.useEffect(() => {
    if (!isRoutePlanningOpen) {
      setSelectedRouteCandidateId(selectedRouteAssignment?.stationId || null)
      return
    }
    if (!routeCandidates.length) {
      setSelectedRouteCandidateId(null)
      return
    }
    setSelectedRouteCandidateId((current) =>
      current && routeCandidates.some((candidate) => candidate.stationId === current)
        ? current
        : selectedRouteAssignment?.stationId && routeCandidates.some((candidate) => candidate.stationId === selectedRouteAssignment.stationId)
          ? selectedRouteAssignment.stationId
          : routeCandidates[0].stationId
    )
  }, [isRoutePlanningOpen, routeCandidates, selectedRouteAssignment])

  React.useEffect(() => {
    if (!isNavigatorUi || isRegulationCleared || !isRoutePlanningOpen) return
    setIsRoutePlanningOpen(false)
    setSelectedRouteCandidateId(null)
  }, [isRegulationCleared, isRoutePlanningOpen, uiRole])

  const activeAction = actionMenus[0] || ''
  const isPartnerRole = uiRole === 'partner'
  const isNavigatorMyStation = isNavigatorUi && activeMenu.trim().toLowerCase() === 'my station'
  // Navigator "my station" reuses partner station surfaces to keep one canonical station experience.
  const isPartnerStationView = isPartnerRole || isNavigatorMyStation
  const isAdminSection = isAdministratorUi && ['system operations', 'governance'].includes(activeMenu)
  const isServiceCapacitySection = uiRole === 'partner' && activeMenu === 'service capacity'
  const isReferralPortalMenu = activeMenu === 'referral portal' || activeMenu === 'refer'
  // Every tier holds `referral.submit`; partner keeps its own referral screen.
  const canUseReferralPortal = uiRole === 'partner' || hasPermission('referral.submit')
  // t3a holds pickup.claim, route_plan.write, and z_burden.resolve; t4plus passes through the admin bypass in hasPermission.
  const canClaimPickup = viewerCanUseAssignmentActions && hasPermission('pickup.claim')
  const canWriteRoutePlan = hasPermission('route_plan.write')
  const canResolveZBurden = hasPermission('z_burden.resolve')
  const isNavigatorMyWallet = isNavigatorUi && activeMenu === 'my wallet'
  const isNavigatorEnrolleeMenu = isNavigatorUi && activeMenu === 'enrollees'
  const canOpenNavigatorAssignmentReferral = isNavigatorUi && viewerCanAddAssignmentBoardReferral
  // Hide the referral CTA on the standard enrollee page so that profile and care
  // workflow actions remain the only primary controls in that context.
  const isStandardEnrolleePage = activeMenu === 'enrollees'
  const assignmentBoardRows = viewerCanAccessAssignmentBoard ? navigatorEnrollmentAssignments : []
  const assignmentBoardError = viewerCanAccessAssignmentBoard
    ? navigatorEnrollmentAssignmentsError
    : 'Assignment board is hidden by administrator policy.'
  // Every tier opens the same My Wallet; partner has no wallet menu.
  const isMyWallet = !isPartnerRole && activeMenu === 'my wallet'
  const isSupervisorTeamBurden = isSupervisorTier(uiRole) && activeMenu === 'team burden'
  // Leads, respite shifts, secondment schedule, partners, cohorts, sponsorships, and
  // competency cards: each panel loads its own table and gates on hasPermission.
  const tierFeatureScreenId = !isPartnerRole && isTierFeatureScreenId(activeMenu) ? activeMenu : null
  // My Wallet, admin screens, and the tier feature screens render without a selected
  // enrollee. An empty roster is a finished load: waiting for an enrollee that
  // does not exist keeps the shell on the loading panel.
  const hasEnrolleeContext = Boolean(selectedEnrollee && timelineConfig)
  const isReady = isPartnerStationView
    || isMyWallet
    || isNavigatorEnrolleeMenu
    || isSupervisorTeamBurden
    || Boolean(tierFeatureScreenId)
    || isAdminSection
    || hasEnrolleeContext
    || (!isLoading && enrollees.length === 0)

  React.useEffect(() => {
    if (isLoading || !isReady) return
    if (firstUsableMarkedRoleRef.current === uiRole) return
    firstUsableMarkedRoleRef.current = uiRole
    workspaceLoadMetrics.markFirstUsable(uiRole)
  }, [isLoading, isReady, uiRole])
  const selectedRouteCandidate = routeCandidates.find((candidate) => candidate.stationId === selectedRouteCandidateId) || null
  const visibleLogs = React.useMemo(
    () => (isNavigatorUi && shouldHideReadinessProgress ? selectedLogs.filter((log) => log.phase === 'regulation') : selectedLogs),
    [isNavigatorUi, selectedLogs, shouldHideReadinessProgress]
  )
  const visibleJourneyStationMarkers = React.useMemo(
    () =>
      isNavigatorUi && shouldHideReadinessProgress
        ? journeyStationMarkers.filter((marker) => marker.phase === 'regulation')
        : journeyStationMarkers,
    [isNavigatorUi, journeyStationMarkers, shouldHideReadinessProgress]
  )
  const historyOnlyLogs = React.useMemo(() => visibleLogs.filter((log) => log.status === 'completed'), [visibleLogs])
  const readinessParentCodes = React.useMemo(
    () => deriveEnrolleeParentCodes(selectedEnrollee),
    [selectedEnrollee]
  )
  const completedParentCodes = selectedEnrollee?.completedParentCodes || []
  const resolutionPartnerOptions = React.useMemo(() => {
    const seen = new Set<string>()
    return routeCandidates
      .filter((candidate) => {
        const normalizedPartnerId = candidate.partnerId?.trim()
        if (!normalizedPartnerId || seen.has(normalizedPartnerId)) return false
        seen.add(normalizedPartnerId)
        return true
      })
      .map((candidate) => ({
        partnerId: candidate.partnerId,
        label: candidate.stationName
      }))
  }, [routeCandidates])
  const showRoutePlanningQuickAction = isNavigatorUi ? isRegulationCleared : false
  const nextSuggestedPhase = React.useMemo(
    () => getNextSuggestedPhase(selectedLogs, isRegulationCleared),
    [isRegulationCleared, selectedLogs]
  )
  const hasEnteredRenewalStage = React.useMemo(
    () => {
      const resolvedByZCodes = Boolean(
        selectedEnrollee?.activeZCodeDetails.length &&
        selectedEnrollee.activeZCodeDetails.every((detail) => detail.isResolved)
      )
      return selectedLogs.some((log) => log.phase === 'renewal') || nextSuggestedPhase === 'renewal' || resolvedByZCodes
    },
    [nextSuggestedPhase, selectedEnrollee?.activeZCodeDetails, selectedLogs]
  )
  // Selected enrollee's open weekly Stress Vulnerability Scale (SVS) / Mental Health
  // Self-Care Agency (MH-SCA) review, if any — used to block skip paths.
  const selectedEnrolleeOpenRegulationReview = React.useMemo(
    () =>
      regulationReviewDueItems.find(
        (item) => item.enrolleeId === selectedEnrolleeId && item.status === 'open'
      ) || null,
    [regulationReviewDueItems, selectedEnrolleeId]
  )
  const highlightedStationName = isRoutePlanningOpen
    ? selectedRouteCandidate?.stationName || selectedRouteAssignment?.stationName || null
    : selectedRouteAssignment?.stationName || null
  const displayLoad = isNavigatorMyWallet ? navigatorAggregateLoad : selectedLoad
  const displayLoadBreakdown = isNavigatorMyWallet ? navigatorAggregateLoadBreakdown : selectedLoadBreakdown
  // Partner traversal controls are always rendered for partner-station overlays; navigation
  // enables when more than one organization is present in the available survey history scope.
  const partnerOverlayOrganizations = React.useMemo(
    () =>
      Array.from(
        new Set(
          partnerServiceCapacitySurveyHistory
            .map((submission) => submission.header.organizationName.trim())
            .filter(Boolean)
        )
      ),
    [partnerServiceCapacitySurveyHistory]
  )
  const canTraversePartnerOverlay = partnerOverlayOrganizations.length > 1
  const partnerContactName = React.useMemo(() => {
    const firstName = partnerStationProfile?.primaryContactFirstName?.trim() || ''
    const lastName = partnerStationProfile?.primaryContactLastName?.trim() || ''
    const combined = `${firstName} ${lastName}`.trim()
    return combined || accountSettings.fullName || 'not configured'
  }, [accountSettings.fullName, partnerStationProfile?.primaryContactFirstName, partnerStationProfile?.primaryContactLastName])
  const partnerUnresolvedCodes = React.useMemo(
    () =>
      (selectedEnrollee?.activeZCodeDetails || [])
        .filter((detail) => !detail.isResolved)
        .map((detail) => detail.zCode)
        .slice(0, 8),
    [selectedEnrollee?.activeZCodeDetails]
  )

  function handleMenuSelect(menu: string) {
    if (!remoteSession?.isActive && uiRole === 'partner' && menu === 'service capacity') {
      window.location.assign(standaloneSurveyUrl)
      return
    }
    if (menu === 'scribe') {
      // Navigate away to the standalone scribe subapp (same pattern as the
      // partner service-capacity survey) instead of rendering a shell pane.
      window.location.assign(scribeUrl)
      return
    }
    if (menu === 'fleet') {
      window.location.assign(fleetUrl)
      return
    }
    if (isWarmLineMenu(menu)) {
      // Pray Phone agent console lives on its own origin; hand off the Atlas session.
      void openPrayPhoneAgentFromWorkspace()
      return
    }
    if (menu === 'referral portal' || menu === 'refer') {
      if (uiRole === 'partner') {
        setActiveMenu(menu)
        setIsReferralPortalOpen(false)
        return
      }
      setIsReferralPortalOpen(true)
      return
    }
    if (menu === 'route planning') {
      if (isNavigatorUi && !isRegulationCleared) {
        setAssessmentInitialTestType('mh_sca')
        setIsRegulationTestsOpen(true)
        return
      }
      // Weekly SVS / MH-SCA cadence remains enforced after regulation clearance —
      // completing readiness does not waive the ongoing review requirement.
      enforceWeeklyRegulationReviewOrContinue(() => {
        setActiveMenu(menu)
        setIsRoutePlanningOpen(true)
      })
      return
    }
    setActiveMenu(menu)
  }

  function handlePrimaryAction(label: string) {
    if (!PERSISTED_ACTION_LABELS.has(label.trim().toLowerCase())) {
      return
    }
    if (label.trim().toLowerCase() === 'route planning') {
      if (isNavigatorUi && !isRegulationCleared) {
        setAssessmentInitialTestType('mh_sca')
        setIsRegulationTestsOpen(true)
        return
      }
      enforceWeeklyRegulationReviewOrContinue(() => {
        setActiveMenu('route planning')
        setIsRoutePlanningOpen(true)
      })
      return
    }
    if (isSupervisorTier(uiRole) && label.trim().toLowerCase() === 'record navigator assessment') {
      if (!selectedEnrollee || !selectedLoadBreakdown) return
      const answers = selectedLoadBreakdown.rows.slice(0, 12).map((row) => ({
        parentCode: row.zCodeGroup.toUpperCase(),
        theme: row.mappedDomain,
        score: toCompetencyScore(row.rawCount, row.specializeCount || 0)
      }))
      saveNavigatorCompetencyAssessment({
        navigatorName: selectedEnrollee.assignedNavigator,
        supervisorName: accountSettings.fullName,
        formVersion: 'v1',
        answers
      })
      return
    }
    appendRouteLog(label)
  }

  function closeRoutePlanning() {
    setIsRoutePlanningOpen(false)
    setSelectedRouteCandidateId(null)
    setResolutionOverlayState(null)
    const fallbackMenu =
      lastContentMenu && lastContentMenu !== 'route planning' ? lastContentMenu : selectedRoleConfig.topMenus?.[0] || 'enrollees'
    setActiveMenu(fallbackMenu)
  }

  function handleAssignCandidate(candidate: RouteCandidateRecord) {
    // Without route_plan.write the candidate is highlighted but no assignment is saved.
    if (!canWriteRoutePlan) {
      setSelectedRouteCandidateId(candidate.stationId)
      return
    }
    saveRouteAssignment(candidate, getNextSuggestedPhase(selectedLogs, isRegulationCleared))
    setSelectedRouteCandidateId(candidate.stationId)
  }

  function handleDoneCandidate(candidate: RouteCandidateRecord) {
    // Scope the resolve overlay to the route match so follow-up notes stay
    // contextual to the service line that was just assigned/completed.
    const filterChildCodes = Array.from(
      new Set(
        candidate.matchedParentSummaries
          .flatMap((summary) => summary.matchedChildZCodes || [])
          .map((code) => code.trim().toUpperCase())
          .filter(Boolean)
      )
    )
    setResolutionOverlayState({
      source: 'route-board',
      candidate,
      filterChildCodes: filterChildCodes.length ? filterChildCodes : undefined
    })
  }

  function openAssessmentOverlay(testType: 'mh_sca' | 'svs' | 'ipf' | 'b_ipf') {
    setAssessmentInitialTestType(testType)
    setIsRegulationTestsOpen(true)
  }

  function openForcedRegulationReview(enrolleeId: string, missingInstruments?: Array<'mh_sca' | 'svs'>) {
    // Jump into the first missing instrument so navigators cannot dismiss the weekly
    // SVS / MH-SCA cadence without completing both sides of the cycle.
    const nextTestType = missingInstruments?.includes('mh_sca')
      ? 'mh_sca'
      : missingInstruments?.includes('svs')
        ? 'svs'
        : 'mh_sca'
    if (enrolleeId && enrolleeId !== selectedEnrolleeId) {
      setSelectedEnrolleeId(enrolleeId)
    }
    setActiveMenu('')
    openAssessmentOverlay(nextTestType)
  }

  function enforceWeeklyRegulationReviewOrContinue(onContinue: () => void) {
    if (!isNavigatorUi || !selectedEnrolleeOpenRegulationReview) {
      onContinue()
      return
    }
    openForcedRegulationReview(
      selectedEnrolleeOpenRegulationReview.enrolleeId,
      selectedEnrolleeOpenRegulationReview.missingInstruments
    )
  }

  function closeResolvedZCodesOverlay() {
    setResolutionOverlayState(null)
  }

  function openCanonicalZCodeOverlay(selection: { parentCode: string; childCodes: string[] }) {
    setResolutionOverlayState({
      source: 'page-zcode',
      candidate: null,
      filterParentCode: selection.parentCode,
      filterChildCodes: selection.childCodes
    })
  }

  return (
    <WorkspaceFrame
      navigation={
        <TopNav
        role={uiRole}
        hasPermission={hasPermission}
        roleConfig={selectedRoleConfig}
        activeMenu={activeMenu}
        onMenuSelect={handleMenuSelect}
        enrollees={navigatorDropdownEnrollees}
        syncingEnrolleeIds={syncingEnrolleeIds}
        selectedEnrolleeId={selectedEnrolleeId}
        onSelectEnrollee={setSelectedEnrolleeId}
        navigatorEnrolleeView={navigatorEnrolleeView}
        onNavigatorEnrolleeViewChange={setNavigatorEnrolleeView}
        onOpenAccountSettings={() => setIsAccountSettingsOpen((current) => !current)}
      />
      }
    >
        <React.Suspense fallback={<LazyPanelFallback />}>
        {(isLoading || !isReady) && !bootstrapError ? <WorkspaceLoadingSpinner /> : null}
        {bootstrapError ? (
          // Fail-loud banner: a bootstrap failure (most importantly a grant/RLS
          // denial) is surfaced here instead of being hidden behind an empty
          // roster, so identity<->data contract breaks are obvious to the operator.
          <div
            className="mx-auto mb-3 w-full rounded-[16px] border px-4 py-3"
            style={{ borderColor: '#ff7d7d', backgroundColor: 'rgba(255, 75, 75, 0.12)' }}
            role="alert"
            aria-live="assertive"
          >
            <small className="atlas-overline block text-[#ffd4d4]">workspace data unavailable</small>
            <div className="mt-1 text-[14px] font-medium leading-relaxed text-[#ffe8e8]">{bootstrapError}</div>
          </div>
        ) : null}
        {isReferralPortalOpen && canUseReferralPortal && !isPartnerRole ? (
          <div className="fixed inset-0 z-[92] flex items-center justify-center bg-black/65 px-4 py-6 backdrop-blur-[2px]">
            <div className="relative max-h-[92vh] w-full max-w-[1040px] overflow-y-auto">
              <div className="mb-3 flex justify-end">
                <AtlasCloseButton
                  onClick={() => setIsReferralPortalOpen(false)}
                  style={{ ['--button-border-color' as const]: '#ffffff30', color: '#ffffff' } as React.CSSProperties}
                />
              </div>
              <PartnerReferralWorkflowPanel
                defaultReferrerName={accountSettings.fullName}
                defaultPartnerOrganizationName={
                  partnerStationProfile?.organizationName?.trim() || accountSettings.organization.trim()
                }
                recentReferrals={pickupQueue}
                onSubmit={submitPartnerReferral}
                accentColor="var(--atlas-signal-lucid-green)"
              />
            </div>
          </div>
        ) : null}
        {isNavigatorAssignmentReferralOpen && canOpenNavigatorAssignmentReferral ? (
          <div className="fixed inset-0 z-[92] flex items-center justify-center bg-black/65 px-4 py-6 backdrop-blur-[2px]">
            <div className="relative max-h-[92vh] w-full max-w-[1040px] overflow-y-auto">
              <div className="mb-3 flex justify-end">
                <AtlasCloseButton
                  onClick={() => setIsNavigatorAssignmentReferralOpen(false)}
                  style={{ ['--button-border-color' as const]: '#ffffff30', color: '#ffffff' } as React.CSSProperties}
                />
              </div>
              {/* Assignment-board quick add intentionally reuses the same referral intake contract so
                  navigator-created rows land in the pickup queue through one canonical write path. */}
              <PartnerReferralWorkflowPanel
                defaultReferrerName={currentNavigatorName || accountSettings.fullName}
                defaultPartnerOrganizationName={accountSettings.organization.trim()}
                recentReferrals={pickupQueue}
                onSubmit={submitPartnerReferral}
                accentColor={SP_COLORS.yellow}
              />
            </div>
          </div>
        ) : null}
        <section
          className="relative mx-auto min-h-[calc(100vh-112px)] w-full rounded-[38px] border bg-black px-[20px] pb-[12px] pt-[14px]"
          style={{ borderColor: SP_COLORS.white, borderWidth: '2.5px' }}
        >
          {remoteSession?.isActive ? (
            <div
              className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-[22px] border px-4 py-3"
              style={{ borderColor: '#ffffff40', backgroundColor: '#0f0f0f' }}
            >
              <div>
                <small className="block text-[11px] uppercase tracking-[0.14em] text-[#cfcfcf]">troubleshooting session</small>
                <div className="text-[15px] font-medium text-white">
                  Viewing {remoteSession.targetDisplayName} as `{remoteSession.targetRole}`
                </div>
                <small className="text-[12px] text-[#b7b7b7]">
                  {remoteSession.targetRole === 'partner'
                    ? `${viewerCanWrite ? 'write enabled' : 'read only'}${remoteSession.partnerGrant?.allowedMenus.length ? `, ${remoteSession.partnerGrant.allowedMenus.length} granted menu(s)` : ''}`
                    : 'full act-as enabled'}
                </small>
              </div>
              <AtlasTextButton
                onClick={stopTroubleshootingSession}
                className="px-[19px] py-[10px] text-[14px] font-medium text-white"
                style={{ ['--button-border-color' as const]: SP_COLORS.yellow, color: SP_COLORS.yellow } as React.CSSProperties}
              >
                exit troubleshooting
              </AtlasTextButton>
            </div>
          ) : null}
          <AccountSettingsPanel
            isOpen={isAccountSettingsOpen}
            role={role}
            accountTier={viewerTier}
            canSwitchActiveExperience={canSwitchActiveExperience}
            settings={accountSettings}
            onClose={() => setIsAccountSettingsOpen(false)}
            onRoleChange={setRole}
            onSave={saveAccountSettings}
            partnerTroubleshootingGrant={
              role === 'partner' && partnerStationProfile?.partnerId
                ? partnerTroubleshootingGrants[partnerStationProfile.partnerId] || {
                    partnerId: partnerStationProfile.partnerId,
                    organizationName: partnerStationProfile.organizationName,
                    allowedMenus: [],
                    allowWrite: false,
                    updatedAtIso: new Date().toISOString()
                  }
                : null
            }
            onSavePartnerTroubleshootingGrant={
              role === 'partner' &&
              partnerStationProfile?.partnerId &&
              accountSettings.enabledRoles.some(isSystemAdmin) &&
              !remoteSession?.isActive
                ? savePartnerTroubleshootingGrant
                : undefined
            }
            security={
              showLiveAuthSecurity
                ? {
                    sessionEmail: session?.user.email ?? null,
                    linkedProviders: linkedAuthProviders,
                    linkBusyProvider,
                    onLinkProvider: async (provider) => {
                      setLinkBusyProvider(provider)
                      const { error } = await linkOAuthProvider(provider)
                      setLinkBusyProvider(null)
                      if (error && typeof window !== 'undefined') {
                        window.alert(error.message)
                      }
                    },
                    onSignOut: () => {
                      void (async () => {
                        await signOut()
                        if (typeof window !== 'undefined') {
                          window.location.assign('/')
                        }
                      })()
                    }
                  }
                : null
            }
          />
          {!isPartnerRole ? (
            <RoutePlanningOverlay
              isOpen={isRoutePlanningOpen}
              enrollee={selectedEnrollee}
              routeCandidates={routeCandidates}
              headerParentCodes={readinessParentCodes}
              completedParentCodes={completedParentCodes}
              selectedCandidateId={selectedRouteCandidateId}
              onSelectCandidate={setSelectedRouteCandidateId}
              assignedCandidateId={selectedRouteAssignment?.stationId || null}
              onAssignCandidate={handleAssignCandidate}
              onDoneCandidate={handleDoneCandidate}
              onSelectZCode={openCanonicalZCodeOverlay}
              enrollmentStartLabel={hasSavedIntake && selectedIntake ? formatDateLabel(selectedIntake.enrollmentStartIso) : 'not recorded'}
              hasRecordedIntake={hasSavedIntake}
              suggestedPhase={nextSuggestedPhase}
              onClose={closeRoutePlanning}
            />
          ) : null}
          <ResolvedZCodesOverlay
            key={
              resolutionOverlayState
                ? `${resolutionOverlayState.source}:${resolutionOverlayState.candidate?.stationId || 'none'}:${resolutionOverlayState.filterParentCode || 'all'}`
                : 'closed'
            }
            isOpen={Boolean(resolutionOverlayState)}
            enrollee={selectedEnrollee}
            candidate={resolutionOverlayState?.candidate || null}
            partnerOptions={resolutionPartnerOptions}
            launchSource={resolutionOverlayState?.source || 'page-zcode'}
            filterParentCode={resolutionOverlayState?.filterParentCode || null}
            filterChildCodes={resolutionOverlayState?.filterChildCodes || []}
            // Without z_burden.resolve the toggle rejects instead of writing the resolution.
            onToggleResolution={
              canResolveZBurden
                ? setEnrolleeZCodeResolution
                : () => Promise.reject(new Error('Resolving Z-code burden needs the z_burden.resolve permission.'))
            }
            onClose={closeResolvedZCodesOverlay}
          />
          <RadialLoadTableOverlay
            isOpen={isLoadTableOpen}
            load={displayLoad}
            breakdown={displayLoadBreakdown}
            navigatorContributors={isNavigatorMyWallet ? navigatorLoadContributors : []}
            partnerSurveyHistory={isPartnerStationView ? partnerServiceCapacitySurveyHistory : []}
            onOpenTrueRecord={handleOpenTrueRecord}
            onSelectPreviousPartner={isPartnerStationView ? () => undefined : undefined}
            onSelectNextPartner={isPartnerStationView ? () => undefined : undefined}
            canSelectPreviousPartner={canTraversePartnerOverlay}
            canSelectNextPartner={canTraversePartnerOverlay}
            onClose={() => setIsLoadTableOpen(false)}
          />
          <PartnerSpecialtyOverlay
            specialtyGroup={selectedPartnerSpecialtyGroup}
            specialtyGroups={partnerStationSpecialties}
            onSelectSpecialty={setSelectedPartnerSpecialtyGroup}
            onClose={() => setSelectedPartnerSpecialtyGroup(null)}
          />
          <PartnerStripHistoryOverlay
            isOpen={isPartnerHistoryOpen}
            records={partnerStripSuccessHistory}
            onClose={() => setIsPartnerHistoryOpen(false)}
          />
          <RegulationTestsOverlay
            isOpen={isRegulationTestsOpen}
            enrollee={selectedEnrollee}
            isSaving={isSavingRegulationTest}
            saveError={regulationTestError}
            history={regulationTestHistory}
            initialTestType={assessmentInitialTestType}
            onClose={() => {
              setIsRegulationTestsOpen(false)
              setAssessmentInitialTestType(null)
            }}
            onSave={saveNavigatorRegulationTest}
            onDeleteDraft={deleteNavigatorRegulationTestDraft}
          />
          {activeEnrolleeSurveyTarget ? (
            <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/55 px-4 py-6 backdrop-blur-sm">
              <div className="atlas-surface-panel max-h-[92vh] w-full max-w-[1180px] overflow-y-auto bg-[color:var(--surface-panel)] p-4 shadow-[0_28px_80px_rgba(0,0,0,0.45)] md:p-5">
                <div className="mb-4 flex items-center justify-between gap-3">
                  <div>
                    <small className="atlas-overline block text-[#9fb0c1]">z-code status</small>
                    <div className="atlas-h4 mt-1 text-[24px] font-medium text-white">enrollee z-code update</div>
                  </div>
                  <AtlasCloseButton
                    onClick={() => setEnrolleeSurveyTargetId(null)}
                    style={{ ['--button-border-color' as const]: '#ffffff30', color: '#ffffff' } as React.CSSProperties}
                  />
                </div>
                {/* Streamlined binary override replaces the in-depth burden survey
                    (EnrolleeBurdenSurveyPanel is preserved for reincorporation). */}
                <EnrolleeZCodeOverridePanel
                  enrollee={activeEnrolleeSurveyTarget}
                  canEdit={(isNavigatorUi || isAdministratorUi) && viewerCanWrite && canResolveZBurden}
                  onSave={overrideEnrolleeZCodes}
                />
              </div>
            </div>
          ) : null}
          <div className="flex min-h-full flex-col gap-[10px] transition-opacity duration-300 ease-in-out" style={{ opacity: contentOpacity }}>
            {isLoading || !isReady ? (
              <WorkspaceLoadingShell />
            ) : (
              <>
                {tierFeatureScreenId ? (
                  // The panel for the active tier feature screen; `system operations` is the admin screen whose Organizations section the partners panel opens.
                  <TierFeatureScreen
                    screenId={tierFeatureScreenId}
                    hasPermission={hasPermission}
                    onOpenAdminScreen={isAdministratorUi ? () => setActiveMenu('system operations') : undefined}
                    focusLeadId={focusLeadId}
                    onLeadAdmitted={() => {
                      void refreshAssignmentParityViews()
                    }}
                  />
                ) : isPartnerStationView ? (
                  <div
                    className="grid min-h-[282px] grid-cols-1 items-start gap-x-4 gap-y-5 border-b pb-[12px] lg:grid-cols-[minmax(0,1fr)_auto] lg:gap-x-10 lg:gap-y-4 xl:gap-x-14 2xl:gap-x-20"
                    style={{ borderColor: '#ffffff55', borderBottomWidth: '2px' }}
                  >
                    <PartnerStationProfilePanel
                      accountSettings={accountSettings}
                      partnerStationProfile={partnerStationProfile}
                      partnerContactName={partnerContactName}
                      partnerUnresolvedCodes={partnerUnresolvedCodes}
                      specialtyGroups={partnerStationSpecialties}
                      onSelectSpecialty={setSelectedPartnerSpecialtyGroup}
                      isUploadingAvatar={isUploadingAccountProfileImage}
                      avatarUploadError={accountProfileImageUploadError}
                      onReplaceAvatar={remoteSession ? undefined : replaceAccountProfileImage}
                    />
                    <div className="flex w-full justify-center justify-self-center lg:w-auto lg:justify-self-end lg:justify-end md:-mr-1 lg:-mr-3 xl:-mr-6 2xl:-mr-10">
                      <React.Suspense fallback={<div className="text-[13px] text-[#c7c7c7]">Loading load chart…</div>}>
                        <RadialLoadChart load={displayLoad} onClick={() => setIsLoadTableOpen(true)} size="large" />
                      </React.Suspense>
                    </div>
                  </div>
                ) : isMyWallet ? (
                  // One wallet for every tier; the panel picks its cards, tabs and tasks from hasPermission.
                  <MyWalletPanel
                    viewerRole={uiRole}
                    viewerTier={viewerTier}
                    hasPermission={hasPermission}
                    accountSettings={accountSettings}
                    displayName={accountSettings.fullName.trim() || 'wallet holder'}
                    isUploadingAvatar={isUploadingAccountProfileImage}
                    avatarUploadError={accountProfileImageUploadError}
                    onReplaceAvatar={replaceAccountProfileImage}
                    navigator={{
                      currentNavigatorName,
                      aggregateLoad: navigatorAggregateLoad,
                      assignedEnrollees: enrollees,
                      navigatorEnrollmentAssignments: assignmentBoardRows,
                      navigatorEnrollmentAssignmentsError: assignmentBoardError,
                      isLoadingNavigatorEnrollmentAssignments: viewerCanAccessAssignmentBoard && isLoadingNavigatorEnrollmentAssignments,
                      assigningEnrollmentId: assigningNavigatorEnrollmentId,
                      canViewNavigatorAssignmentNames: viewerCanViewNavigatorAssignmentNames,
                      // The wallet's pickup claim toggles stay read-only without pickup.claim.
                      canToggleAssignmentActions: canClaimPickup,
                      canOpenAssignmentBoardReferral: canOpenNavigatorAssignmentReferral,
                      competencySummary: navigatorAssignedCompetencySummary,
                      ipsccCompetencyAverages: navigatorIpsccCompetencyAggregates,
                      ipsccEnrolleeFeedbackPrivacy: navigatorIpsccEnrolleeFeedbackPrivacy,
                      selfAwarenessCorrelationRows: navigatorSelfAwarenessCorrelationRows,
                      selfAwarenessSummary: navigatorSelfAwarenessSummary,
                      ipsSelfAssessments: navigatorIpsSelfAssessments,
                      navigatorSupervisorIpsAssessments,
                      createSessions: navigatorCreateSessions,
                      createReflection: navigatorCreateReflection,
                      supervisionSessions: navigatorSupervisionSessions,
                      dueItems: navigatorIntervalDueItems,
                      regulationReviewDueItems,
                      programError: navigatorProgramError,
                      onOpenLoadTable: () => setIsLoadTableOpen(true),
                      onOpenEnrolleeSurvey: (enrolleeId) => openEnrolleeZCodeOverride(enrolleeId),
                      onOpenRegulationReview: openForcedRegulationReview,
                      onOpenAssignmentBoardReferral: () => setIsNavigatorAssignmentReferralOpen(true),
                      onToggleEnrollmentAssignment: assignNavigatorEnrollmentToSelf,
                      onSaveIpsSelfAssessment: saveNavigatorIpsSelfAssessment,
                      onSaveIpsccEncounterSubmission: saveNavigatorIpsccEncounterSubmission,
                      onSaveCreateSession: saveNavigatorCreateSession,
                      onSaveSupervisionSession: saveSupervisionSession,
                      ipsccEncounterSubmissions: navigatorIpsccEncounterSubmissions
                    }}
                    supervisor={{
                      currentSupervisorName,
                      navigatorDirectory: supervisorNavigatorDirectory,
                      competencyByNavigator: supervisorNavigatorCompetency,
                      allSupervisorIpsAssessments,
                      managedCreateReflections: supervisorManagedCreateReflections,
                      createSessions: navigatorCreateSessions,
                      onSaveCreateSession: saveNavigatorCreateSession,
                      onToggleManagedNavigator: toggleSupervisorManagedNavigator,
                      isSavingAssignments: isSavingAccessMatrix,
                      onSaveSupervisorIpsAssessment: saveSupervisorIpsAssessment,
                      onSaveCreateReflectionOverride: saveSupervisorCreateReflectionOverride,
                      onRestoreCreateReflectionGenerated: restoreSupervisorCreateReflectionGenerated
                    }}
                    onOpenLead={(leadId) => {
                      setFocusLeadId(leadId)
                      setActiveMenu('leads')
                    }}
                    onOpenLeads={() => {
                      setFocusLeadId(null)
                      setActiveMenu('leads')
                    }}
                  />
                ) : isNavigatorEnrolleeMenu && navigatorEnrolleeView === 'add' ? (
                  <div
                    className="flex min-h-[282px] flex-wrap items-start gap-x-4 gap-y-5 border-b pb-[12px]"
                    style={{ borderColor: '#ffffff55', borderBottomWidth: '2px' }}
                  >
                    <div className="w-full">
                      <NavigatorEnrollmentAssignmentsPanel
                        rows={assignmentBoardRows}
                        isLoading={viewerCanAccessAssignmentBoard && isLoadingNavigatorEnrollmentAssignments}
                        error={assignmentBoardError}
                        assigningEnrollmentId={assigningNavigatorEnrollmentId}
                        canViewNavigatorAssignmentNames={viewerCanViewNavigatorAssignmentNames}
                        canToggleAssignments={canClaimPickup}
                        canOpenReferralComposer={canOpenNavigatorAssignmentReferral}
                        onOpenReferralComposer={() => setIsNavigatorAssignmentReferralOpen(true)}
                        onToggleAssignment={assignNavigatorEnrollmentToSelf}
                      />
                    </div>
                  </div>
                ) : isSupervisorTeamBurden ? (
                  <SupervisorTeamBurdenPanel
                    navigators={supervisorTeamBurden.navigators}
                    enrolleeCount={supervisorTeamBurden.enrollees.length}
                    entryCount={supervisorTeamBurden.logs.length + supervisorTeamBurden.resolvedZCodeMarkers.length}
                  />
                ) : isNavigatorEnrolleeMenu && !selectedEnrollee ? (
                  <div
                    className="flex min-h-[282px] flex-wrap items-start gap-x-4 gap-y-5 border-b pb-[12px]"
                    style={{ borderColor: '#ffffff55', borderBottomWidth: '2px' }}
                  >
                    <div className="atlas-surface-panel w-full px-5 py-5 text-white">
                      <small className="atlas-overline block text-[#bcbcbc]">my enrollees</small>
                      <div className="atlas-h4 mt-2 text-[18px] font-medium">No enrollees are currently assigned to you.</div>
                      <small className="atlas-caption mt-2 block text-[#bcbcbc]">
                        Use the dropdown next to "enrollees" and switch to "add enrollees" to claim one.
                      </small>
                    </div>
                  </div>
                ) : !selectedEnrollee ? (
                  <div
                    className="flex min-h-[282px] flex-wrap items-start gap-x-4 gap-y-5 border-b pb-[12px]"
                    style={{ borderColor: '#ffffff55', borderBottomWidth: '2px' }}
                  >
                    <div className="atlas-surface-panel w-full px-5 py-5 text-white">
                      <small className="atlas-overline block text-[#bcbcbc]">roster</small>
                      <div className="atlas-h4 mt-2 text-[18px] font-medium">No enrollee is on this roster yet.</div>
                    </div>
                  </div>
                ) : (
                  <div
                    className="flex min-h-[282px] flex-wrap items-start gap-x-4 gap-y-5 border-b pb-[12px] lg:gap-x-8 xl:gap-x-12"
                    style={{ borderColor: '#ffffff55', borderBottomWidth: '2px' }}
                  >
                    <div className="min-w-0 flex-1 basis-[520px]">
                      <ProfilePanel
                        enrollee={selectedEnrollee}
                        isUploadingAvatar={isUploadingProfileImage}
                        avatarUploadError={profileImageUploadError}
                        onReplaceAvatar={replaceSelectedEnrolleeProfileImage}
                        onSelectZCode={openCanonicalZCodeOverlay}
                        enrollmentStartLabel={hasSavedIntake && selectedIntake ? formatDateLabel(selectedIntake.enrollmentStartIso) : 'not recorded'}
                        onOpenBurdenSurvey={
                          isNavigatorUi || isSupervisorTier(uiRole)
                            ? () => openEnrolleeZCodeOverride(selectedEnrollee.id)
                            : undefined
                        }
                        burdenSurveyLabel={isSupervisorTier(uiRole) ? 'review z-codes' : 'update z-codes'}
                        onOpenReferralPortal={
                          isNavigatorMyStation
                            ? () => {
                                // Scope referral entry to navigator "my station" profile actions
                                // so participant profile pages do not surface duplicate CTAs.
                                setIsReferralPortalOpen(true)
                              }
                            : undefined
                        }
                      />
                    </div>
                    <div className="flex w-full justify-center md:ml-auto md:w-auto md:flex-none md:justify-end md:pr-5 md:pl-2 lg:pr-8">
                      <React.Suspense fallback={<div className="text-[13px] text-[#c7c7c7]">Loading load chart…</div>}>
                        <RadialLoadChart load={selectedLoad} onClick={() => setIsLoadTableOpen(true)} />
                      </React.Suspense>
                    </div>
                  </div>
                )}

                {!isNavigatorUi && !showRoutePlanningQuickAction && actionMenus.length > 0 ? (
                  <div className="flex items-center justify-center py-1">
                    <RoleMenus labels={actionMenus} activeLabel={activeAction} onAction={handlePrimaryAction} />
                  </div>
                ) : null}
                {isAdminSection ? (
                  <div className="flex min-h-[220px] flex-1 items-start pt-1">
                    {viewerCanAccessAdminRegistryCards ? (
                      <div className="w-full space-y-4">
                        <AdminDataControlPanel
                          key={session?.user.id ?? 'offline'}
                          canManageSystemSettings={canManageSystemSettings}
                          metrics={adminMetrics}
                          zCodeDomainSurveyHistorySummary={zCodeDomainSurveyHistorySummary}
                          isLoadingZCodeDomainSurveyHistorySummary={isLoadingZCodeDomainSurveyHistorySummary}
                          isSavingZCodeDomainSurveyNullification={isSavingZCodeDomainSurveyNullification}
                          zCodeDomainSurveyHistoryError={zCodeDomainSurveyHistoryError}
                          deletableServiceCapacitySubmissions={adminDeletableServiceCapacitySubmissions}
                          isLoadingDeletableServiceCapacitySubmissions={isLoadingAdminDeletableServiceCapacitySubmissions}
                          deletingServiceCapacitySubmissionId={deletingAdminServiceCapacitySubmissionId}
                          serviceCapacityDeletionError={adminServiceCapacityDeletionError}
                          enrollees={enrollees}
                          intakeFormsByEnrolleeId={intakeFormsByEnrolleeId}
                          selectedEnrollee={selectedEnrollee}
                          accountSettings={accountSettings}
                          enrollmentRequests={enrollmentRequests}
                          supervisorNavigatorCompetency={supervisorNavigatorCompetency}
                          navigatorProgramState={navigatorProgramState}
                          navigatorIntervalDueItems={navigatorIntervalDueItems}
                          regulationReviewSettings={regulationReviewSettings}
                          regulationReviewDueItems={regulationReviewDueItems}
                          regulationReviewError={regulationReviewError}
                          onSaveRegulationReviewSettings={saveRegulationReviewSettings}
                          accessMatrixDataset={accessMatrixDataset}
                          registry={adminPortalRegistry}
                          isSavingRegistry={isSavingAdminPortalRegistry}
                          registryError={adminPortalRegistryError}
                          onSaveRegistry={saveAdminPortalRegistry}
                          onSetZCodeDomainSurveyAnswerNullification={setZCodeDomainSurveyAnswerNullification}
                          onDeleteServiceCapacitySubmission={deleteAdminServiceCapacitySubmission}
                          requestedDomainSurveyZCode={requestedAdminDomainSurveyZCode}
                          onAcknowledgeRequestedDomainSurveyZCode={() => setRequestedAdminDomainSurveyZCode(null)}
                          onSaveEnrollmentNavigators={saveAccessMatrixEnrollmentNavigators}
                          onSaveAccessMatrixPersonRoles={saveAccessMatrixPersonRoles}
                          onSaveAccessMatrixPersonTier={saveAccessMatrixPersonTier}
                          onMarkAccessMatrixPersonTierAlum={markAccessMatrixPersonTierAlum}
                          onSaveAccessMatrixPersonLucidEmployee={saveAccessMatrixPersonLucidEmployee}
                          onSaveAccessMatrixPersonDesignation={saveAccessMatrixPersonDesignation}
                          onSaveAccessMatrixSupervisorAssignments={saveAccessMatrixSupervisorAssignments}
                          onSaveAccessMatrixPartnerPrimaryContacts={saveAccessMatrixPartnerPrimaryContacts}
                          accessMatrixError={accessMatrixError}
                          isSavingAccessMatrix={isSavingAccessMatrix}
                          remoteSession={remoteSession}
                          partnerTroubleshootingGrants={partnerTroubleshootingGrants}
                          onStartTroubleshooting={startTroubleshootingSession}
                          onStopTroubleshooting={stopTroubleshootingSession}
                          onSaveIntervalAssessmentRule={saveIntervalAssessmentRule}
                          onSaveIntake={saveEnrolleeIntake}
                          onOverrideEnrolleeZCodes={overrideEnrolleeZCodes}
                          onScribeMenuChanged={applyScribeMenuVisibility}
                        />
                      </div>
                    ) : (
                      <div className="atlas-surface-panel w-full px-5 py-5 text-white">
                        <small className="atlas-overline block text-[#bcbcbc]">administrator controls</small>
                        <div className="atlas-h4 mt-2 text-[18px] font-medium">Admin registry tools are blocked by policy.</div>
                      </div>
                    )}
                  </div>
                ) : isServiceCapacitySection ? (
                  remoteSession?.isActive ? (
                    <div className="rounded-[24px] border px-5 py-5 text-white" style={{ borderColor: '#ffffff30' }}>
                      <small className="block text-[12px] uppercase tracking-[0.14em] text-[#bcbcbc]">service capacity</small>
                      <div className="mt-2 text-[18px] font-medium">Partner service-capacity troubleshooting view</div>
                      <small className="mt-2 block text-[12px] text-[#bcbcbc]">
                        The standalone survey flow stays outside the single-pane shell, so remote-view keeps this section
                        in-place rather than navigating away from the active troubleshooting session.
                      </small>
                    </div>
                  ) : null
                ) : isPartnerStationView && isReferralPortalMenu ? (
                  <div className="rounded-[24px] border px-4 py-4" style={{ borderColor: '#ffffff30' }}>
                    <PartnerReferralWorkflowPanel
                      defaultReferrerName={accountSettings.fullName}
                      defaultPartnerOrganizationName={
                        partnerStationProfile?.organizationName?.trim() || accountSettings.organization.trim()
                      }
                      recentReferrals={pickupQueue}
                      onSubmit={submitPartnerReferral}
                      accentColor="var(--atlas-signal-lucid-green)"
                    />
                  </div>
                ) : isMyWallet || tierFeatureScreenId || (isNavigatorEnrolleeMenu && navigatorEnrolleeView === 'add') ? null : isSupervisorTeamBurden ? (
                  // Read-only team strip: dragging would rewrite one enrollee's timeline, and station markers belong to a single person.
                  <>
                    <div className="hidden min-h-[220px] flex-1 items-start md:flex">
                      <StripMapTimeline
                        events={supervisorTeamBurden.logs}
                        timelineConfig={supervisorTeamBurden.timelineConfig}
                        completedParentCodes={supervisorTeamBurden.completedParentCodes}
                        resolvedZCodeMarkers={supervisorTeamBurden.resolvedZCodeMarkers}
                      />
                    </div>
                    <div className="flex min-h-[220px] flex-1 items-start md:hidden">
                      <VerticalStripMapTimeline
                        events={supervisorTeamBurden.logs}
                        timelineConfig={supervisorTeamBurden.timelineConfig}
                        completedParentCodes={supervisorTeamBurden.completedParentCodes}
                        resolvedZCodeMarkers={supervisorTeamBurden.resolvedZCodeMarkers}
                      />
                    </div>
                  </>
                ) : isPartnerStationView ? (
                  <>
                    {timelineConfig ? (
                      <>
                        <div className="hidden min-h-[220px] flex-1 items-start md:flex">
                          <StripMapTimeline
                            events={historyOnlyLogs}
                            timelineConfig={timelineConfig}
                            completedParentCodes={completedParentCodes}
                            resolvedZCodeMarkers={resolvedZCodeStripMarkers}
                            stationMarkers={visibleJourneyStationMarkers}
                            highlightedStationName={highlightedStationName}
                            isPartnerAggregateView
                            partnerAggregateReferredDots={partnerStripReferredDots}
                            partnerAggregateActiveDots={partnerStripActiveDots}
                            onPartnerHistoryClick={() => setIsPartnerHistoryOpen(true)}
                            onOpenPartnerAggregateRecord={(enrolleeId) => openEnrolleeZCodeOverride(enrolleeId)}
                            onRenewalTestsClick={() => setIsPartnerHistoryOpen(true)}
                            onEventDelete={deleteRouteLog}
                            onEventPositionChange={updateRouteLogTimelinePosition}
                            onEventDateChange={updateRouteLogDate}
                            onStartDateChange={updateTimelineStartDate}
                          />
                        </div>
                        <div className="flex min-h-[220px] flex-1 items-start md:hidden">
                          <VerticalStripMapTimeline
                            events={historyOnlyLogs}
                            timelineConfig={timelineConfig}
                            completedParentCodes={completedParentCodes}
                            resolvedZCodeMarkers={resolvedZCodeStripMarkers}
                            stationMarkers={visibleJourneyStationMarkers}
                            highlightedStationName={highlightedStationName}
                            isPartnerAggregateView
                            partnerAggregateReferredDots={partnerStripReferredDots}
                            partnerAggregateActiveDots={partnerStripActiveDots}
                            onPartnerHistoryClick={() => setIsPartnerHistoryOpen(true)}
                            onRenewalTestsClick={() => setIsPartnerHistoryOpen(true)}
                            onEventDelete={deleteRouteLog}
                            onEventDateChange={updateRouteLogDate}
                            onStartDateChange={updateTimelineStartDate}
                          />
                        </div>
                      </>
                    ) : (
                      <div className="mt-3 rounded-[18px] border px-4 py-3 text-[13px]" style={{ borderColor: '#ffffff28', color: SP_COLORS.muted }}>
                        Timeline configuration is not available yet.
                      </div>
                    )}
                    <ContextPanels
                      role={uiRole}
                      activeMenu={activeMenu}
                      enrollmentRequests={enrollmentRequests}
                      countyHeatmap={countyHeatmap}
                      canViewHeatmap={hasPermission('heatmap.view')}
                      canToggleHeatmap={hasPermission('heatmap.toggle')}
                      supervisorNavigatorCompetency={supervisorNavigatorCompetency}
                          supervisorNavigatorDirectory={supervisorNavigatorDirectory}
                          onToggleSupervisorManagedNavigator={toggleSupervisorManagedNavigator}
                          isSavingAccessMatrix={isSavingAccessMatrix}
                    />
                  </>
                ) : !selectedEnrollee || !timelineConfig ? null : (
                  <>
                    <div className="hidden min-h-[220px] flex-1 items-start md:flex">
                      <StripMapTimeline
                        events={historyOnlyLogs}
                        timelineConfig={timelineConfig}
                        completedParentCodes={completedParentCodes}
                        resolvedZCodeMarkers={resolvedZCodeStripMarkers}
                        stationMarkers={visibleJourneyStationMarkers}
                        highlightedStationName={highlightedStationName}
                        showRoutePlanningQuickAction={showRoutePlanningQuickAction}
                        onRoutePlanningClick={() => {
                          setActiveMenu('route planning')
                          setIsRoutePlanningOpen(true)
                        }}
                        onRegulationTestsClick={() => openAssessmentOverlay('mh_sca')}
                        onRenewalTestsClick={hasEnteredRenewalStage ? () => openAssessmentOverlay('ipf') : undefined}
                        onEventDelete={deleteRouteLog}
                        onEventPositionChange={updateRouteLogTimelinePosition}
                        onEventDateChange={updateRouteLogDate}
                        onStartDateChange={updateTimelineStartDate}
                        onExtendPhaseDuration={updateTimelinePhaseDuration}
                        onTimelineConfigChange={updateTimelineConfig}
                      />
                    </div>
                    <div className="flex min-h-[220px] flex-1 items-start md:hidden">
                      <MobileRouteBoardPanel
                        timelineConfig={timelineConfig}
                        routeCandidates={isRegulationCleared ? routeCandidates : []}
                        activeZCodeCount={selectedEnrollee?.activeZCodeDetails.length || selectedEnrollee?.zCodeTags.length || 0}
                        headerParentCodes={readinessParentCodes}
                        completedParentCodes={completedParentCodes}
                        selectedCandidateId={selectedRouteCandidateId}
                        assignedCandidateId={selectedRouteAssignment?.stationId || null}
                        highlightedStationName={isRegulationCleared ? highlightedStationName : null}
                        onSelectCandidate={setSelectedRouteCandidateId}
                        onAssignCandidate={handleAssignCandidate}
                        onDoneCandidate={handleDoneCandidate}
                        onSelectZCode={openCanonicalZCodeOverlay}
                        showRoutePlanningQuickAction={showRoutePlanningQuickAction}
                        isRegulationCleared={isRegulationCleared}
                        regulationTestMarkers={regulationTestStripMarkers}
                        onRoutePlanningClick={() => {
                          if (!isRegulationCleared) {
                            openAssessmentOverlay('mh_sca')
                            return
                          }
                          setActiveMenu('route planning')
                          setIsRoutePlanningOpen(true)
                        }}
                        onRegulationTestsClick={() => openAssessmentOverlay('mh_sca')}
                        onRenewalTestsClick={hasEnteredRenewalStage ? () => openAssessmentOverlay('ipf') : undefined}
                        onStartDateChange={updateTimelineStartDate}
                        onTimelineConfigChange={updateTimelineConfig}
                        suggestedPhase={nextSuggestedPhase}
                      />
                    </div>
                    <ContextPanels
                      role={uiRole}
                      activeMenu={activeMenu}
                      enrollmentRequests={enrollmentRequests}
                      countyHeatmap={countyHeatmap}
                      canViewHeatmap={hasPermission('heatmap.view')}
                      canToggleHeatmap={hasPermission('heatmap.toggle')}
                      supervisorNavigatorCompetency={supervisorNavigatorCompetency}
                      supervisorNavigatorDirectory={supervisorNavigatorDirectory}
                      onToggleSupervisorManagedNavigator={toggleSupervisorManagedNavigator}
                      isSavingAccessMatrix={isSavingAccessMatrix}
                    />
                  </>
                )}
              </>
            )}
          </div>
        </section>
        </React.Suspense>
    </WorkspaceFrame>
  )
}

function preloadImageIfNeeded(url: string | null) {
  if (!url || url.startsWith('data:image/')) return Promise.resolve()
  return new Promise<void>((resolve) => {
    const img = new Image()
    img.onload = () => resolve()
    img.onerror = () => resolve()
    img.src = url
  })
}

function sleep(durationMs: number) {
  return new Promise<void>((resolve) => {
    window.setTimeout(resolve, durationMs)
  })
}

function getNextSuggestedPhase(logs: { phase: StabilizationPhase; status: string }[], isRegulationCleared: boolean) {
  const last = logs[logs.length - 1]
  if (!last) return isRegulationCleared ? 'readiness' : 'regulation'
  if (last.status !== 'active') return last.phase
  if (last.phase === 'regulation') return 'readiness'
  if (last.phase === 'readiness') return 'renewal'
  return 'renewal'
}

function formatDateLabel(dateValue: string) {
  const date = new Date(dateValue)
  if (!Number.isFinite(date.getTime())) return dateValue
  return new Intl.DateTimeFormat('en-US', { month: '2-digit', day: '2-digit', year: 'numeric' }).format(date)
}

function toCompetencyScore(rawCount: number, specializeCount: number) {
  const baseline = Math.min(10, Math.max(1, 4 + specializeCount + Math.round(rawCount / 2)))
  return baseline
}

function deriveEnrolleeParentCodes(
  enrollee: { activeZCodeDetails: { parentCode: string }[]; zCodeTags: string[] } | null
) {
  if (!enrollee) return []
  const fromDetails = enrollee.activeZCodeDetails
    .map((detail) => detail.parentCode.trim().toUpperCase())
    .filter(Boolean)
  const source = fromDetails.length
    ? fromDetails
    : enrollee.zCodeTags
        .map((tag) => {
          const match = tag.trim().toUpperCase().match(/^Z(\d{2})/)
          return match ? `Z${match[1]}` : ''
        })
        .filter(Boolean)
  return Array.from(new Set(source)).sort((left, right) => left.localeCompare(right, undefined, { numeric: true }))
}



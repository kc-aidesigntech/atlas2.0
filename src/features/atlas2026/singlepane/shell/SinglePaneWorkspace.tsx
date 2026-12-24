import React from 'react'
import { useSupabaseAuth } from '../../../../auth/SupabaseAuthProvider'
import { hasSupabaseConfig, isSinglePaneSupabaseBootstrapEnabled } from '../../../../lib/supabaseClient'
import { AtlasCloseButton, AtlasTextButton } from '../../components/AtlasPrimitives'
import RoleMenus from '../components/RoleMenus'
import TopNav from '../components/TopNav'
import EnrolleeSwitchCircles from '../components/EnrolleeSwitchCircles'
import { SP_COLORS } from '@/features/atlas2026/shared/theme'
import type { AtlasRole, DomainLoadDrilldownTarget, RouteCandidateRecord, StabilizationPhase } from '@/features/atlas2026/shared/contracts'
import { useWorkspaceSession } from '@/features/atlas2026/shell/WorkspaceSession'
import { openScreen } from '@/features/atlas2026/shell/openScreen'
import { workspaceLoadMetrics } from '../workspaceLoadMetrics'
import { LazyPanelFallback, WorkspaceLoadingShell, WorkspaceLoadingSpinner } from './WorkspaceLoadingStates'
import ScreenHost from '@/features/atlas2026/shell/ScreenHost'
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

const AccountSettingsPanel = React.lazy(() => import('../components/AccountSettingsPanel'))
const EnrolleeZCodeOverridePanel = React.lazy(() => import('../components/EnrolleeZCodeOverridePanel'))
const PartnerReferralWorkflowPanel = React.lazy(() => import('../components/PartnerReferralWorkflowPanel'))
const PartnerStripHistoryOverlay = React.lazy(() => import('../components/PartnerStripHistoryOverlay'))
const PartnerSpecialtyOverlay = React.lazy(() => import('../components/PartnerSpecialtyOverlay'))
const RadialLoadTableOverlay = React.lazy(() => import('../components/RadialLoadTableOverlay'))
const RegulationTestsOverlay = React.lazy(() => import('../components/RegulationTestsOverlay'))
const ResolvedZCodesOverlay = React.lazy(() => import('../components/ResolvedZCodesOverlay'))
const RoutePlanningOverlay = React.lazy(() => import('../components/RoutePlanningOverlay'))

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
    setZCodeDomainSurveyAnswerNullification,
    deleteAdminServiceCapacitySubmission,
    saveNavigatorCompetencyAssessment,
    saveNavigatorRegulationTest,
    deleteNavigatorRegulationTestDraft,
    partnerStationSpecialties,
    applyScribeMenuVisibility,
    refreshAssignmentParityViews,
    focusLeadId,
    setFocusLeadId
  } = useWorkspaceSession()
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
  } = useWorkspaceSession()
  const [navigatorEnrolleeView, setNavigatorEnrolleeView] = React.useState<'my' | 'add'>('my')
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
    void (async () => {
      await sleep(160)
      if (cycle !== transitionCycleRef.current) return
      setContentOpacity(1)
    })()
  }, [selectedEnrolleeId])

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
    // My Wallet stays open so a pad row can return to the checked line after the assessment is saved.
    if (activeMenu !== 'my wallet') setActiveMenu('')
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
              {/* Assignment-board quick add uses the same referral intake write path. */}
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
        {isStandardEnrolleePage || activeMenu === 'assigned enrollees' ? (
          <EnrolleeSwitchCircles
            enrollees={navigatorDropdownEnrollees}
            selectedEnrolleeId={navigatorEnrolleeView === 'add' ? '' : selectedEnrolleeId}
            syncingEnrolleeIds={syncingEnrolleeIds}
            onSelectEnrollee={(enrolleeId) => {
              // Circle press opens that assigned enrollee and leaves the add-enrollees board.
              setNavigatorEnrolleeView('my')
              setSelectedEnrolleeId(enrolleeId)
            }}
          />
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
                <ScreenHost navigatorEnrolleeView={navigatorEnrolleeView} />
                {!isNavigatorUi && !showRoutePlanningQuickAction && actionMenus.length > 0 ? (
                  <div className="flex items-center justify-center py-1">
                    <RoleMenus labels={actionMenus} activeLabel={activeAction} onAction={handlePrimaryAction} />
                  </div>
                ) : null}
              </>
            )}
          </div>
        </section>
        </React.Suspense>
    </WorkspaceFrame>
  )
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



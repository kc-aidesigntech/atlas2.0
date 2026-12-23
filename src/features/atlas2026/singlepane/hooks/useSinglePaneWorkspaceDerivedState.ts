import { useEffect, useMemo, useState, type Dispatch, type SetStateAction } from 'react'
import type {
  AccessMatrixDataset, AccountSettings, AtlasRole, EnrolleeIntakeRecord, EnrolleeProfile, NavigatorEnrollmentAssignmentRecord,
  NavigatorProgramState, PartnerServiceCapacityHeader, PartnerStationProfile, SupervisorNavigatorCompetencySummary,
  TroubleshootingSessionState, UnassignedEnrolleePickupRecord, ZCodeSurveyPrompt
} from '@/features/atlas2026/shared/contracts'
import { appendRouteLog as appendRouteLogRecord } from '@/features/atlas2026/singlepane/data-access/singlepaneRepository'
import { loadSupervisionEdges, type SupervisionEdge } from '@/features/atlas2026/singlepane/data-access/navigatorProfileRepository'
import { useJourneyStationMarkers } from '@/features/atlas2026/singlepane/hooks/useJourneyStationMarkers'
import { useCreateReflectionActions } from '@/features/atlas2026/singlepane/hooks/useCreateReflectionActions'
import { useNavigatorCompetencyDerived } from '@/features/atlas2026/singlepane/hooks/useNavigatorCompetencyDerived'
import { useNavigatorEnrollmentActions } from '@/features/atlas2026/singlepane/hooks/useNavigatorEnrollmentActions'
import { usePartnerServiceCapacityHistory } from '@/features/atlas2026/singlepane/hooks/usePartnerServiceCapacityHistory'
import { usePartnerSurveyActions } from '@/features/atlas2026/singlepane/hooks/usePartnerSurveyActions'
import { useProfileImageUploads } from '@/features/atlas2026/singlepane/hooks/useProfileImageUploads'
import { useRegulationReviewState } from '@/features/atlas2026/singlepane/hooks/useRegulationReviewState'
import { useRouteCandidates } from '@/features/atlas2026/singlepane/hooks/useRouteCandidates'
import type { SinglePaneBootstrapState } from '@/features/atlas2026/singlepane/hooks/useSinglePaneBootstrapState'
import type { useSinglePaneViewerState } from '@/features/atlas2026/singlepane/hooks/useSinglePaneViewerState'
import type { SinglePaneWriteActionKey } from '@/features/atlas2026/singlepane/hooks/useSinglePaneWorkspaceActions'
import { useRouteLogTimelineActions } from '@/features/atlas2026/singlepane/hooks/useRouteLogTimelineActions'
import { usePickupQueueActions } from '@/features/atlas2026/singlepane/hooks/usePickupQueueActions'
import { toNormalizedRadialDomainLoad } from '@/features/atlas2026/singlepane/data-access/domainLoadMapping'
import { applyPartnerMyStationDebutMenuGate, evaluatePartnerMyStationDebut } from '@/features/atlas2026/singlepane/data-access/partnerMyStationDebut'
import { buildPartnerServiceCapacityDefaultHeader, buildSupervisorNavigatorCompetencySummaries } from '@/features/atlas2026/singlepane/useSinglePaneDataTransforms'
import { buildResolvedZCodeStripMarkers } from '@/features/atlas2026/singlepane/domain/phaseAndZCodes'
import { mergeNavigatorProgramState } from '@/features/atlas2026/singlepane/domain/ipsccSeeds'
import { buildPendingReferralAssignmentRows } from '@/features/atlas2026/singlepane/domain/enrollmentPickup'
import { buildNavigatorRouteBoardLoadBreakdown, deriveNavigatorLoad, deriveNavigatorLoadBreakdown, deriveNavigatorLoadContributors } from '@/features/atlas2026/singlepane/domain/loadsRoutes'
import { buildPartnerStripJourneyModel } from '@/features/atlas2026/singlepane/domain/partnerStripJourney'
import { buildSupervisorTeamBurdenModel } from '@/features/atlas2026/singlepane/domain/supervisorTeamBurden'
import { normalizeOrganizationKey } from '@/features/atlas2026/singlepane/domain/dates'
import { dedupeMenus, isNavigatorTier, isSupervisorClaimableTier, isSupervisorExperience, isSupervisorTier } from '@/features/atlas2026/singlepane/domain/roles'

interface SupervisorNavigatorDirectoryEntry {
  navigatorPersonId: string
  navigatorName: string
  assignedEnrolleeCount: number
  isManagedByCurrentSupervisor: boolean
}

type Setter<T> = Dispatch<SetStateAction<T>>

interface WorkspaceDerivedContext {
  bootstrap: SinglePaneBootstrapState
  viewer: ReturnType<typeof useSinglePaneViewerState>
  viewerRole: AtlasRole
  activeMenu: string
  remoteSession: TroubleshootingSessionState | null
  effectiveAccountSettings: AccountSettings
  effectivePartnerStationProfile: PartnerStationProfile | null
  effectivePartnerOrganizationName: string
  isPartnerStationView: boolean
  navigatorProgramState: NavigatorProgramState
  publicQueueRecords: UnassignedEnrolleePickupRecord[]
  serviceCapacityPromptByNormalizedZCode: Map<string, ZCodeSurveyPrompt>
  setBootstrapState: Setter<SinglePaneBootstrapState>
  setNavigatorProgramState: Setter<NavigatorProgramState>
  setNavigatorProgramError: Setter<string | null>
  setPublicQueueRecords: Setter<UnassignedEnrolleePickupRecord[]>
  saveEnrolleeIntake: (nextIntake: EnrolleeIntakeRecord) => void
  ensureWriteAllowed: (key: SinglePaneWriteActionKey, label: string) => void
  refreshAssignmentParityViews: () => Promise<void>
  accessMatrixDataset: AccessMatrixDataset | null
  navigatorEnrollmentAssignments: NavigatorEnrollmentAssignmentRecord[]
  setAssigningNavigatorEnrollmentId: Setter<string | null>
  setNavigatorEnrollmentAssignmentsError: Setter<string | null>
  setPendingAssignmentEnrollees: Setter<EnrolleeProfile[]>
}

export function useSinglePaneWorkspaceDerivedState({
  bootstrap, viewer, viewerRole, activeMenu, remoteSession, effectiveAccountSettings,
  effectivePartnerStationProfile, effectivePartnerOrganizationName, isPartnerStationView,
  navigatorProgramState, publicQueueRecords, serviceCapacityPromptByNormalizedZCode,
  setBootstrapState, setNavigatorProgramState, setNavigatorProgramError, setPublicQueueRecords,
  saveEnrolleeIntake, ensureWriteAllowed, refreshAssignmentParityViews, accessMatrixDataset,
  navigatorEnrollmentAssignments, setAssigningNavigatorEnrollmentId, setNavigatorEnrollmentAssignmentsError,
  setPendingAssignmentEnrollees
}: WorkspaceDerivedContext) {
  const {
    roleConfigs, routeAssignmentsByEnrolleeId, logs, navigatorCompetencyAssessments, enrollees,
    enrollmentRequests, accountSettings
  } = bootstrap
  const {
    selectedEnrollee, selectedLoadBreakdown, selectedLoad, selectedLogs, selectedTimelineConfig, selectedIntake,
    scopedEnrollees, viewerPerson, scopedEnrolleeIdSet, viewerCanUseAssignmentActions, scopedLoads,
    scopedLoadBreakdownsByEnrolleeId
  } = viewer
  const menu = activeMenu.trim().toLowerCase()
  const needsStripData =
    menu === 'enrollees' ||
    menu === 'assigned enrollees' ||
    menu === 'pickup' ||
    menu === 'route planning' ||
    menu === 'team burden' ||
    menu === 'my station'
  const needsRegulationData = needsStripData || menu === 'my wallet'
  const routeCandidates = useRouteCandidates(selectedEnrollee, needsStripData)
  const profileImages = useProfileImageUploads({
    remoteSessionActive: Boolean(remoteSession),
    selectedEnrollee,
    ensureEnrolleeImageWriteAllowed: () => {
      if (remoteSession?.targetRole === 'partner' && !remoteSession.partnerGrant?.allowWrite) {
        throw new Error('This partner troubleshooting session is read-only until the partner grants write access.')
      }
      if (!viewer.hasPermission('enrollee_profile.write')) {
        throw new Error('You do not have permission to replace enrollee profile images.')
      }
    },
  })
  const navigatorRouteBoardLoadBreakdown = useMemo(() => (isNavigatorTier(viewerRole) ? buildNavigatorRouteBoardLoadBreakdown(selectedEnrollee, routeCandidates) : null), [routeCandidates, selectedEnrollee, viewerRole])
  const effectiveSelectedLoadBreakdown = useMemo(() => navigatorRouteBoardLoadBreakdown || selectedLoadBreakdown, [navigatorRouteBoardLoadBreakdown, selectedLoadBreakdown])
  const effectiveSelectedLoad = useMemo(() => toNormalizedRadialDomainLoad(effectiveSelectedLoadBreakdown) || selectedLoad, [effectiveSelectedLoadBreakdown, selectedLoad])

  // Base role menus before partner My Station debut commissioning is applied. Troubleshooting
  // grants still constrain remote partner shells here; debut gating is applied after survey history loads.
  const baseSelectedRoleConfig = useMemo(() => {
    const baseConfig = roleConfigs.find((item) => item.role === viewerRole) || roleConfigs[0] || { role: viewerRole, topMenus: [], actionMenus: [] }
    if (remoteSession?.targetRole !== 'partner') return baseConfig
    const allowedMenus = dedupeMenus(remoteSession.partnerGrant?.allowedMenus || [])
    return { ...baseConfig, topMenus: allowedMenus.length ? baseConfig.topMenus.filter((menu) => allowedMenus.includes(menu)) : [] }
  }, [remoteSession?.partnerGrant?.allowedMenus, remoteSession?.targetRole, roleConfigs, viewerRole])
  const selectedRouteAssignment = useMemo(() => selectedEnrollee ? routeAssignmentsByEnrolleeId[selectedEnrollee.id] || null : null, [routeAssignmentsByEnrolleeId, selectedEnrollee])
  const resolvedZCodeStripMarkersFromActiveCodes = useMemo(() => buildResolvedZCodeStripMarkers(selectedEnrollee?.activeZCodeDetails || []), [selectedEnrollee?.activeZCodeDetails])
  const routeLogActions = useRouteLogTimelineActions({
    logs, selectedEnrollee, selectedLogs, selectedTimelineConfig, selectedIntake,
    setBootstrapState, setNavigatorProgramError, ensureWriteAllowed, saveEnrolleeIntake,
  })
  const regulation = useRegulationReviewState({
    scopedEnrollees, selectedEnrollee, viewerRole, resolvedZCodeStripMarkersFromActiveCodes, logs,
    ensureReviewWriteAllowed: () => ensureWriteAllowed('regulationReview.write', 'save regulation review settings'),
    ensureTestWriteAllowed: () => ensureWriteAllowed('regulationTests.write', 'save regulation tests'),
    appendRouteLogRecord, setLogs: routeLogActions.setLogs, setNavigatorProgramError,
    enabled: needsRegulationData,
  })
  const partnerServiceCapacityDefaultHeader = useMemo<PartnerServiceCapacityHeader>(() => buildPartnerServiceCapacityDefaultHeader(effectiveAccountSettings, viewerRole), [effectiveAccountSettings, viewerRole])
  const currentNavigatorName = useMemo(() => (isSupervisorClaimableTier(remoteSession?.targetRole) ? remoteSession.targetDisplayName : effectiveAccountSettings.fullName).trim() || selectedEnrollee?.assignedNavigator || 'atlas navigator', [effectiveAccountSettings.fullName, remoteSession?.targetDisplayName, remoteSession?.targetRole, selectedEnrollee?.assignedNavigator])
  const currentSupervisorName = useMemo(() => (remoteSession && isSupervisorExperience(remoteSession.targetRole) ? remoteSession.targetDisplayName : effectiveAccountSettings.fullName).trim() || 'peer supervisor', [effectiveAccountSettings.fullName, remoteSession, remoteSession?.targetDisplayName, remoteSession?.targetRole])
  const supervisorNavigatorCompetency = useMemo<SupervisorNavigatorCompetencySummary[]>(() => buildSupervisorNavigatorCompetencySummaries(scopedEnrollees, navigatorCompetencyAssessments), [navigatorCompetencyAssessments, scopedEnrollees])
  const canGiveSupervision = viewer.hasPermission('supervision.give')
  const [recordEdges, setRecordEdges] = useState<SupervisionEdge[]>([])
  useEffect(() => {
    let active = true
    setRecordEdges([])
    if (canGiveSupervision && activeMenu === 'my wallet' && !accessMatrixDataset) {
      void loadSupervisionEdges().then((rows) => { if (active) setRecordEdges(rows) })
        .catch(() => { if (active) setNavigatorProgramError('Unable to load current supervision assignments.') })
    }
    return () => { active = false }
  }, [accessMatrixDataset, activeMenu, canGiveSupervision, setNavigatorProgramError])
  const supervisorNavigatorDirectory = useMemo<SupervisorNavigatorDirectoryEntry[]>(() => {
    if (!accessMatrixDataset) {
      if (activeMenu === 'my wallet') {
        return recordEdges.filter((edge) => edge.callerPersonId === edge.supervisorPersonId).map((edge) => ({
          navigatorPersonId: edge.navigatorPersonId, navigatorName: edge.navigatorName,
          assignedEnrolleeCount: edge.assignedEnrolleeCount, isManagedByCurrentSupervisor: true
        }))
      }
      return Array.from(new Set(scopedEnrollees.map((enrollee) => enrollee.assignedNavigator).filter(Boolean)))
        .map((name) => ({
          navigatorPersonId: `fallback:${name.toLowerCase()}`,
          navigatorName: name,
          assignedEnrolleeCount: scopedEnrollees.filter((enrollee) => enrollee.assignedNavigator === name).length,
          isManagedByCurrentSupervisor: false,
        }))
        .sort((left, right) => left.navigatorName.localeCompare(right.navigatorName))
    }
    const assignments = new Map(accessMatrixDataset.supervisorAssignments.map((assignment) => [assignment.navigatorPersonId, assignment]))
    const counts = new Map<string, number>()
    accessMatrixDataset.enrollmentAssignments.forEach((assignment) => assignment.navigatorPersonIds.forEach((id) => counts.set(id, (counts.get(id) || 0) + 1)))
    return accessMatrixDataset.people
      .filter((person) => person.roleKeys.some(isSupervisorClaimableTier))
      .map((person) => ({
        navigatorPersonId: person.id, navigatorName: person.fullName,
        assignedEnrolleeCount: counts.get(person.id) || 0,
        isManagedByCurrentSupervisor: Boolean(viewerPerson && assignments.get(person.id)?.supervisorPersonIds.includes(viewerPerson.id)),
      }))
      .sort((left, right) => left.navigatorName.localeCompare(right.navigatorName))
  }, [accessMatrixDataset, activeMenu, recordEdges, scopedEnrollees, viewerPerson])
  const supervisorTeamBurden = useMemo(
    () => isSupervisorTier(viewerRole) && activeMenu === 'team burden'
      ? buildSupervisorTeamBurdenModel(supervisorNavigatorDirectory, scopedEnrollees, logs)
      : buildSupervisorTeamBurdenModel([], [], []),
    [activeMenu, logs, viewerRole, scopedEnrollees, supervisorNavigatorDirectory]
  )
  const mergedNavigatorProgramState = useMemo(() => mergeNavigatorProgramState(navigatorProgramState, currentNavigatorName, currentSupervisorName, enrollees, enrollmentRequests, publicQueueRecords), [currentNavigatorName, currentSupervisorName, enrollees, enrollmentRequests, navigatorProgramState, publicQueueRecords])
  const partnerStripJourneyModel = useMemo(() => buildPartnerStripJourneyModel({
    isPartnerStationView, partnerOrganizationName: effectivePartnerOrganizationName,
    pickupQueue: mergedNavigatorProgramState.pickupQueue, logs, scopedEnrolleeIdSet,
    regulationTestHistory: regulation.regulationTestHistory, routeAssignmentsByEnrolleeId,
    scopedEnrollees, serviceCapacityPromptByNormalizedZCode,
  }), [effectivePartnerOrganizationName, isPartnerStationView, logs, mergedNavigatorProgramState.pickupQueue, regulation.regulationTestHistory, routeAssignmentsByEnrolleeId, scopedEnrolleeIdSet, scopedEnrollees, serviceCapacityPromptByNormalizedZCode])
  const competency = useNavigatorCompetencyDerived({
    currentNavigatorName,
    canGiveSupervision,
    mergedNavigatorProgramState,
    navigatorCompetencyAssessments
  })
  const reflection = useCreateReflectionActions({
    currentSupervisorName, canGiveSupervision, activeMenu,
    managedNavigatorIds: supervisorNavigatorDirectory.filter((row) => row.isManagedByCurrentSupervisor).map((row) => row.navigatorPersonId),
    mergedNavigatorProgramState, setNavigatorProgramState, setNavigatorProgramError, ensureWriteAllowed,
  })
  const pickup = usePickupQueueActions({
    role: viewerRole, accountSettings, effectiveAccountSettings, effectivePartnerStationProfile,
    mergedNavigatorProgramState, setNavigatorProgramState,
    setNavigatorProgramError, setPublicQueueRecords, ensureWriteAllowed,
    refreshAssignmentParityViews,
  })
  const enrollment = useNavigatorEnrollmentActions({
    viewerCanUseAssignmentActions, navigatorEnrollmentAssignments, enrollees,
    setAssigningNavigatorEnrollmentId, setNavigatorEnrollmentAssignmentsError,
    setPendingAssignmentEnrollees, updatePickupQueueStatus: pickup.updatePickupQueueStatus,
    claimPickupQueueRecord: pickup.claimPickupQueueRecord, refreshAssignmentParityViews,
  })
  const navigatorAssignedCompetencySummary = useMemo(() => supervisorNavigatorCompetency.find((summary) => summary.navigatorName === currentNavigatorName) || supervisorNavigatorCompetency[0] || null, [currentNavigatorName, supervisorNavigatorCompetency])
  const navigatorAggregateLoad = useMemo(() => deriveNavigatorLoad(scopedLoads), [scopedLoads])
  const navigatorLoadContributors = useMemo(() => deriveNavigatorLoadContributors(scopedEnrollees, scopedLoads), [scopedEnrollees, scopedLoads])
  const navigatorAggregateLoadBreakdown = useMemo(() => deriveNavigatorLoadBreakdown(scopedLoadBreakdownsByEnrolleeId, currentNavigatorName), [currentNavigatorName, scopedLoadBreakdownsByEnrolleeId])
  const pickupQueue = useMemo(() => {
    const visible = mergedNavigatorProgramState.pickupQueue.filter((item) => item.status !== 'archived')
    const organization = normalizeOrganizationKey(effectivePartnerOrganizationName)
    const scoped = isPartnerStationView && organization ? visible.filter((item) => normalizeOrganizationKey(item.referrerOrganization) === organization) : visible
    return scoped.slice().sort((left, right) => new Date(right.referredAtIso).getTime() - new Date(left.referredAtIso).getTime())
  }, [effectivePartnerOrganizationName, isPartnerStationView, mergedNavigatorProgramState.pickupQueue])
  const navigatorAssignmentBoardRows = useMemo(() => {
    const organization = normalizeOrganizationKey(effectivePartnerOrganizationName)
    const source = isPartnerStationView && organization
      ? mergedNavigatorProgramState.pickupQueue.filter((item) => normalizeOrganizationKey(item.referrerOrganization) === organization)
      : mergedNavigatorProgramState.pickupQueue
    return [...buildPendingReferralAssignmentRows(source, navigatorEnrollmentAssignments), ...navigatorEnrollmentAssignments]
      .sort((left, right) => left.enrolleeName.localeCompare(right.enrolleeName))
  }, [effectivePartnerOrganizationName, isPartnerStationView, mergedNavigatorProgramState.pickupQueue, navigatorEnrollmentAssignments])
  const journey = useJourneyStationMarkers(selectedEnrollee, selectedLogs, routeCandidates, needsStripData)
  const partnerHistory = usePartnerServiceCapacityHistory(viewerRole, effectivePartnerOrganizationName)
  const surveys = usePartnerSurveyActions({
    viewerRole, effectivePartnerOrganizationName, accountSettings,
    partnerServiceCapacitySurveyHistory: partnerHistory.partnerServiceCapacitySurveyHistory,
    setPartnerServiceCapacitySurveyHistory: partnerHistory.setPartnerServiceCapacitySurveyHistory,
    setPartnerServiceCapacitySurveyError: partnerHistory.setPartnerServiceCapacitySurveyError,
    setBootstrapState,
    ensurePartnerSurveyWriteAllowed: () => ensureWriteAllowed('partnerReferral.submit', 'save partner service-capacity surveys'),
  })
  const partnerMyStationDebut = useMemo(() => evaluatePartnerMyStationDebut({
    stationProfile: effectivePartnerStationProfile,
    surveyHistory: partnerHistory.partnerServiceCapacitySurveyHistory,
  }), [effectivePartnerStationProfile, partnerHistory.partnerServiceCapacitySurveyHistory])
  const selectedRoleConfig = useMemo(() => viewerRole !== 'partner' || remoteSession?.isActive
    ? baseSelectedRoleConfig
    : applyPartnerMyStationDebutMenuGate(baseSelectedRoleConfig, partnerMyStationDebut.canDebut),
  [baseSelectedRoleConfig, partnerMyStationDebut.canDebut, remoteSession?.isActive, viewerRole])
  return {
    routeCandidates, ...profileImages,
    effectiveSelectedLoadBreakdown, effectiveSelectedLoad, selectedRouteAssignment,
    ...routeLogActions,
    effectiveRegulationReviewSettings: regulation.regulationReviewSettings,
    ...regulation,
    partnerServiceCapacityDefaultHeader, currentNavigatorName, currentSupervisorName,
    supervisorNavigatorCompetency, supervisorNavigatorDirectory, supervisorTeamBurden, mergedNavigatorProgramState,
    partnerStripJourneyModel, ...competency, ...reflection, ...pickup, ...enrollment,
    navigatorAssignedCompetencySummary, navigatorAggregateLoad, navigatorLoadContributors,
    navigatorAggregateLoadBreakdown, pickupQueue, navigatorAssignmentBoardRows,
    journeyStationMarkers: journey.journeyStationMarkers,
    partnerServiceCapacitySurveyHistory: partnerHistory.partnerServiceCapacitySurveyHistory,
    partnerServiceCapacitySurveyError: partnerHistory.partnerServiceCapacitySurveyError,
    setPartnerServiceCapacitySurveyHistory: partnerHistory.setPartnerServiceCapacitySurveyHistory,
    ...surveys, partnerMyStationDebut, selectedRoleConfig,
  }
}

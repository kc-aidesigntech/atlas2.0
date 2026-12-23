/**
 * Enrollee journey screen: assignment board, empty roster, profile, load chart,
 * and the strip map or mobile route board for the selected enrollee.
 */
import React from 'react'
import { useWorkspaceSession } from '@/features/atlas2026/shell/WorkspaceSession'
import {
  isAdministratorExperience,
  isNavigatorExperience,
  isSupervisorTier
} from '@/features/atlas2026/singlepane/domain/roles'

const NavigatorEnrollmentAssignmentsPanel = React.lazy(
  () => import('@/features/atlas2026/singlepane/components/NavigatorEnrollmentAssignmentsPanel')
)
const ProfilePanel = React.lazy(() => import('@/features/atlas2026/singlepane/components/ProfilePanel'))
const RadialLoadChart = React.lazy(() => import('@/features/atlas2026/singlepane/components/RadialLoadChart'))
const StripMapTimeline = React.lazy(() => import('@/features/atlas2026/singlepane/components/StripMapTimeline'))
const MobileRouteBoardPanel = React.lazy(() => import('@/features/atlas2026/singlepane/components/MobileRouteBoardPanel'))
const ContextPanels = React.lazy(() => import('@/features/atlas2026/singlepane/components/ContextPanels'))

function formatDateLabel(dateValue: string) {
  const date = new Date(dateValue)
  if (!Number.isFinite(date.getTime())) return dateValue
  return new Intl.DateTimeFormat('en-US', { month: '2-digit', day: '2-digit', year: 'numeric' }).format(date)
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

function getNextSuggestedPhase(logs: { phase: string; status: string }[], isRegulationCleared: boolean) {
  const last = logs[logs.length - 1]
  if (!last) return isRegulationCleared ? 'readiness' : 'regulation'
  if (last.status !== 'active') return last.phase
  if (last.phase === 'regulation') return 'readiness'
  if (last.phase === 'readiness') return 'renewal'
  return 'renewal'
}

export default function EnrolleeJourneyScreen({
  navigatorEnrolleeView
}: {
  navigatorEnrolleeView: 'my' | 'add'
}) {
  const session = useWorkspaceSession()
  const isNavigatorUi = isNavigatorExperience(session.viewerRole)
  const isAdministratorUi = isAdministratorExperience(session.viewerRole)
  const isNavigatorEnrolleeMenu = isNavigatorUi && session.activeMenu === 'enrollees'
  const canClaimPickup = session.viewerCanUseAssignmentActions && session.hasPermission('pickup.claim')
  const assignmentBoardRows = session.viewerCanAccessAssignmentBoard ? session.navigatorEnrollmentAssignments : []
  const assignmentBoardError = session.viewerCanAccessAssignmentBoard
    ? session.navigatorEnrollmentAssignmentsError
    : 'Assignment board is hidden by administrator policy.'
  const selectedEnrollee = session.selectedEnrollee
  const visibleLogs = isNavigatorUi && session.shouldHideReadinessProgress
    ? session.selectedLogs.filter((log) => log.phase === 'regulation')
    : session.selectedLogs
  const visibleJourneyStationMarkers = isNavigatorUi && session.shouldHideReadinessProgress
    ? session.journeyStationMarkers.filter((marker) => marker.phase === 'regulation')
    : session.journeyStationMarkers
  const historyOnlyLogs = visibleLogs.filter((log) => log.status === 'completed')
  const readinessParentCodes = deriveEnrolleeParentCodes(selectedEnrollee)
  const completedParentCodes = selectedEnrollee?.completedParentCodes || []
  const showRoutePlanningQuickAction = isNavigatorUi ? session.isRegulationCleared : false
  const nextSuggestedPhase = getNextSuggestedPhase(session.selectedLogs, session.isRegulationCleared)
  const hasEnteredRenewalStage = Boolean(
    (selectedEnrollee?.activeZCodeDetails.length &&
      selectedEnrollee.activeZCodeDetails.every((detail) => detail.isResolved)) ||
      session.selectedLogs.some((log) => log.phase === 'renewal') ||
      nextSuggestedPhase === 'renewal'
  )
  const highlightedStationName = session.isRoutePlanningOpen
    ? session.routeCandidates.find((candidate) => candidate.stationId === session.selectedRouteCandidateId)?.stationName ||
      session.selectedRouteAssignment?.stationName ||
      null
    : session.selectedRouteAssignment?.stationName || null

  if (isNavigatorEnrolleeMenu && navigatorEnrolleeView === 'add') {
    return (
      <div
        className="flex min-h-[282px] flex-wrap items-start gap-x-4 gap-y-5 border-b pb-[12px]"
        style={{ borderColor: '#ffffff55', borderBottomWidth: '2px' }}
      >
        <div className="w-full">
          <NavigatorEnrollmentAssignmentsPanel
            rows={assignmentBoardRows}
            isLoading={session.viewerCanAccessAssignmentBoard && session.isLoadingNavigatorEnrollmentAssignments}
            error={assignmentBoardError}
            assigningEnrollmentId={session.assigningNavigatorEnrollmentId}
            canViewNavigatorAssignmentNames={session.viewerCanViewNavigatorAssignmentNames}
            canToggleAssignments={canClaimPickup}
            canOpenReferralComposer={isNavigatorUi && session.viewerCanAddAssignmentBoardReferral}
            onOpenReferralComposer={() => session.setIsNavigatorAssignmentReferralOpen(true)}
            onToggleAssignment={session.assignNavigatorEnrollmentToSelf}
          />
        </div>
      </div>
    )
  }

  if (isNavigatorEnrolleeMenu && !selectedEnrollee) {
    return (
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
    )
  }

  if (!selectedEnrollee) {
    return (
      <div
        className="flex min-h-[282px] flex-wrap items-start gap-x-4 gap-y-5 border-b pb-[12px]"
        style={{ borderColor: '#ffffff55', borderBottomWidth: '2px' }}
      >
        <div className="atlas-surface-panel w-full px-5 py-5 text-white">
          <small className="atlas-overline block text-[#bcbcbc]">roster</small>
          <div className="atlas-h4 mt-2 text-[18px] font-medium">No enrollee is on this roster yet.</div>
        </div>
      </div>
    )
  }

  return (
    <>
      <div
        className="flex min-h-[282px] flex-wrap items-start gap-x-4 gap-y-5 border-b pb-[12px] lg:gap-x-8 xl:gap-x-12"
        style={{ borderColor: '#ffffff55', borderBottomWidth: '2px' }}
      >
        <div className="min-w-0 flex-1 basis-[520px]">
          <ProfilePanel
            enrollee={selectedEnrollee}
            isUploadingAvatar={session.isUploadingProfileImage}
            avatarUploadError={session.profileImageUploadError}
            onReplaceAvatar={session.hasPermission('enrollee_profile.write') ? session.replaceSelectedEnrolleeProfileImage : undefined}
            onSelectZCode={(selection) =>
              session.setResolutionOverlayState({
                source: 'page-zcode',
                candidate: null,
                filterParentCode: selection.parentCode,
                filterChildCodes: selection.childCodes
              })
            }
            enrollmentStartLabel={
              session.hasSavedIntake && session.selectedIntake
                ? formatDateLabel(session.selectedIntake.enrollmentStartIso)
                : 'not recorded'
            }
            onOpenBurdenSurvey={
              isNavigatorUi || isSupervisorTier(session.viewerRole)
                ? () => {
                    session.setSelectedEnrolleeId(selectedEnrollee.id)
                    session.setEnrolleeSurveyTargetId(selectedEnrollee.id)
                  }
                : undefined
            }
            burdenSurveyLabel={isSupervisorTier(session.viewerRole) ? 'review z-codes' : 'update z-codes'}
            onOpenReferralPortal={
              isNavigatorUi && session.activeMenu.trim().toLowerCase() === 'my station'
                ? () => session.setIsReferralPortalOpen(true)
                : undefined
            }
          />
        </div>
        <div className="flex w-full justify-center md:ml-auto md:w-auto md:flex-none md:justify-end md:pr-5 md:pl-2 lg:pr-8">
          <React.Suspense fallback={<div className="text-[13px] text-[#c7c7c7]">Loading load chart…</div>}>
            <RadialLoadChart load={session.selectedLoad} onClick={() => session.setIsLoadTableOpen(true)} />
          </React.Suspense>
        </div>
      </div>
      {!session.timelineConfig ? null : (
        <>
          <div className="hidden min-h-[220px] flex-1 items-start md:flex">
            <StripMapTimeline
              events={historyOnlyLogs}
              timelineConfig={session.timelineConfig}
              completedParentCodes={completedParentCodes}
              resolvedZCodeMarkers={session.resolvedZCodeStripMarkers}
              stationMarkers={visibleJourneyStationMarkers}
              highlightedStationName={highlightedStationName}
              showRoutePlanningQuickAction={showRoutePlanningQuickAction}
              onRoutePlanningClick={() => {
                session.setActiveMenu('route planning')
                session.setIsRoutePlanningOpen(true)
              }}
              onRegulationTestsClick={() => {
                session.setAssessmentInitialTestType('mh_sca')
                session.setIsRegulationTestsOpen(true)
              }}
              onRenewalTestsClick={
                hasEnteredRenewalStage
                  ? () => {
                      session.setAssessmentInitialTestType('ipf')
                      session.setIsRegulationTestsOpen(true)
                    }
                  : undefined
              }
              onEventDelete={session.deleteRouteLog}
              onEventPositionChange={session.updateRouteLogTimelinePosition}
              onEventDateChange={session.updateRouteLogDate}
              onStartDateChange={session.updateTimelineStartDate}
              onExtendPhaseDuration={session.updateTimelinePhaseDuration}
              onTimelineConfigChange={session.updateTimelineConfig}
            />
          </div>
          <div className="flex min-h-[220px] flex-1 items-start md:hidden">
            <MobileRouteBoardPanel
              timelineConfig={session.timelineConfig}
              routeCandidates={session.isRegulationCleared ? session.routeCandidates : []}
              activeZCodeCount={selectedEnrollee.activeZCodeDetails.length || selectedEnrollee.zCodeTags.length || 0}
              headerParentCodes={readinessParentCodes}
              completedParentCodes={completedParentCodes}
              selectedCandidateId={session.selectedRouteCandidateId}
              assignedCandidateId={session.selectedRouteAssignment?.stationId || null}
              highlightedStationName={session.isRegulationCleared ? highlightedStationName : null}
              onSelectCandidate={session.setSelectedRouteCandidateId}
              onAssignCandidate={(candidate) => {
                if (!session.hasPermission('route_plan.write')) {
                  session.setSelectedRouteCandidateId(candidate.stationId)
                  return
                }
                session.saveRouteAssignment(candidate, getNextSuggestedPhase(session.selectedLogs, session.isRegulationCleared) as 'regulation' | 'readiness' | 'renewal')
                session.setSelectedRouteCandidateId(candidate.stationId)
              }}
              onDoneCandidate={(candidate) => {
                const filterChildCodes = Array.from(
                  new Set(
                    candidate.matchedParentSummaries
                      .flatMap((summary) => summary.matchedChildZCodes || [])
                      .map((code) => code.trim().toUpperCase())
                      .filter(Boolean)
                  )
                )
                session.setResolutionOverlayState({
                  source: 'route-board',
                  candidate,
                  filterChildCodes: filterChildCodes.length ? filterChildCodes : undefined
                })
              }}
              onSelectZCode={(selection) =>
                session.setResolutionOverlayState({
                  source: 'page-zcode',
                  candidate: null,
                  filterParentCode: selection.parentCode,
                  filterChildCodes: selection.childCodes
                })
              }
              showRoutePlanningQuickAction={showRoutePlanningQuickAction}
              isRegulationCleared={session.isRegulationCleared}
              regulationTestMarkers={session.regulationTestStripMarkers}
              onRoutePlanningClick={() => {
                if (!session.isRegulationCleared) {
                  session.setAssessmentInitialTestType('mh_sca')
                  session.setIsRegulationTestsOpen(true)
                  return
                }
                session.setActiveMenu('route planning')
                session.setIsRoutePlanningOpen(true)
              }}
              onRegulationTestsClick={() => {
                session.setAssessmentInitialTestType('mh_sca')
                session.setIsRegulationTestsOpen(true)
              }}
              onRenewalTestsClick={
                hasEnteredRenewalStage
                  ? () => {
                      session.setAssessmentInitialTestType('ipf')
                      session.setIsRegulationTestsOpen(true)
                    }
                  : undefined
              }
              onStartDateChange={session.updateTimelineStartDate}
              onTimelineConfigChange={session.updateTimelineConfig}
              suggestedPhase={nextSuggestedPhase as 'regulation' | 'readiness' | 'renewal'}
            />
          </div>
          <ContextPanels
            role={session.viewerRole}
            activeMenu={session.activeMenu}
            enrollmentRequests={session.enrollmentRequests}
            countyHeatmap={session.countyHeatmap}
            canViewHeatmap={session.hasPermission('heatmap.view')}
            canToggleHeatmap={session.hasPermission('heatmap.toggle')}
            supervisorNavigatorCompetency={session.supervisorNavigatorCompetency}
            supervisorNavigatorDirectory={session.supervisorNavigatorDirectory}
            onToggleSupervisorManagedNavigator={session.toggleSupervisorManagedNavigator}
            isSavingAccessMatrix={session.isSavingAccessMatrix}
          />
        </>
      )}
    </>
  )
}

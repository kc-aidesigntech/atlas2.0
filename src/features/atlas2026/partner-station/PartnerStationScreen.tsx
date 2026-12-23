/**
 * Partner / navigator My Station screen. Prints the station profile and load
 * chart from the workspace session.
 */
import React from 'react'
import { useWorkspaceSession } from '@/features/atlas2026/shell/WorkspaceSession'

const PartnerStationProfilePanel = React.lazy(
  () => import('@/features/atlas2026/singlepane/components/PartnerStationProfilePanel')
)
const RadialLoadChart = React.lazy(() => import('@/features/atlas2026/singlepane/components/RadialLoadChart'))
const StripMapTimeline = React.lazy(() => import('@/features/atlas2026/singlepane/components/StripMapTimeline'))
const VerticalStripMapTimeline = React.lazy(
  () => import('@/features/atlas2026/singlepane/components/VerticalStripMapTimeline')
)
const ContextPanels = React.lazy(() => import('@/features/atlas2026/singlepane/components/ContextPanels'))

export default function PartnerStationScreen() {
  const session = useWorkspaceSession()
  const partnerContactName = (() => {
    const firstName = session.partnerStationProfile?.primaryContactFirstName?.trim() || ''
    const lastName = session.partnerStationProfile?.primaryContactLastName?.trim() || ''
    const combined = `${firstName} ${lastName}`.trim()
    return combined || session.accountSettings.fullName || 'not configured'
  })()
  const partnerUnresolvedCodes = (session.selectedEnrollee?.activeZCodeDetails || [])
    .filter((detail) => !detail.isResolved)
    .map((detail) => detail.zCode)
    .slice(0, 8)
  const historyOnlyLogs = session.selectedLogs.filter((log) => log.status === 'completed')
  const completedParentCodes = session.selectedEnrollee?.completedParentCodes || []

  return (
    <>
      <div
        className="grid min-h-[282px] grid-cols-1 items-start gap-x-4 gap-y-5 border-b pb-[12px] lg:grid-cols-[minmax(0,1fr)_auto] lg:gap-x-10 lg:gap-y-4 xl:gap-x-14 2xl:gap-x-20"
        style={{ borderColor: '#ffffff55', borderBottomWidth: '2px' }}
      >
        <PartnerStationProfilePanel
          accountSettings={session.accountSettings}
          partnerStationProfile={session.partnerStationProfile}
          partnerContactName={partnerContactName}
          partnerUnresolvedCodes={partnerUnresolvedCodes}
          specialtyGroups={session.partnerStationSpecialties}
          onSelectSpecialty={session.setSelectedPartnerSpecialtyGroup}
          isUploadingAvatar={session.isUploadingAccountProfileImage}
          avatarUploadError={session.accountProfileImageUploadError}
          onReplaceAvatar={session.remoteSession ? undefined : session.replaceAccountProfileImage}
        />
        <div className="flex w-full justify-center justify-self-center lg:w-auto lg:justify-self-end lg:justify-end md:-mr-1 lg:-mr-3 xl:-mr-6 2xl:-mr-10">
          <React.Suspense fallback={<div className="text-[13px] text-[#c7c7c7]">Loading load chart…</div>}>
            <RadialLoadChart
              load={session.selectedLoad}
              onClick={() => session.setIsLoadTableOpen(true)}
              size="large"
            />
          </React.Suspense>
        </div>
      </div>
      {session.timelineConfig ? (
        <>
          <div className="hidden min-h-[220px] flex-1 items-start md:flex">
            <StripMapTimeline
              events={historyOnlyLogs}
              timelineConfig={session.timelineConfig}
              completedParentCodes={completedParentCodes}
              resolvedZCodeMarkers={session.resolvedZCodeStripMarkers}
              stationMarkers={session.journeyStationMarkers}
              highlightedStationName={session.selectedRouteAssignment?.stationName || null}
              isPartnerAggregateView
              partnerAggregateReferredDots={session.partnerStripReferredDots}
              partnerAggregateActiveDots={session.partnerStripActiveDots}
              onPartnerHistoryClick={() => session.setIsPartnerHistoryOpen(true)}
              onOpenPartnerAggregateRecord={(enrolleeId) => {
                session.setSelectedEnrolleeId(enrolleeId)
                session.setEnrolleeSurveyTargetId(enrolleeId)
              }}
              onRenewalTestsClick={() => session.setIsPartnerHistoryOpen(true)}
              onEventDelete={session.deleteRouteLog}
              onEventPositionChange={session.updateRouteLogTimelinePosition}
              onEventDateChange={session.updateRouteLogDate}
              onStartDateChange={session.updateTimelineStartDate}
            />
          </div>
          <div className="flex min-h-[220px] flex-1 items-start md:hidden">
            <VerticalStripMapTimeline
              events={historyOnlyLogs}
              timelineConfig={session.timelineConfig}
              completedParentCodes={completedParentCodes}
              resolvedZCodeMarkers={session.resolvedZCodeStripMarkers}
              stationMarkers={session.journeyStationMarkers}
              highlightedStationName={session.selectedRouteAssignment?.stationName || null}
              isPartnerAggregateView
              partnerAggregateReferredDots={session.partnerStripReferredDots}
              partnerAggregateActiveDots={session.partnerStripActiveDots}
              onPartnerHistoryClick={() => session.setIsPartnerHistoryOpen(true)}
              onRenewalTestsClick={() => session.setIsPartnerHistoryOpen(true)}
              onEventDelete={session.deleteRouteLog}
              onEventDateChange={session.updateRouteLogDate}
              onStartDateChange={session.updateTimelineStartDate}
            />
          </div>
        </>
      ) : (
        <div className="mt-3 rounded-[18px] border px-4 py-3 text-[13px]" style={{ borderColor: '#ffffff28', color: '#c7c7c7' }}>
          Timeline configuration is not available yet.
        </div>
      )}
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
  )
}

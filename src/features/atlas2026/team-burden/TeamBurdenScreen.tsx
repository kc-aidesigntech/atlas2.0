/**
 * Supervisor team-burden screen. Reads roster, logs, and directory rows from
 * the workspace session and prints the existing team-burden panel.
 */
import React from 'react'
import { useWorkspaceSession } from '@/features/atlas2026/shell/WorkspaceSession'

const SupervisorTeamBurdenPanel = React.lazy(
  () => import('@/features/atlas2026/singlepane/components/SupervisorTeamBurdenPanel')
)
const StripMapTimeline = React.lazy(() => import('@/features/atlas2026/singlepane/components/StripMapTimeline'))
const VerticalStripMapTimeline = React.lazy(
  () => import('@/features/atlas2026/singlepane/components/VerticalStripMapTimeline')
)

export default function TeamBurdenScreen() {
  const { supervisorTeamBurden } = useWorkspaceSession()
  return (
    <>
      <SupervisorTeamBurdenPanel
        navigators={supervisorTeamBurden.navigators}
        enrolleeCount={supervisorTeamBurden.enrollees.length}
        entryCount={supervisorTeamBurden.logs.length + supervisorTeamBurden.resolvedZCodeMarkers.length}
      />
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
  )
}

/**
 * Leads screen. Loads the leads panel and reads the focused lead from the
 * workspace session.
 */
import React from 'react'
import { useWorkspaceSession } from '@/features/atlas2026/shell/WorkspaceSession'

const LeadsPanel = React.lazy(() => import('@/features/atlas2026/leads/LeadsPanel'))

export default function LeadsScreen() {
  const { hasPermission, focusLeadId, refreshAssignmentParityViews } = useWorkspaceSession()
  return (
    <LeadsPanel
      canEngageLeads={hasPermission('leads.engage')}
      focusLeadId={focusLeadId}
      onLeadAdmitted={() => {
        void refreshAssignmentParityViews()
      }}
    />
  )
}

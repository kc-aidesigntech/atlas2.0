/**
 * Coordinator admin screen. Wraps the existing admin control panel and reads
 * registry, matrix, and survey history from the workspace session.
 */
import React from 'react'
import { useSupabaseAuth } from '@/auth/SupabaseAuthProvider'
import { useWorkspaceSession } from '@/features/atlas2026/shell/WorkspaceSession'
import { isSystemAdmin, normalizeRoleKey } from '@/features/atlas2026/singlepane/domain/roles'

const AdminDataControlPanel = React.lazy(() => import('@/features/atlas2026/admin/AdminDataControlPanel'))

export default function AdminScreen() {
  const { session } = useSupabaseAuth()
  const workspace = useWorkspaceSession()
  const canManageSystemSettings = Boolean(
    session &&
      !workspace.remoteSession?.isActive &&
      (isSystemAdmin(normalizeRoleKey(session.user.app_metadata?.atlas_role)) ||
        (workspace.viewerTier?.tierStatus === 'active' && isSystemAdmin(workspace.viewerTier.tierKey)))
  )

  if (!workspace.viewerCanAccessAdminRegistryCards) {
    return (
      <div className="atlas-surface-panel w-full px-5 py-5 text-white">
        <small className="atlas-overline block text-[#bcbcbc]">administrator controls</small>
        <div className="atlas-h4 mt-2 text-[18px] font-medium">Admin registry tools are blocked by policy.</div>
      </div>
    )
  }

  return (
    <div className="flex min-h-[220px] flex-1 items-start pt-1">
      <div className="w-full space-y-4">
        <AdminDataControlPanel
          key={session?.user.id ?? 'offline'}
          canManageSystemSettings={canManageSystemSettings}
          metrics={workspace.adminMetrics}
          zCodeDomainSurveyHistorySummary={workspace.zCodeDomainSurveyHistorySummary}
          isLoadingZCodeDomainSurveyHistorySummary={workspace.isLoadingZCodeDomainSurveyHistorySummary}
          isSavingZCodeDomainSurveyNullification={workspace.isSavingZCodeDomainSurveyNullification}
          zCodeDomainSurveyHistoryError={workspace.zCodeDomainSurveyHistoryError}
          deletableServiceCapacitySubmissions={workspace.adminDeletableServiceCapacitySubmissions}
          isLoadingDeletableServiceCapacitySubmissions={workspace.isLoadingAdminDeletableServiceCapacitySubmissions}
          deletingServiceCapacitySubmissionId={workspace.deletingAdminServiceCapacitySubmissionId}
          serviceCapacityDeletionError={workspace.adminServiceCapacityDeletionError}
          enrollees={workspace.rosterEnrollees}
          intakeFormsByEnrolleeId={workspace.intakeFormsByEnrolleeId}
          selectedEnrollee={workspace.selectedEnrollee}
          accountSettings={workspace.accountSettings}
          enrollmentRequests={workspace.enrollmentRequests}
          supervisorNavigatorCompetency={workspace.supervisorNavigatorCompetency}
          navigatorProgramState={workspace.navigatorProgramState}
          navigatorIntervalDueItems={workspace.navigatorIntervalDueItems}
          regulationReviewSettings={workspace.regulationReviewSettings}
          regulationReviewDueItems={workspace.regulationReviewDueItems}
          regulationReviewError={workspace.regulationReviewError}
          onSaveRegulationReviewSettings={workspace.saveRegulationReviewSettings}
          accessMatrixDataset={workspace.accessMatrixDataset}
          registry={workspace.adminPortalRegistry}
          isSavingRegistry={workspace.isSavingAdminPortalRegistry}
          registryError={workspace.adminPortalRegistryError}
          onSaveRegistry={workspace.saveAdminPortalRegistry}
          onSetZCodeDomainSurveyAnswerNullification={workspace.setZCodeDomainSurveyAnswerNullification}
          onDeleteServiceCapacitySubmission={workspace.deleteAdminServiceCapacitySubmission}
          requestedDomainSurveyZCode={workspace.requestedAdminDomainSurveyZCode}
          onAcknowledgeRequestedDomainSurveyZCode={() => workspace.setRequestedAdminDomainSurveyZCode(null)}
          onSaveEnrollmentNavigators={workspace.saveAccessMatrixEnrollmentNavigators}
          onSaveAccessMatrixPersonRoles={workspace.saveAccessMatrixPersonRoles}
          onSaveAccessMatrixPersonTier={workspace.saveAccessMatrixPersonTier}
          onMarkAccessMatrixPersonTierAlum={workspace.markAccessMatrixPersonTierAlum}
          onSaveAccessMatrixPersonLucidEmployee={workspace.saveAccessMatrixPersonLucidEmployee}
          onSaveAccessMatrixPersonDesignation={workspace.saveAccessMatrixPersonDesignation}
          onSaveAccessMatrixSupervisorAssignments={workspace.saveAccessMatrixSupervisorAssignments}
          onSaveAccessMatrixPartnerPrimaryContacts={workspace.saveAccessMatrixPartnerPrimaryContacts}
          accessMatrixError={workspace.accessMatrixError}
          isSavingAccessMatrix={workspace.isSavingAccessMatrix}
          remoteSession={workspace.remoteSession}
          partnerTroubleshootingGrants={workspace.partnerTroubleshootingGrants}
          onStartTroubleshooting={workspace.startTroubleshootingSession}
          onStopTroubleshooting={workspace.stopTroubleshootingSession}
          onSaveIntervalAssessmentRule={workspace.saveIntervalAssessmentRule}
          onSaveIntake={workspace.saveEnrolleeIntake}
          onOverrideEnrolleeZCodes={workspace.overrideEnrolleeZCodes}
          onScribeMenuChanged={workspace.applyScribeMenuVisibility}
        />
      </div>
    </div>
  )
}

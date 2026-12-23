/**
 * My Wallet screen. Reads the workspace session and renders the wallet panel.
 * Lead jumps go through `openScreen` so the shell does not build wallet props.
 */
import React from 'react'
import { useWorkspaceSession } from '@/features/atlas2026/shell/WorkspaceSession'
import { isNavigatorExperience } from '@/features/atlas2026/singlepane/domain/roles'
import { loadWalletAssignedEnrollees } from '@/features/atlas2026/singlepane/data-access/singlePaneBootstrapRepository'
import type { EnrolleeProfile } from '@/features/atlas2026/shared/contracts'

const MyWalletPanel = React.lazy(() => import('@/features/atlas2026/wallet/MyWalletPanel'))

export default function WalletScreen() {
  const session = useWorkspaceSession()
  const {
    viewerRole,
    viewerTier,
    hasPermission,
    accountSettings,
    isUploadingAccountProfileImage,
    accountProfileImageUploadError,
    remoteSession,
    replaceAccountProfileImage,
    currentNavigatorName,
    navigatorAggregateLoad,
    enrollees,
    navigatorEnrollmentAssignments,
    navigatorEnrollmentAssignmentsError,
    viewerCanAccessAssignmentBoard,
    isLoadingNavigatorEnrollmentAssignments,
    assigningNavigatorEnrollmentId,
    viewerCanViewNavigatorAssignmentNames,
    viewerCanUseAssignmentActions,
    viewerCanAddAssignmentBoardReferral,
    navigatorAssignedCompetencySummary,
    navigatorIpsccCompetencyAggregates,
    navigatorIpsccEnrolleeFeedbackPrivacy,
    navigatorSelfAwarenessCorrelationRows,
    navigatorSelfAwarenessSummary,
    navigatorIpsSelfAssessments,
    navigatorSupervisorIpsAssessments,
    navigatorCreateSessions,
    navigatorCreateReflection,
    navigatorSupervisionSessions,
    navigatorIntervalDueItems,
    regulationReviewDueItems,
    navigatorProgramError,
    assignNavigatorEnrollmentToSelf,
    saveNavigatorIpsSelfAssessment,
    saveNavigatorIpsccEncounterSubmission,
    saveNavigatorCreateSession,
    saveSupervisionSession,
    navigatorIpsccEncounterSubmissions,
    currentSupervisorName,
    supervisorNavigatorDirectory,
    supervisorNavigatorCompetency,
    allSupervisorIpsAssessments,
    supervisorManagedCreateReflections,
    toggleSupervisorManagedNavigator,
    isSavingAccessMatrix,
    saveSupervisorIpsAssessment,
    saveSupervisorCreateReflectionOverride,
    restoreSupervisorCreateReflectionGenerated,
    openScreen,
    setIsLoadTableOpen,
    setSelectedEnrolleeId,
    setEnrolleeSurveyTargetId,
    setAssessmentInitialTestType,
    setIsRegulationTestsOpen,
    setIsNavigatorAssignmentReferralOpen,
    setActiveMenu
  } = session

  const [walletEnrollees, setWalletEnrollees] = React.useState<EnrolleeProfile[]>(enrollees)
  React.useEffect(() => {
    if (enrollees.length) {
      setWalletEnrollees(enrollees)
      return
    }
    if (!hasPermission('enrollee_profile.write') && !hasPermission('wallet.access')) return
    let cancelled = false
    void loadWalletAssignedEnrollees(viewerRole).then((rows) => {
      if (!cancelled) setWalletEnrollees(rows)
    })
    return () => {
      cancelled = true
    }
  }, [enrollees, hasPermission, viewerRole])

  const isNavigatorUi = isNavigatorExperience(viewerRole)
  const canClaimPickup = viewerCanUseAssignmentActions && hasPermission('pickup.claim')
  const assignmentBoardRows = viewerCanAccessAssignmentBoard ? navigatorEnrollmentAssignments : []
  const assignmentBoardError = viewerCanAccessAssignmentBoard
    ? navigatorEnrollmentAssignmentsError
    : 'Assignment board is hidden by administrator policy.'

  return (
    <MyWalletPanel
      viewerRole={viewerRole}
      viewerTier={viewerTier}
      hasPermission={hasPermission}
      accountSettings={accountSettings}
      displayName={accountSettings.fullName.trim() || 'wallet holder'}
      isUploadingAvatar={isUploadingAccountProfileImage}
      avatarUploadError={accountProfileImageUploadError}
      onReplaceAvatar={remoteSession ? undefined : replaceAccountProfileImage}
      navigator={{
        currentNavigatorName,
        aggregateLoad: navigatorAggregateLoad,
        assignedEnrollees: walletEnrollees,
        navigatorEnrollmentAssignments: assignmentBoardRows,
        navigatorEnrollmentAssignmentsError: assignmentBoardError,
        isLoadingNavigatorEnrollmentAssignments: viewerCanAccessAssignmentBoard && isLoadingNavigatorEnrollmentAssignments,
        assigningEnrollmentId: assigningNavigatorEnrollmentId,
        canViewNavigatorAssignmentNames: viewerCanViewNavigatorAssignmentNames,
        canToggleAssignmentActions: canClaimPickup,
        canOpenAssignmentBoardReferral: isNavigatorUi && viewerCanAddAssignmentBoardReferral,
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
        onOpenEnrolleeSurvey: (enrolleeId) => {
          setSelectedEnrolleeId(enrolleeId)
          setEnrolleeSurveyTargetId(enrolleeId)
        },
        onOpenRegulationReview: (enrolleeId, missingInstruments) => {
          const nextTestType = missingInstruments?.includes('mh_sca')
            ? 'mh_sca'
            : missingInstruments?.includes('svs')
              ? 'svs'
              : 'mh_sca'
          if (enrolleeId) setSelectedEnrolleeId(enrolleeId)
          setAssessmentInitialTestType(nextTestType)
          setIsRegulationTestsOpen(true)
        },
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
      onOpenLead={(leadId) => openScreen('leads', { leadId })}
      onOpenLeads={() => openScreen('leads', { leadId: null })}
    />
  )
}

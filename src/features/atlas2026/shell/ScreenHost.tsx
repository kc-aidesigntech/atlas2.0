/**
 * Looks up the open menu in the screen registry and renders that screen.
 * External menus (warm line, scribe, fleet) stay on the shell because they
 * leave the workspace.
 */
import React from 'react'
import { useWorkspaceSession } from '@/features/atlas2026/shell/WorkspaceSession'
import { isTierFeatureScreenId, workspaceScreenByMenu } from '@/features/atlas2026/shell/screenRegistry'
import { isAdministratorExperience, isNavigatorExperience, isSupervisorTier } from '@/features/atlas2026/singlepane/domain/roles'

const WalletScreen = React.lazy(() => import('@/features/atlas2026/wallet/WalletScreen'))
const TeamBurdenScreen = React.lazy(() => import('@/features/atlas2026/team-burden/TeamBurdenScreen'))
const ReferralScreen = React.lazy(() => import('@/features/atlas2026/referral/ReferralScreen'))
const PartnerStationScreen = React.lazy(() => import('@/features/atlas2026/partner-station/PartnerStationScreen'))
const AdminScreen = React.lazy(() => import('@/features/atlas2026/admin/AdminScreen'))
const EnrolleeJourneyScreen = React.lazy(() => import('@/features/atlas2026/enrollee-journey/EnrolleeJourneyScreen'))
const LeadsScreen = React.lazy(() => import('@/features/atlas2026/leads/LeadsScreen'))
const TierFeatureScreen = React.lazy(
  () => import('@/features/atlas2026/singlepane/components/tierFeaturePanels/TierFeatureScreen')
)

export default function ScreenHost({ navigatorEnrolleeView }: { navigatorEnrolleeView: 'my' | 'add' }) {
  const session = useWorkspaceSession()
  const screen = workspaceScreenByMenu(session.activeMenu)
  const isPartnerRole = session.viewerRole === 'partner'
  const isNavigatorMyStation = isNavigatorExperience(session.viewerRole) && session.activeMenu.trim().toLowerCase() === 'my station'
  const isPartnerStationView = isPartnerRole || isNavigatorMyStation

  if (screen?.kind === 'wallet' && !isPartnerRole) {
    return <WalletScreen />
  }
  if (screen?.kind === 'team-burden' && isSupervisorTier(session.viewerRole)) {
    return <TeamBurdenScreen />
  }
  if ((screen?.kind === 'referral' || session.activeMenu === 'refer' || session.activeMenu === 'referral portal') && isPartnerRole) {
    return <ReferralScreen />
  }
  if (screen?.kind === 'partner-station' || isPartnerStationView) {
    if (isPartnerRole && (session.activeMenu === 'referral portal' || session.activeMenu === 'refer')) {
      return <ReferralScreen />
    }
    if (session.activeMenu === 'service capacity' && session.remoteSession?.isActive) {
      return (
        <div className="rounded-[24px] border px-5 py-5 text-white" style={{ borderColor: '#ffffff30' }}>
          <small className="block text-[12px] uppercase tracking-[0.14em] text-[#bcbcbc]">service capacity</small>
          <div className="mt-2 text-[18px] font-medium">Partner service-capacity troubleshooting view</div>
          <small className="mt-2 block text-[12px] text-[#bcbcbc]">
            The standalone survey flow stays outside the single-pane shell, so remote-view keeps this section
            in-place rather than navigating away from the active troubleshooting session.
          </small>
        </div>
      )
    }
    return <PartnerStationScreen />
  }
  if (screen?.kind === 'admin' && isAdministratorExperience(session.viewerRole)) {
    return <AdminScreen />
  }
  if (!isPartnerRole && session.activeMenu === 'leads') {
    return <LeadsScreen />
  }
  if (!isPartnerRole && isTierFeatureScreenId(session.activeMenu)) {
    return (
      <TierFeatureScreen
        screenId={session.activeMenu}
        hasPermission={session.hasPermission}
        onOpenAdminScreen={isAdministratorExperience(session.viewerRole) ? () => session.setActiveMenu('system operations') : undefined}
        focusLeadId={session.focusLeadId}
        onLeadAdmitted={() => {
          void session.refreshAssignmentParityViews()
        }}
      />
    )
  }
  return <EnrolleeJourneyScreen navigatorEnrolleeView={navigatorEnrolleeView} />
}

/**
 * Partner referral screen. Staff referral stays an overlay on the shell; this
 * screen is the partner `referral portal` / `refer` page.
 */
import React from 'react'
import { useWorkspaceSession } from '@/features/atlas2026/shell/WorkspaceSession'

const PartnerReferralWorkflowPanel = React.lazy(
  () => import('@/features/atlas2026/singlepane/components/PartnerReferralWorkflowPanel')
)

export default function ReferralScreen() {
  const { accountSettings, partnerStationProfile, pickupQueue, submitPartnerReferral } = useWorkspaceSession()
  return (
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
  )
}

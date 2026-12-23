import React from 'react'
import type { AtlasPermissionKey } from '@/features/atlas2026/shared/tiers'
import {
  TIER_FEATURE_SCREEN_IDS,
  isTierFeatureScreenId,
  type TierFeatureScreenId
} from '@/features/atlas2026/singlepane/components/tierFeaturePanels/tierFeatureScreenIds'

export { TIER_FEATURE_SCREEN_IDS, isTierFeatureScreenId }
export type { TierFeatureScreenId }

const CohortsPanel = React.lazy(() => import('@/features/atlas2026/cohorts/CohortsPanel'))
const CompetencyCardsPanel = React.lazy(() => import('@/features/atlas2026/competency-cards/CompetencyCardsPanel'))
const LeadsPanel = React.lazy(() => import('@/features/atlas2026/leads/LeadsPanel'))
const PartnersPanel = React.lazy(() => import('@/features/atlas2026/partner-station/PartnersPanel'))
const RespiteShiftsPanel = React.lazy(() => import('@/features/atlas2026/respite/RespiteShiftsPanel'))
const SecondmentSchedulePanel = React.lazy(() => import('@/features/atlas2026/secondment/SecondmentSchedulePanel'))
const SponsorshipsPanel = React.lazy(() => import('@/features/atlas2026/sponsorships/SponsorshipsPanel'))

interface TierFeatureScreenProps {
  screenId: TierFeatureScreenId
  hasPermission: (key: AtlasPermissionKey) => boolean
  /** Opens the admin screen; the partners panel uses it to reach the Organizations section. */
  onOpenAdminScreen?: () => void
  /** The lead the task pad opened. The leads panel shows that row. */
  focusLeadId?: string | null
  /** Reloads assigned enrollees after a lead is admitted. */
  onLeadAdmitted?: () => void
}

/**
 * Picks the panel for a tier feature screen. Each panel receives the
 * permission booleans it gates on; `hasPermission` already passes every key
 * for a system administrator.
 */
export default function TierFeatureScreen({
  screenId,
  hasPermission,
  onOpenAdminScreen,
  focusLeadId = null,
  onLeadAdmitted
}: TierFeatureScreenProps) {
  switch (screenId) {
    case 'leads':
      return <LeadsPanel canEngageLeads={hasPermission('leads.engage')} focusLeadId={focusLeadId} onLeadAdmitted={onLeadAdmitted} />
    case 'respite shifts':
      return <RespiteShiftsPanel canTakeShifts={hasPermission('respite_shifts.take')} />
    case 'secondment schedule':
      return <SecondmentSchedulePanel canViewSchedule={hasPermission('secondment_schedule.view')} />
    case 'partners':
      return (
        <PartnersPanel
          canWritePartnerProfile={hasPermission('partner_profile.write')}
          canWritePartnerMilestones={hasPermission('partner_milestones.write')}
          onOpenAdminOrganizations={onOpenAdminScreen}
        />
      )
    case 'cohorts':
      return <CohortsPanel canManageCohorts={hasPermission('supervision.give')} />
    case 'sponsorships':
      return (
        <SponsorshipsPanel
          canGiveSponsorship={hasPermission('sponsorship.give')}
          canReceiveSponsorship={hasPermission('sponsorship.receive')}
        />
      )
    case 'competency cards':
      return <CompetencyCardsPanel canIssueCards={hasPermission('supervision.give')} />
    default: {
      const exhaustive: never = screenId
      return exhaustive
    }
  }
}

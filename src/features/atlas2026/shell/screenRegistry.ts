/**
 * Canonical workspace screen registry. Each menu the shell can open has one
 * path, one set of data needs, and one lazy screen import. SQL
 * `atlas.app_role_navigation` remains the live menu source; this table only
 * says which screen a stored menu label opens.
 */
import type { ComponentType } from 'react'

export type WorkspaceDataNeed =
  | 'session'
  | 'wallet'
  | 'enrollee-strip'
  | 'team-burden'
  | 'partner-station'
  | 'service-capacity'
  | 'admin'
  | 'referral'

export type WorkspaceScreenKind =
  | 'wallet'
  | 'enrollee-journey'
  | 'referral'
  | 'partner-station'
  | 'service-capacity'
  | 'team-burden'
  | 'admin'
  | 'tier-feature'
  | 'external'

export interface WorkspaceScreenDefinition {
  menu: string
  path: string
  aliases: string[]
  dataNeeds: WorkspaceDataNeed[]
  kind: WorkspaceScreenKind
  load: (() => Promise<{ default: ComponentType<Record<string, unknown>> }>) | null
}

const loadWalletScreen = () => import('@/features/atlas2026/wallet/WalletScreen')
const loadEnrolleeJourneyScreen = () => import('@/features/atlas2026/enrollee-journey/EnrolleeJourneyScreen')
const loadReferralScreen = () => import('@/features/atlas2026/referral/ReferralScreen')
const loadPartnerStationScreen = () => import('@/features/atlas2026/partner-station/PartnerStationScreen')
const loadTeamBurdenScreen = () => import('@/features/atlas2026/team-burden/TeamBurdenScreen')
const loadAdminScreen = () => import('@/features/atlas2026/admin/AdminScreen')
const loadLeadsScreen = () => import('@/features/atlas2026/leads/LeadsScreen')
const loadTierFeatureScreen = () => import('@/features/atlas2026/singlepane/components/tierFeaturePanels/TierFeatureScreen')

export const WORKSPACE_SCREENS: WorkspaceScreenDefinition[] = [
  {
    menu: 'my wallet',
    path: 'my-wallet',
    aliases: [
      'requests to enroll',
      'my profile',
      'assigned navigators',
      'navigator assessments',
      'navigators',
      'assessments'
    ],
    dataNeeds: ['session', 'wallet'],
    kind: 'wallet',
    load: loadWalletScreen
  },
  {
    menu: 'enrollees',
    path: 'enrollees',
    aliases: ['pickup'],
    dataNeeds: ['session', 'enrollee-strip'],
    kind: 'enrollee-journey',
    load: loadEnrolleeJourneyScreen
  },
  {
    menu: 'assigned enrollees',
    path: 'assigned-enrollees',
    aliases: [],
    dataNeeds: ['session', 'enrollee-strip', 'admin'],
    kind: 'enrollee-journey',
    load: loadEnrolleeJourneyScreen
  },
  {
    menu: 'refer',
    path: 'refer',
    aliases: [],
    dataNeeds: ['session', 'referral'],
    kind: 'referral',
    load: loadReferralScreen
  },
  {
    menu: 'referral portal',
    path: 'referral-portal',
    aliases: [],
    dataNeeds: ['session', 'referral'],
    kind: 'referral',
    load: loadReferralScreen
  },
  {
    menu: 'my station',
    path: 'my-station',
    aliases: [],
    dataNeeds: ['session', 'partner-station'],
    kind: 'partner-station',
    load: loadPartnerStationScreen
  },
  {
    menu: 'service capacity',
    path: 'service-capacity',
    aliases: [],
    dataNeeds: ['session', 'service-capacity', 'partner-station'],
    kind: 'service-capacity',
    load: loadPartnerStationScreen
  },
  {
    menu: 'team burden',
    path: 'team-burden',
    aliases: [],
    dataNeeds: ['session', 'team-burden', 'enrollee-strip'],
    kind: 'team-burden',
    load: loadTeamBurdenScreen
  },
  {
    menu: 'system operations',
    path: 'system-operations',
    aliases: [],
    dataNeeds: ['session', 'admin'],
    kind: 'admin',
    load: loadAdminScreen
  },
  {
    menu: 'governance',
    path: 'governance',
    aliases: [],
    dataNeeds: ['session', 'admin'],
    kind: 'admin',
    load: loadAdminScreen
  },
  {
    menu: 'route planning',
    path: 'route-planning',
    aliases: [],
    dataNeeds: ['session', 'enrollee-strip'],
    kind: 'enrollee-journey',
    load: loadEnrolleeJourneyScreen
  },
  {
    menu: 'warm line',
    path: 'warm-line',
    aliases: [],
    dataNeeds: ['session'],
    kind: 'external',
    load: null
  },
  {
    menu: 'scribe',
    path: 'scribe',
    aliases: [],
    dataNeeds: ['session'],
    kind: 'external',
    load: null
  },
  {
    menu: 'fleet',
    path: 'fleet',
    aliases: [],
    dataNeeds: ['session'],
    kind: 'external',
    load: null
  },
  {
    menu: 'county commons',
    path: 'county-commons',
    aliases: ['heat map', 'county commons/heat map'],
    dataNeeds: ['session', 'admin'],
    kind: 'admin',
    load: loadAdminScreen
  },
  {
    menu: 'leads',
    path: 'leads',
    aliases: [],
    dataNeeds: ['session'],
    kind: 'tier-feature',
    load: loadLeadsScreen
  },
  {
    menu: 'respite shifts',
    path: 'respite-shifts',
    aliases: ['respite shift'],
    dataNeeds: ['session'],
    kind: 'tier-feature',
    load: loadTierFeatureScreen
  },
  {
    menu: 'secondment schedule',
    path: 'secondment-schedule',
    aliases: ['secondments'],
    dataNeeds: ['session', 'wallet'],
    kind: 'tier-feature',
    load: loadTierFeatureScreen
  },
  {
    menu: 'partners',
    path: 'partners',
    aliases: [],
    dataNeeds: ['session', 'admin'],
    kind: 'tier-feature',
    load: loadTierFeatureScreen
  },
  {
    menu: 'cohorts',
    path: 'cohorts',
    aliases: ['ips core cohorts'],
    dataNeeds: ['session', 'admin'],
    kind: 'tier-feature',
    load: loadTierFeatureScreen
  },
  {
    menu: 'sponsorships',
    path: 'sponsorships',
    aliases: [],
    dataNeeds: ['session', 'wallet'],
    kind: 'tier-feature',
    load: loadTierFeatureScreen
  },
  {
    menu: 'competency cards',
    path: 'competency-cards',
    aliases: ['competency card'],
    dataNeeds: ['session', 'wallet'],
    kind: 'tier-feature',
    load: loadTierFeatureScreen
  }
]

export const TIER_FEATURE_SCREEN_IDS = [
  'leads',
  'respite shifts',
  'secondment schedule',
  'partners',
  'cohorts',
  'sponsorships',
  'competency cards'
] as const

export type TierFeatureScreenId = (typeof TIER_FEATURE_SCREEN_IDS)[number]

/** Stored menu label (lower-cased) to the screen id the workspace switches on. */
export const TIER_MENU_SCREEN_IDS: Record<string, string> = Object.fromEntries(
  WORKSPACE_SCREENS.flatMap((screen) => [
    [screen.menu, screen.menu === 'referral portal' ? 'refer' : screen.menu === 'assigned enrollees' ? 'enrollees' : screen.menu],
    ...screen.aliases.map((alias) => [alias, screen.menu])
  ])
)

export function workspaceScreenByMenu(menu: string) {
  const normalized = menu.trim().toLowerCase()
  return (
    WORKSPACE_SCREENS.find((screen) => screen.menu === normalized) ||
    WORKSPACE_SCREENS.find((screen) => screen.aliases.includes(normalized)) ||
    null
  )
}

export function workspaceScreenByPath(path: string) {
  const normalized = path.trim().toLowerCase()
  return WORKSPACE_SCREENS.find((screen) => screen.path === normalized) || null
}

export function isTierFeatureScreenId(value: string): value is TierFeatureScreenId {
  return (TIER_FEATURE_SCREEN_IDS as readonly string[]).includes(value)
}

export function dataNeedsForMenu(menu: string): WorkspaceDataNeed[] {
  return workspaceScreenByMenu(menu)?.dataNeeds || ['session']
}

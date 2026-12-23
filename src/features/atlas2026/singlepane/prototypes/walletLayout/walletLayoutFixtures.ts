/**
 * Fixture data for the wallet layout prototype. Every person and task below
 * is invented. The page reads this module and sends no request.
 */
import type { AccountSettings, DomainLoad } from '@/features/atlas2026/shared/contracts'
import {
  DEFAULT_IPSCC_DOMAIN_CROSSWALK,
  type IpsccDomainStrainView
} from '@/features/atlas2026/wallet/domain/ipsccDomainStrain'
import { TIER_DEFINITIONS, type TierKey, type TierStanding } from '@/features/atlas2026/shared/tiers'
import type { WalletSponsee } from '@/features/atlas2026/wallet/domain/walletSponsees'
import type { WalletTaskCheck } from '@/features/atlas2026/wallet/domain/walletTaskChecks'
import type { WalletPerson, WalletTask } from '@/features/atlas2026/wallet/domain/walletTasks'

export const FIXTURE_DISPLAY_NAME = 'Alex Rivera'

/** The tiers the control strip can show the page as: one below Peer Navigator, and Peer Navigator. */
export const FIXTURE_VIEWER_TIERS: TierKey[] = ['t2b', 't3a']

export const FIXTURE_DEFAULT_VIEWER_TIER: TierKey = 't3a'

export function fixtureTierLabel(tierKey: TierKey): string {
  return TIER_DEFINITIONS[tierKey].identity
}

export function fixtureAccount(tierKey: TierKey): AccountSettings {
  return {
    fullName: FIXTURE_DISPLAY_NAME,
    email: 'alex.rivera@example.org',
    organization: 'Lucid Living',
    avatarUrl: null,
    enabledRoles: [tierKey]
  }
}

export function fixtureStanding(tierKey: TierKey): TierStanding {
  return { tierKey, tierStatus: 'active', isLucidEmployee: false, designations: [] }
}

export const FIXTURE_LOAD: DomainLoad = {
  enrolleeId: 'prototype-aggregate',
  habitat: 4.2,
  work: 3.1,
  socialNetworks: 5.4
}

/** Dual-series strain on the three spokes: higher numbers are worse. */
export const FIXTURE_IPSCC_STRAIN = {
  self: { habitat: 2.1, work: 2.8, socialNetworks: 3.4 },
  enrollee: { habitat: 2.4, work: 3.9, socialNetworks: 3.1 }
}

function fixtureCompetency(key: (typeof DEFAULT_IPSCC_DOMAIN_CROSSWALK)[number]['competencyKey'], self: number, enrollee: number) {
  const row = DEFAULT_IPSCC_DOMAIN_CROSSWALK.find((entry) => entry.competencyKey === key)!
  const disparity = Number(Math.abs(self - enrollee).toFixed(2))
  return {
    competencyKey: row.competencyKey,
    label: row.label,
    mappedDomain: row.mappedDomain,
    selfMovingAverage: self,
    selfLastThree: [self, Number((self + 0.2).toFixed(2)), Number((self - 0.1).toFixed(2))],
    enrolleeMovingAverage: enrollee,
    enrolleeLastThree: [enrollee, Number((enrollee - 0.1).toFixed(2)), Number((enrollee + 0.2).toFixed(2))],
    disparity,
    coachingNeeded: disparity >= 1
  }
}

/** Invented spoke scores for the prototype overlay. */
export const FIXTURE_IPSCC_STRAIN_VIEW: IpsccDomainStrainView = {
  spokes: [
    {
      domain: 'habitat',
      label: 'habitat',
      selfMovingAverage: 2.1,
      enrolleeMovingAverage: 2.4,
      disparity: 0.3,
      coachingNeeded: false,
      competencies: [
        fixtureCompetency('competency_3_worldview_awareness', 2.0, 2.3),
        fixtureCompetency('competency_8_self_reflection', 2.2, 2.5)
      ]
    },
    {
      domain: 'work',
      label: 'work',
      selfMovingAverage: 2.8,
      enrolleeMovingAverage: 3.9,
      disparity: 1.1,
      coachingNeeded: true,
      competencies: [
        fixtureCompetency('competency_2_learning_together', 2.6, 3.8),
        fixtureCompetency('competency_6_hope_and_possibility', 2.9, 4.0),
        fixtureCompetency('competency_7_moving_towards', 2.9, 3.9)
      ]
    },
    {
      domain: 'socialNetworks',
      label: 'social networks',
      selfMovingAverage: 3.4,
      enrolleeMovingAverage: 3.1,
      disparity: 0.3,
      coachingNeeded: false,
      competencies: [
        fixtureCompetency('competency_1_connection', 3.2, 3.0),
        fixtureCompetency('competency_4_relationship_focus', 3.5, 3.1),
        fixtureCompetency('competency_5_mutuality', 3.4, 3.2),
        fixtureCompetency('competency_9_feedback', 3.6, 3.0),
        fixtureCompetency('competency_10_co_reflection', 3.3, 3.2)
      ]
    }
  ],
  selfLoad: FIXTURE_IPSCC_STRAIN.self,
  enrolleeLoad: FIXTURE_IPSCC_STRAIN.enrollee,
  enrolleeAveragesRevealed: true,
  enrolleeSubmissionCount: 12,
  privacyFloor: 10
}

/** The top band's count lines. The enrollee count is left out for a viewer who is shown no enrollee tasks. */
export function fixtureMetaLines(seesEnrollees: boolean) {
  const competencyCards = { label: 'Competency cards', value: 3 }
  return seesEnrollees ? [{ label: 'Assigned enrollees', value: FIXTURE_ENROLLEES.length }, competencyCards] : [competencyCards]
}

/** One enrollee assigned to the viewer, with the one fact the fixture queue reads. */
interface FixtureEnrollee extends WalletPerson {
  /** Whole days since the viewer's last Intentional Peer Support Core Competencies (IPSCC) record with this enrollee. */
  daysSinceLastIpscc: number
}

/** The day count at which a fixture enrollee's IPSCC task is put in the fixture queue. */
const FIXTURE_IPSCC_DUE_DAYS = 7

/** The viewer's assigned enrollees. Eleanor and Joe are at or past seven days without an IPSCC record. */
export const FIXTURE_ENROLLEES: FixtureEnrollee[] = [
  { id: 'person-monica', name: 'Monica L.', daysSinceLastIpscc: 2 },
  { id: 'person-sandra', name: 'Sandra P.', daysSinceLastIpscc: 5 },
  { id: 'person-joe', name: 'Joe M.', daysSinceLastIpscc: 7 },
  { id: 'person-andre', name: 'Andre W.', daysSinceLastIpscc: 3 },
  { id: 'person-eleanor', name: 'Eleanor R.', daysSinceLastIpscc: 9 }
]

function fixturePersonName(personId: string): string {
  return FIXTURE_ENROLLEES.find((enrollee) => enrollee.id === personId)?.name ?? 'unknown person'
}

function instrumentTask(id: string, personId: string, instrument: 'mh_sca' | 'svs'): WalletTask {
  return { kind: 'instrument_due', id, personId, personName: fixturePersonName(personId), instrument }
}

type FixtureFormTask = Extract<WalletTask, { daysWaiting: number | null }>

/**
 * The fixture form tasks, longest wait first: one IPSCC task per enrollee at
 * or past `FIXTURE_IPSCC_DUE_DAYS`, the self-reflection (8 days) and the
 * supervisor session (12 days).
 */
const FIXTURE_FORM_TASKS: FixtureFormTask[] = [
  ...FIXTURE_ENROLLEES.filter((enrollee) => enrollee.daysSinceLastIpscc >= FIXTURE_IPSCC_DUE_DAYS).map(
    (enrollee): FixtureFormTask => ({
      kind: 'ipscc_due',
      id: `task-ipscc-${enrollee.id}`,
      personId: enrollee.id,
      personName: enrollee.name,
      daysWaiting: enrollee.daysSinceLastIpscc
    })
  ),
  { kind: 'self_reflection_due', id: 'task-self-reflection', daysWaiting: 8 },
  { kind: 'create_session_due', id: 'task-create-session', daysWaiting: 12 }
]

/** The fixture queue: the form tasks above, then the other tasks in the order written here. */
const FIXTURE_QUEUE: WalletTask[] = [
  ...FIXTURE_FORM_TASKS.slice().sort((left, right) => (right.daysWaiting ?? 0) - (left.daysWaiting ?? 0)),
  instrumentTask('task-sandra-mh-sca', 'person-sandra', 'mh_sca'),
  instrumentTask('task-monica-svs', 'person-monica', 'svs'),
  { kind: 'contact_bridgeline', id: 'task-bridgeline', zCodes: ['Z56', 'Z59'] },
  { kind: 'pick_up_leads', id: 'task-leads', availableCount: 4 },
  { kind: 'pick_up_respite_shift', id: 'task-respite', availableCount: null },
  { kind: 'priority', id: 'priority:note-today', noteId: 'note-today', onDate: '2026-12-23', text: 'call the morning huddle list' },
  instrumentTask('task-joe-svs', 'person-joe', 'svs'),
  { kind: 'follow_up', id: 'task-sponsee-dana', category: 'sponsees', text: 'check in with dana k.' },
  { kind: 'follow_up', id: 'task-supervision-create', category: 'supervision', text: 'book c.r.e.a.t.e. session with your supervisor' },
  { kind: 'follow_up', id: 'task-lead-marcus', category: 'leads', text: 'call marcus t. back' },
  instrumentTask('task-andre-mh-sca', 'person-andre', 'mh_sca'),
  { kind: 'follow_up', id: 'task-sponsee-ravi', category: 'sponsees', text: 'review ravi s. referral' },
  instrumentTask('task-sandra-svs', 'person-sandra', 'svs'),
  { kind: 'follow_up', id: 'task-supervision-notes', category: 'supervision', text: 'read supervisor notes from last session' },
  instrumentTask('task-joe-mh-sca', 'person-joe', 'mh_sca'),
  { kind: 'follow_up', id: 'task-lead-priya', category: 'leads', text: 'send intake link to priya n.' },
  instrumentTask('task-andre-svs', 'person-andre', 'svs'),
  { kind: 'follow_up', id: 'task-sponsee-cohort', category: 'sponsees', text: 'confirm cohort seat for dana k.' },
  instrumentTask('task-monica-mh-sca', 'person-monica', 'mh_sca')
]

/** Three tasks that are still due and that the viewer checked on earlier days. */
const FIXTURE_EARLIER_TASKS: WalletTask[] = [
  { kind: 'follow_up', id: 'task-earlier-lena', category: 'leads', text: 'call lena o. back' },
  { kind: 'follow_up', id: 'task-earlier-welcome', category: 'sponsees', text: 'welcome ravi s. to the cohort' },
  { kind: 'follow_up', id: 'task-earlier-reflection', category: 'supervision', text: 'send reflection to your supervisor' }
]

/** Every fixture task that is due: the queue, then the earlier tasks. An earlier task that is unchecked returns to the end of the pad. */
export const FIXTURE_DUE_TASKS: WalletTask[] = [...FIXTURE_QUEUE, ...FIXTURE_EARLIER_TASKS]

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * The people the fixture viewer sponsors. Dana is an Apprentice with two forms
 * due; Ravi is a Candidate, whose tier has no form; Imani is an Apprentice
 * with nothing due.
 */
export function fixtureSponsees(now: Date): WalletSponsee[] {
  const daysAgo = (days: number) => new Date(now.getTime() - days * DAY_MS).toISOString()
  return [
    {
      personId: 'sponsee-dana',
      name: 'Dana K.',
      sponsoredSinceIso: daysAgo(64),
      standing: { tierKey: 't2', tierStatus: 'active', isLucidEmployee: false, designations: [] },
      recordsRead: true,
      tasks: [
        { kind: 'create_session_due', id: 'sponsee-dana-create-session', daysWaiting: null },
        { kind: 'self_reflection_due', id: 'sponsee-dana-self-reflection', daysWaiting: 9 }
      ]
    },
    {
      personId: 'sponsee-ravi',
      name: 'Ravi S.',
      sponsoredSinceIso: daysAgo(12),
      standing: { tierKey: 't1', tierStatus: 'active', isLucidEmployee: false, designations: [] },
      recordsRead: true,
      tasks: []
    },
    {
      personId: 'sponsee-imani',
      name: 'Imani B.',
      sponsoredSinceIso: daysAgo(140),
      standing: { tierKey: 't2', tierStatus: 'active', isLucidEmployee: false, designations: [] },
      recordsRead: true,
      tasks: []
    }
  ]
}

/** Checks for the earlier tasks: one day, one day and three days before `now`. */
export function fixtureEarlierChecks(now: Date): WalletTaskCheck[] {
  const daysBefore = [1, 1, 3]
  return FIXTURE_EARLIER_TASKS.map((task, index) => ({
    taskId: task.id,
    task,
    doneAtIso: new Date(now.getTime() - daysBefore[index] * DAY_MS).toISOString()
  }))
}

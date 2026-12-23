import type {
  CreateSessionRecord,
  NavigatorCreateReflectionRecord,
  SupervisorIpsAssessmentRecord,
  SupervisorNavigatorCompetencySummary
} from '@/features/atlas2026/shared/contracts'
import type { SupervisorNavigatorDirectoryEntry, SupervisorProfileOverlayKey } from './SupervisorProfileOverlay'

/** The records and save handlers My Wallet passes to the supervisor overlays (`supervision.give`). */
export interface SupervisorWalletProps {
  currentSupervisorName: string
  navigatorDirectory: SupervisorNavigatorDirectoryEntry[]
  competencyByNavigator: SupervisorNavigatorCompetencySummary[]
  allSupervisorIpsAssessments: SupervisorIpsAssessmentRecord[]
  managedCreateReflections: NavigatorCreateReflectionRecord[]
  isSavingAssignments?: boolean
  onToggleManagedNavigator?: (navigatorPersonId: string, isManaged: boolean) => Promise<void> | void
  onSaveSupervisorIpsAssessment: (record: SupervisorIpsAssessmentRecord) => Promise<unknown> | unknown
  onSaveCreateReflectionOverride: (input: { navigatorPersonId: string; navigatorName: string; reflectionText: string }) => Promise<unknown> | unknown
  onRestoreCreateReflectionGenerated: (navigatorPersonId: string) => Promise<unknown> | unknown
  createSessions?: CreateSessionRecord[]
  onSaveCreateSession?: (record: CreateSessionRecord) => Promise<unknown> | unknown
}

export const SUPERVISOR_PROFILE_CARDS: Array<{
  // overlayId (not "key") avoids gitleaks generic-api-key false positives on section ids.
  overlayId: SupervisorProfileOverlayKey
  title: string
}> = [
  // Intentional Peer Support Core Competencies (IPSCC).
  { overlayId: 'section_1_weekly_ips', title: 'Section 1: Weekly IPSCC assessment by supervisor' },
  { overlayId: 'section_2_assigned_navigators', title: 'Section 2: Assigned navigators' },
  { overlayId: 'section_3_assessment_rollup', title: 'Section 3: Navigator assessment rollup' },
  // Connect, Recognize, Encourage, Acknowledge, Train, and Empower (C.R.E.A.T.E.).
  { overlayId: 'section_4_create_reflections', title: 'Section 4: C.R.E.A.T.E. reflection review' }
]

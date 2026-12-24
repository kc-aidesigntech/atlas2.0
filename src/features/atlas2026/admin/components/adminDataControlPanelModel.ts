import { DEFAULT_SERVICE_CAPACITY_SECTIONS } from '@/features/atlas2026/singlepane/data/serviceCapacitySurveyCatalog'
import type {
  AccessMatrixDataset,
  AccountSettings,
  AdminDataQualityMetric,
  AdminDeletableServiceCapacitySubmissionRecord,
  AdminPortalCustomEnrolleeRecord,
  AdminPortalOrganizationRecord,
  AdminPortalOrganizationType,
  AdminPortalPersonRecord,
  AdminPortalPersonRole,
  AdminPortalRegistry,
  AtlasRole,
  EnrolleeIntakeRecord,
  EnrolleeProfile,
  EnrolleeZCodeOverrideResult,
  EnrollmentRequestRecord,
  IntervalAssessmentDueItem,
  IntervalAssessmentRule,
  NavigatorProgramState,
  PartnerTroubleshootingGrant,
  RegulationReviewDueItem,
  RegulationReviewSettings,
  SupervisorNavigatorCompetencySummary,
  TierDesignation,
  TierKey,
  TroubleshootingSessionState,
  ZCodeDomainSurveyHistorySummary,
  ZCodeSurveyPrompt
} from '@/features/atlas2026/shared/contracts'
import { ADMIN_PORTAL_PERSON_ROLE_KEYS, isAtlasRole } from '@/features/atlas2026/singlepane/domain/roles'

export type AdminPortalSection =
  | 'overview'
  | 'enrollees'
  | 'directory'
  | 'organizations'
  | 'relationships'
  | 'assessments'
  | 'permissions'
  | 'settings'
  | 'matrix-person-roles'
  | 'matrix-navigator-enrollee'
  | 'matrix-supervisor-navigator'
  | 'matrix-partner-ownership'

export type AdminTabId = 'watch' | 'records' | 'assignments' | 'program' | 'access' | 'system'

export type AdminCardId =
  | 'posture'
  | 'queue'
  | 'coverage'
  | 'survey-history'
  | 'survey-deletion'
  | 'enrollees'
  | 'people'
  | 'organizations'
  | 'matrix-person-roles'
  | 'matrix-partner-ownership'
  | 'supervisor-lines'
  | 'enrollee-coverage'
  | 'org-membership'
  | 'matrix-supervisor-navigator'
  | 'matrix-navigator-enrollee'
  | 'interval-rules'
  | 'regulation-review'
  | 'due-monitor'
  | 'form-schedules'
  | 'card-aging'
  | 'ipscc-ledger'
  | 'people-permissions'
  | 'role-permissions'
  | 'scribe-menu'
  | 'calendar-test'

export interface AdminTabDefinition {
  id: AdminTabId
  label: string
}

export interface AdminCardDefinition {
  id: AdminCardId
  tab: AdminTabId
  label: string
  info: string
  section: AdminPortalSection
}

export type AdminMatrixSection = Extract<
  AdminPortalSection,
  'matrix-person-roles' | 'matrix-navigator-enrollee' | 'matrix-supervisor-navigator' | 'matrix-partner-ownership'
>

export interface AdminNavEntry {
  id: AdminPortalSection
  label: string
  description: string
  children?: AdminNavEntry[]
}

export interface AdminDataControlPanelProps {
  metrics: AdminDataQualityMetric[]
  zCodeDomainSurveyHistorySummary: ZCodeDomainSurveyHistorySummary[]
  deletableServiceCapacitySubmissions: AdminDeletableServiceCapacitySubmissionRecord[]
  isLoadingDeletableServiceCapacitySubmissions: boolean
  deletingServiceCapacitySubmissionId: string | null
  serviceCapacityDeletionError: string | null
  isLoadingZCodeDomainSurveyHistorySummary: boolean
  isSavingZCodeDomainSurveyNullification: boolean
  zCodeDomainSurveyHistoryError: string | null
  enrollees: EnrolleeProfile[]
  intakeFormsByEnrolleeId: Record<string, EnrolleeIntakeRecord>
  selectedEnrollee: EnrolleeProfile | null
  accountSettings: AccountSettings
  canManageSystemSettings: boolean
  enrollmentRequests: EnrollmentRequestRecord[]
  supervisorNavigatorCompetency: SupervisorNavigatorCompetencySummary[]
  navigatorProgramState: NavigatorProgramState
  navigatorIntervalDueItems: IntervalAssessmentDueItem[]
  regulationReviewSettings: RegulationReviewSettings
  regulationReviewDueItems: RegulationReviewDueItem[]
  regulationReviewError: string | null
  onSaveRegulationReviewSettings: (settings: RegulationReviewSettings) => Promise<unknown> | unknown
  accessMatrixDataset: AccessMatrixDataset | null
  registry: AdminPortalRegistry | null
  isSavingRegistry: boolean
  registryError: string | null
  onSaveRegistry: (registry: AdminPortalRegistry) => Promise<AdminPortalRegistry>
  onSetZCodeDomainSurveyAnswerNullification: (input: {
    answerId: string
    isNullified: boolean
    nullifiedReason?: string | null
  }) => Promise<unknown> | unknown
  onDeleteServiceCapacitySubmission: (input: {
    submissionId: string
    reasonCode: 'obsolete' | 'not_relevant' | 'mistakenly_entered' | 'contained_errors' | 'other'
    reasonOtherText?: string | null
  }) => Promise<unknown> | unknown
  requestedDomainSurveyZCode?: string | null
  onAcknowledgeRequestedDomainSurveyZCode?: () => void
  onSaveEnrollmentNavigators: (enrollmentId: string, navigatorPersonIds: string[]) => Promise<unknown> | unknown
  onSaveAccessMatrixPersonRoles: (personId: string, roleKeys: AdminPortalPersonRole[]) => Promise<unknown> | unknown
  /** `fn_set_person_tier`: one active tier per person. */
  onSaveAccessMatrixPersonTier: (personId: string, tierKey: TierKey) => Promise<unknown> | unknown
  /** `fn_mark_tier_alum`. */
  onMarkAccessMatrixPersonTierAlum: (personId: string) => Promise<unknown> | unknown
  /** `people_tiers.is_lucid_employee`. */
  onSaveAccessMatrixPersonLucidEmployee: (personId: string, isLucidEmployee: boolean) => Promise<unknown> | unknown
  /** `fn_grant_designation` when granted is true, `fn_revoke_designation` otherwise. */
  onSaveAccessMatrixPersonDesignation: (personId: string, designation: TierDesignation, granted: boolean) => Promise<unknown> | unknown
  onSaveAccessMatrixSupervisorAssignments: (navigatorPersonId: string, supervisorPersonIds: string[]) => Promise<unknown> | unknown
  onSaveAccessMatrixPartnerPrimaryContacts: (partnerId: string, primaryContactPersonIds: string[]) => Promise<unknown> | unknown
  accessMatrixError: string | null
  isSavingAccessMatrix: boolean
  remoteSession: TroubleshootingSessionState | null
  partnerTroubleshootingGrants: Record<string, PartnerTroubleshootingGrant>
  onStartTroubleshooting: (personId: string, role: AtlasRole) => Promise<void> | void
  onStopTroubleshooting: () => void
  onSaveIntervalAssessmentRule: (rule: IntervalAssessmentRule) => Promise<unknown> | unknown
  onSaveIntake: (intake: EnrolleeIntakeRecord) => Promise<unknown> | unknown
  onOverrideEnrolleeZCodes: (
    enrollmentId: string,
    input: { checkedZCodes: string[]; uncheckReasons: Array<{ zCode: string; reasonCode: string; reasonText?: string | null }> }
  ) => Promise<EnrolleeZCodeOverrideResult | null>
  onScribeMenuChanged?: (role: AtlasRole, visible: boolean) => void
}

export const ADMIN_TABS: AdminTabDefinition[] = [
  { id: 'watch', label: 'Watch' },
  { id: 'records', label: 'Records' },
  { id: 'assignments', label: 'Assignments' },
  { id: 'program', label: 'Program' },
  { id: 'access', label: 'Access' },
  { id: 'system', label: 'System' }
]

export const ADMIN_CARDS: AdminCardDefinition[] = [
  { id: 'posture', tab: 'watch', label: 'Posture', section: 'overview', info: 'Counts from the live directory, enrollments, and program records.' },
  { id: 'queue', tab: 'watch', label: 'Queue', section: 'overview', info: 'Pending enrollment requests, and a check of leftover referral copies on this device.' },
  { id: 'coverage', tab: 'watch', label: 'Coverage', section: 'overview', info: 'Supervisor assessment volume and rolling averages for each navigator.' },
  { id: 'survey-history', tab: 'watch', label: 'Survey history', section: 'overview', info: 'Z-code domain survey answers. Nullify removes an answer from the average and keeps the source row.' },
  { id: 'survey-deletion', tab: 'watch', label: 'Survey deletion', section: 'overview', info: 'Deletes a service-capacity or domain-spectrum submission after a reason is recorded.' },
  { id: 'enrollees', tab: 'records', label: 'Enrollees', section: 'enrollees', info: 'Intake fields for live enrollments, plus draft records that stay in the admin registry.' },
  { id: 'people', tab: 'records', label: 'People', section: 'directory', info: 'Directory records, tier standing, and sign-in approval. Tier writes go through the tier functions.' },
  { id: 'organizations', tab: 'records', label: 'Organizations', section: 'organizations', info: 'Partner, county, and internal organizations, with a primary contact on each record.' },
  { id: 'matrix-person-roles', tab: 'records', label: 'Tier matrix', section: 'matrix-person-roles', info: 'Set one tier per person, designations, partner or enrollee roles, and troubleshooting.' },
  { id: 'matrix-partner-ownership', tab: 'records', label: 'Partner contacts', section: 'matrix-partner-ownership', info: 'Primary contacts for each partner organization.' },
  { id: 'supervisor-lines', tab: 'assignments', label: 'Supervisor lines', section: 'relationships', info: 'Who supervises each navigator.' },
  { id: 'enrollee-coverage', tab: 'assignments', label: 'Enrollee coverage', section: 'relationships', info: 'Navigator coverage for each enrollee.' },
  { id: 'org-membership', tab: 'assignments', label: 'Organization membership', section: 'relationships', info: 'Which organization each person belongs to.' },
  { id: 'matrix-supervisor-navigator', tab: 'assignments', label: 'Supervisor matrix', section: 'matrix-supervisor-navigator', info: 'Supervisor-to-navigator assignments on the live access matrix.' },
  { id: 'matrix-navigator-enrollee', tab: 'assignments', label: 'Coverage matrix', section: 'matrix-navigator-enrollee', info: 'Navigator-to-enrollee coverage on the live access matrix.' },
  { id: 'interval-rules', tab: 'program', label: 'Interval rules', section: 'assessments', info: 'Cadence, assignee, and instructions that generate recurring navigator assessments.' },
  { id: 'regulation-review', tab: 'program', label: 'Regulation review', section: 'assessments', info: 'Forced Stress Vulnerability Scale (SVS) and Mental Health Self-Care Agency (MH-SCA) reviews. Both instruments must be completed each cycle.' },
  { id: 'due-monitor', tab: 'program', label: 'Due items', section: 'assessments', info: 'Open and completed interval items, pickup queue, and submission counts.' },
  { id: 'form-schedules', tab: 'program', label: 'Form timing', section: 'assessments', info: 'When each My Wallet form falls due. Times use each person\'s local clock; weeks run Monday through Sunday.' },
  { id: 'card-aging', tab: 'program', label: 'Card aging', section: 'assessments', info: 'Event counts that move a wallet card from new to used, then to tattered.' },
  { id: 'ipscc-ledger', tab: 'program', label: 'Encounter ledger', section: 'assessments', info: 'Individual Intentional Peer Support Core Competencies (IPSCC) encounter rows. Navigators see averages only.' },
  { id: 'people-permissions', tab: 'access', label: 'People', section: 'permissions', info: 'A person keeps the role permissions unless an exception is set on that person.' },
  { id: 'role-permissions', tab: 'access', label: 'Roles', section: 'permissions', info: 'What each role grants. People with the role inherit these settings unless they have an exception.' },
  { id: 'scribe-menu', tab: 'access', label: 'Scribe menu', section: 'permissions', info: 'Whether scribe appears in the workspace menu for each role. The change shows the next time that workspace loads.' },
  { id: 'calendar-test', tab: 'system', label: 'Calendar test', section: 'settings', info: 'Publishes one synthetic Google Calendar event. It does not read Google Calendar. Turning it off retires the test address only.' }
]

export function adminTabsForViewer(canManageSystemSettings: boolean) {
  return canManageSystemSettings ? ADMIN_TABS : ADMIN_TABS.filter((tab) => tab.id !== 'system')
}

export function adminCardsForTab(tab: AdminTabId, canManageSystemSettings: boolean) {
  return ADMIN_CARDS.filter((card) => card.tab === tab && (canManageSystemSettings || card.tab !== 'system'))
}

export function adminCardById(cardId: string | null): AdminCardDefinition | null {
  return ADMIN_CARDS.find((card) => card.id === cardId) || null
}

export function tabForSection(section: AdminPortalSection): AdminTabId {
  if (section === 'overview') return 'watch'
  if (section === 'enrollees' || section === 'directory' || section === 'organizations' || section === 'matrix-person-roles' || section === 'matrix-partner-ownership') return 'records'
  if (section === 'relationships' || section === 'matrix-supervisor-navigator' || section === 'matrix-navigator-enrollee') return 'assignments'
  if (section === 'assessments') return 'program'
  if (section === 'permissions') return 'access'
  return 'system'
}

export function cardForStoredSection(section: AdminPortalSection): AdminCardId | null {
  switch (section) {
    case 'enrollees':
      return 'enrollees'
    case 'directory':
      return 'people'
    case 'organizations':
      return 'organizations'
    case 'matrix-person-roles':
      return 'matrix-person-roles'
    case 'matrix-partner-ownership':
      return 'matrix-partner-ownership'
    case 'matrix-supervisor-navigator':
      return 'matrix-supervisor-navigator'
    case 'matrix-navigator-enrollee':
      return 'matrix-navigator-enrollee'
    case 'settings':
      return 'calendar-test'
    case 'overview':
    case 'relationships':
    case 'assessments':
    case 'permissions':
      return null
    default: {
      const unknownSection: never = section
      return unknownSection
    }
  }
}

// Matrices live under the control-center section they edit, and stay collapsed
// until opened. Stacking all four on the admin screen made one endless page.
export const ADMIN_SECTIONS: AdminNavEntry[] = [
  { id: 'overview', label: 'Overview', description: 'Portal health, requests, and system posture.' },
  { id: 'enrollees', label: 'Enrollees', description: 'Edit records, create drafts, archive, and reassign.' },
  {
    id: 'directory',
    label: 'People & tiers',
    description: 'Manage tier standing (T1 through T4+), partner users, and enrollees.',
    children: [
      { id: 'matrix-person-roles', label: 'Person-to-tier matrix', description: 'Set tiers, designations, and roles; open troubleshooting.' }
    ]
  },
  {
    id: 'organizations',
    label: 'Organizations',
    description: 'Partner and internal organization registry with contact ownership.',
    children: [
      { id: 'matrix-partner-ownership', label: 'Partner ownership matrix', description: 'Assign primary contacts for each partner.' }
    ]
  },
  {
    id: 'relationships',
    label: 'Assignments',
    description: 'Quickly manage one-to-many reporting and coverage relationships.',
    children: [
      { id: 'matrix-supervisor-navigator', label: 'Supervisor-to-navigator matrix', description: 'Set who supervises each navigator.' },
      { id: 'matrix-navigator-enrollee', label: 'Navigator-to-enrollee matrix', description: 'Set navigator coverage for each enrollee.' }
    ]
  },
  { id: 'assessments', label: 'Assessments', description: 'Control interval rules, due generation, and navigator program monitoring.' },
  { id: 'permissions', label: 'Permissions', description: 'Open a person or a role. People inherit the role unless an exception is set.' },
  { id: 'settings', label: 'Settings', description: 'Manage the live Google Calendar subscription test.' }
]

export function adminSectionsForViewer(canManageSystemSettings: boolean) {
  return canManageSystemSettings ? ADMIN_SECTIONS : ADMIN_SECTIONS.filter((entry) => entry.id !== 'settings')
}

export function isAdminMatrixSection(section: AdminPortalSection): section is AdminMatrixSection {
  return (
    section === 'matrix-person-roles' ||
    section === 'matrix-navigator-enrollee' ||
    section === 'matrix-supervisor-navigator' ||
    section === 'matrix-partner-ownership'
  )
}

export function readStoredAdminPortalSection(value: string | null, canManageSystemSettings: boolean): AdminPortalSection {
  const known = adminSectionsForViewer(canManageSystemSettings).flatMap((section) => [section.id, ...(section.children?.map((child) => child.id) || [])])
  return known.find((id) => id === value) || 'overview'
}

export function readStoredAdminCard(value: string | null, canManageSystemSettings: boolean): AdminCardId | null {
  const card = adminCardById(value)
  if (!card) return null
  if (!canManageSystemSettings && card.tab === 'system') return null
  return card.id
}

/** The seven tiers in ladder order, then partner and enrollee. */
export const ROLE_OPTIONS: readonly AdminPortalPersonRole[] = ADMIN_PORTAL_PERSON_ROLE_KEYS
export const ORG_TYPE_OPTIONS: AdminPortalOrganizationType[] = ['partner', 'internal', 'public_agency', 'community']
export const CUSTOM_ENROLLEE_STATUS_OPTIONS: AdminPortalCustomEnrolleeRecord['status'][] = ['draft', 'active']
export const ADMIN_ACTIVE_SECTION_KEY = 'atlas2026.admin.session.active-section'
export const ADMIN_ACTIVE_CARD_KEY = 'atlas2026.admin.session.active-card'
export const ADMIN_SELECTED_ENROLLEE_KEY = 'atlas2026.admin.session.selected-enrollee'
export const ADMIN_SELECTED_PERSON_KEY = 'atlas2026.admin.session.selected-person'
export const ADMIN_SELECTED_ORGANIZATION_KEY = 'atlas2026.admin.session.selected-organization'
export const ADMIN_PERMISSION_INTERACTION_KEY = 'atlas2026.admin.session.permission-interaction'
export const ADMIN_PERMISSION_RECORD_KIND_KEY = 'atlas2026.admin.session.permission-record-kind'
export const ADMIN_SELECTED_PERMISSION_ROLE_KEY = 'atlas2026.admin.session.permission-role'
const ADMIN_NAVIGATION_KEYS = new Set([ADMIN_ACTIVE_SECTION_KEY, ADMIN_ACTIVE_CARD_KEY, ADMIN_PERMISSION_INTERACTION_KEY,
  ADMIN_PERMISSION_RECORD_KIND_KEY, ADMIN_SELECTED_PERMISSION_ROLE_KEY])

export type AdminPermissionInteraction = 'navigate' | 'edit'
export type AdminPermissionRecordKind = 'person' | 'role'

export function readPermissionInteraction(value: string | null): AdminPermissionInteraction {
  return value === 'edit' ? 'edit' : 'navigate'
}

export function readPermissionRecordKind(value: string | null): AdminPermissionRecordKind {
  return value === 'role' ? 'role' : 'person'
}

export function createDefaultFeaturePolicy(): AdminPortalPersonRecord['featurePolicy'] {
  return { screenToggles: {}, cardToggles: {}, actionToggles: {} }
}

/** Drops `enrollee`, leaving the tier keys and partner. */
export function toAtlasRoles(roles: AdminPortalPersonRole[]): AtlasRole[] {
  return roles.filter(isAtlasRole)
}

// Normalize the survey catalog once so every admin editor uses the same canonical
// Z-code labels and merged descriptions.
export const ADMIN_Z_CODE_OPTIONS = Array.from(
  DEFAULT_SERVICE_CAPACITY_SECTIONS.flatMap((section) => section.prompts).reduce(
    (map, prompt) => {
      const normalizedCode = prompt.normalizedZCode.trim().toUpperCase()
      const existing = map.get(normalizedCode)
      if (!existing) {
        map.set(normalizedCode, {
          ...prompt,
          normalizedZCode: normalizedCode,
          zCode: prompt.zCode.trim().toUpperCase(),
          title: prompt.title.trim().toUpperCase(),
          description: prompt.description.trim()
        })
        return map
      }
      const mergedDescription = Array.from(
        new Set([existing.description, prompt.description].map((value) => value.trim()).filter(Boolean))
      ).join(' | ')
      map.set(normalizedCode, { ...existing, description: mergedDescription })
      return map
    },
    new Map<string, ZCodeSurveyPrompt>()
  ).values()
).sort((left, right) => left.normalizedZCode.localeCompare(right.normalizedZCode, undefined, { numeric: true }))

export const ADMIN_Z_CODE_PARENT_CODES = DEFAULT_SERVICE_CAPACITY_SECTIONS.map((section) =>
  section.parentCode.trim().toUpperCase()
)

export function readAdminSessionValue(key: string) {
  if (typeof window === 'undefined' || !ADMIN_NAVIGATION_KEYS.has(key)) return null
  try {
    return window.sessionStorage.getItem(key)
  } catch {
    return null
  }
}

export function writeAdminSessionValue(key: string, value: string | null) {
  if (typeof window === 'undefined' || !ADMIN_NAVIGATION_KEYS.has(key)) return
  try {
    if (!value) {
      window.sessionStorage.removeItem(key)
      return
    }
    window.sessionStorage.setItem(key, value)
  } catch {
    // Session restoration is best-effort because privacy settings may disable storage.
  }
}

function slugify(value: string) {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
}

export function createSeedPersonId(name: string) {
  return `seed-person:${slugify(name) || 'unknown'}`
}

export function createSeedOrganizationId(name: string) {
  return `seed-org:${slugify(name) || 'organization'}`
}

export function createPortalId(prefix: string) {
  // User Interface (UI)-created records need stable, human-inspectable identifiers
  // before persistence exists; prefixes keep mixed collections debuggable.
  return `${prefix}:${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-4)}`
}

export function getEmptyRegistry(): AdminPortalRegistry {
  return {
    people: [],
    organizations: [],
    customEnrollees: [],
    archivedPersonIds: [],
    archivedOrganizationIds: [],
    archivedEnrolleeIds: [],
    rolePolicies: {},
    updatedAtIso: new Date().toISOString()
  }
}

export function buildExistingEnrolleeIntake(
  profile: EnrolleeProfile,
  intake: EnrolleeIntakeRecord | undefined
): EnrolleeIntakeRecord {
  const activeCodes = profile.activeZCodeDetails.map((detail) => detail.zCode.trim().toUpperCase()).filter(Boolean)
  const canonicalCodes = activeCodes.length
    ? Array.from(new Set(activeCodes))
    : profile.zCodeTags.map((value) => value.trim().toUpperCase()).filter(Boolean)
  // Sparse intake records inherit profile fields so editors always receive a complete contract.
  return intake
    ? { ...intake, zCodeTags: canonicalCodes.length ? canonicalCodes : intake.zCodeTags }
    : {
        enrolleeId: profile.id,
        fullName: profile.fullName,
        dob: profile.dob,
        caseId: profile.caseId,
        email: profile.email,
        assignedNavigator: profile.assignedNavigator,
        enrollmentStartIso: new Date().toISOString(),
        zCodeTags: canonicalCodes
      }
}

export function buildBlankCustomEnrollee(
  enrolleeId = createPortalId('custom-enrollee')
): AdminPortalCustomEnrolleeRecord {
  return {
    enrolleeId,
    fullName: '',
    dob: '',
    caseId: '',
    email: '',
    assignedNavigator: '',
    enrollmentStartIso: new Date().toISOString(),
    zCodeTags: [],
    status: 'draft',
    notes: ''
  }
}

export function buildBlankPerson(): AdminPortalPersonRecord {
  const id = createPortalId('person')
  return {
    id,
    fullName: '',
    email: '',
    title: '',
    roles: ['t1'],
    canViewNavigatorAssignmentNames: false,
    approvalState: 'pending',
    identityGroupId: id,
    linkedEmails: [],
    featurePolicy: createDefaultFeaturePolicy(),
    organizationId: null,
    reportsToPersonId: null,
    linkedEnrolleeId: null,
    status: 'invited',
    notes: ''
  }
}

export function buildBlankOrganization(): AdminPortalOrganizationRecord {
  return {
    id: createPortalId('organization'),
    name: '',
    type: 'partner',
    countyName: '',
    primaryContactPersonId: null,
    status: 'draft',
    notes: ''
  }
}

export function buildBlankIntervalAssessmentRule(): IntervalAssessmentRule {
  return {
    id: createPortalId('assessment-rule'),
    title: '',
    assessmentType: 'navigator_self_assessment',
    assigneeRole: 'navigator',
    navigatorName: null,
    cadence: 'weekly',
    startsAtIso: new Date().toISOString(),
    weekday: 1,
    isActive: true,
    instructions: '',
    lastGeneratedAtIso: null
  }
}

export function mergeById<T extends { id: string }>(seedRows: T[], persistedRows: T[], archivedIds: string[]) {
  // Persisted rows win over seeds while archived identifiers remain hidden.
  const map = new Map(seedRows.map((row) => [row.id, row]))
  persistedRows.forEach((row) => map.set(row.id, row))
  return Array.from(map.values()).filter((row) => !archivedIds.includes(row.id))
}

export function formatDateLabel(value: string | null | undefined) {
  if (!value) return 'not recorded'
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return value
  return parsed.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

export function formatMetricLabel(metric: string) {
  return metric.replace(/_/g, ' ')
}

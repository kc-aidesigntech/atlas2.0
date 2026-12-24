/**
 * Types and pure functions for the My Wallet task pad: the people it filters
 * by, its tasks and its tabs. Nothing here reads the network.
 */
import { SP_COLORS } from '@/features/atlas2026/shared/theme'
import type { AtlasPermissionKey } from '@/features/atlas2026/shared/tiers'

export interface WalletPerson {
  id: string
  name: string
}

/** Mental Health Self-Care Agency (MH-SCA) and Stress Vulnerability Scale (SVS). */
export type RegulationInstrument = 'mh_sca' | 'svs'

export type TaskCategory = 'enrollees' | 'leads' | 'sponsees' | 'supervision'

const TASK_CATEGORIES: readonly TaskCategory[] = ['enrollees', 'leads', 'sponsees', 'supervision']
const REGULATION_INSTRUMENTS: readonly RegulationInstrument[] = ['mh_sca', 'svs']

/**
 * One row on the pad. `id` names the task and the period it belongs to, so the
 * same form falling due in a later period is a different task. `daysWaiting`
 * is null when no record exists yet. `personName` is stored on the task, so a
 * row on the completed list prints the name after the assignment has ended.
 *
 * `buildWalletTasks` in `walletTaskBuilder.ts` writes no `contact_bridgeline`
 * and no `follow_up` task; the prototype fixtures do.
 */
export type WalletTask =
  /** Intentional Peer Support Core Competencies (IPSCC) record with one enrollee. */
  | { kind: 'ipscc_due'; id: string; personId: string; personName: string; daysWaiting: number | null }
  | { kind: 'self_reflection_due'; id: string; daysWaiting: number | null }
  | { kind: 'create_session_due'; id: string; daysWaiting: number | null }
  | { kind: 'instrument_due'; id: string; personId: string; personName: string; instrument: RegulationInstrument }
  | { kind: 'navigator_review_due'; id: string; personId: string; personName: string; daysWaiting: number | null }
  | { kind: 'navigator_create_session_due'; id: string; personId: string; personName: string; daysWaiting: number | null }
  | { kind: 'contact_bridgeline'; id: string; zCodes: string[] }
  | { kind: 'pick_up_leads'; id: string; availableCount: number }
  | { kind: 'pick_up_respite_shift'; id: string; availableCount: number | null }
  | { kind: 'follow_up'; id: string; category: TaskCategory; text: string }
  /** Opens the huddle form for the shift the viewer is in. */
  | { kind: 'huddle_due'; id: string; slotId: string }
  /** Opens the end of the day (EOTD) form for the shift the viewer is in. */
  | { kind: 'eotd_due'; id: string; slotId: string }
  /** Opens that lead. The row stays until the stage is referred. */
  | {
      kind: 'lead_follow'
      id: string
      leadId: string
      displayName: string
      stage: string
      coverageName: string | null
      scaStatus: 'needed' | 'cleared' | null
    }
  /** A priority line the viewer filed. The row opens that line on the planner. */
  | { kind: 'priority'; id: string; noteId: string; onDate: string; text: string }

export interface WalletTab {
  key: string
  label: string
  /** Fill color of the tab. */
  color: string
  /** The one category this tab lists; null lists every task. */
  category: TaskCategory | null
  /** The permission key a viewer must hold to be shown this tab; null shows it to every viewer. */
  permission: AtlasPermissionKey | null
}

/** The pad's five tabs. The enrollees tab is shown to holders of `enrollee_profile.write`: Peer Navigator and above. */
export const WALLET_TABS: WalletTab[] = [
  { key: 'all', label: 'all', color: SP_COLORS.white, category: null, permission: null },
  { key: 'enrollees', label: 'enrollees', color: SP_COLORS.green, category: 'enrollees', permission: 'enrollee_profile.write' },
  { key: 'leads', label: 'leads', color: SP_COLORS.blue, category: 'leads', permission: null },
  { key: 'sponsees', label: 'sponsees', color: SP_COLORS.yellow, category: 'sponsees', permission: null },
  { key: 'supervision', label: 'supervision', color: SP_COLORS.orange, category: 'supervision', permission: null }
]

type HasPermission = (key: AtlasPermissionKey) => boolean

/** Keeps the tabs with no permission key, and the tabs whose key the viewer holds. */
export function tabsForViewer(tabs: WalletTab[], hasPermission: HasPermission): WalletTab[] {
  return tabs.filter((tab) => tab.permission === null || hasPermission(tab.permission))
}

/**
 * Drops each task whose category has a tab the viewer is not shown. A viewer
 * without that tab's key is then shown none of that category's tasks, on any
 * tab or on the completed list.
 */
export function tasksForViewer(tasks: WalletTask[], tabs: WalletTab[], hasPermission: HasPermission): WalletTask[] {
  const shownTabs = new Set(tabsForViewer(tabs, hasPermission))
  const hiddenCategories = new Set(tabs.filter((tab) => tab.category && !shownTabs.has(tab)).map((tab) => tab.category))
  return tasks.filter((task) => !hiddenCategories.has(taskCategory(task)))
}

export type TaskPress =
  | { kind: 'check' }
  | { kind: 'huddle' }
  | { kind: 'eotd' }
  | { kind: 'lead'; leadId: string }
  | { kind: 'pickup_leads' }
  | { kind: 'weekly_review'; personId: string }
  | { kind: 'create_session'; personId: string }
  | { kind: 'ipscc'; personId: string }
  | { kind: 'self_reflection' }
  | { kind: 'own_create_session' }
  | { kind: 'instrument'; personId: string; instrument: RegulationInstrument }
  | { kind: 'respite' }
  | { kind: 'priority'; noteId: string; onDate: string }

/** True when a press opens a record or screen instead of checking the row. */
export function taskIsLinked(task: WalletTask): boolean {
  return taskPress(task).kind !== 'check'
}

/**
 * True when leaving the due list means the linked record was saved. A priority
 * line leaves the pad when its author deletes it, so that disappearance is not
 * a completion.
 */
export function taskCompletesWhenCleared(task: WalletTask): boolean {
  return taskIsLinked(task) && task.kind !== 'priority'
}

/**
 * A press checks a free-text or Bridgeline reminder. Every other kind opens
 * the matching card, assessment, lead, shift planner, huddle, end of the
 * day (EOTD) form, or priority line.
 */
/** Short title used when a pad task is given a calendar time. */
export function taskTitle(task: WalletTask): string {
  switch (task.kind) {
    case 'ipscc_due':
      return `${task.personName} · ipscc due`
    case 'self_reflection_due':
      return 'self-reflection due'
    case 'create_session_due':
      return 'supervisor c.r.e.a.t.e. session due'
    case 'instrument_due':
      return `${task.personName} · ${task.instrument === 'mh_sca' ? 'mh-sca due' : 'svs due'}`
    case 'navigator_review_due':
      return `${task.personName} · weekly review due`
    case 'navigator_create_session_due':
      return `${task.personName} · c.r.e.a.t.e. session due`
    case 'contact_bridgeline':
      return 'contact bridgeline'
    case 'huddle_due':
      return 'huddle'
    case 'eotd_due':
      return 'eotd'
    case 'lead_follow':
      return task.displayName
    case 'pick_up_leads':
      return 'pick up leads'
    case 'pick_up_respite_shift':
      return 'pick up respite shift'
    case 'follow_up':
      return task.text
    case 'priority':
      return task.text
    default: {
      const exhaustive: never = task
      return exhaustive
    }
  }
}

export function taskPress(task: WalletTask): TaskPress {
  switch (task.kind) {
    case 'huddle_due':
      return { kind: 'huddle' }
    case 'eotd_due':
      return { kind: 'eotd' }
    case 'lead_follow':
      return { kind: 'lead', leadId: task.leadId }
    case 'pick_up_leads':
      return { kind: 'pickup_leads' }
    case 'navigator_review_due':
      return { kind: 'weekly_review', personId: task.personId }
    case 'navigator_create_session_due':
      return { kind: 'create_session', personId: task.personId }
    case 'ipscc_due':
      return { kind: 'ipscc', personId: task.personId }
    case 'self_reflection_due':
      return { kind: 'self_reflection' }
    case 'create_session_due':
      return { kind: 'own_create_session' }
    case 'instrument_due':
      return { kind: 'instrument', personId: task.personId, instrument: task.instrument }
    case 'pick_up_respite_shift':
      return { kind: 'respite' }
    case 'priority':
      return { kind: 'priority', noteId: task.noteId, onDate: task.onDate }
    case 'contact_bridgeline':
    case 'follow_up':
      return { kind: 'check' }
    default: {
      const exhaustive: never = task
      return exhaustive
    }
  }
}

/**
 * The work a linked task names, without its occurrence, week or day. A later
 * period of the same work has a new task id and this same key.
 */
export function taskWorkKey(task: WalletTask): string {
  switch (task.kind) {
    case 'ipscc_due':
      return `ipscc:${task.personId}`
    case 'self_reflection_due':
      return 'self-reflection'
    case 'create_session_due':
      return 'create-session'
    case 'instrument_due':
      return `instrument:${task.personId}:${task.instrument}`
    case 'navigator_review_due':
      return `navigator-review:${task.personId}`
    case 'navigator_create_session_due':
      return `navigator-create-session:${task.personId}`
    case 'pick_up_leads':
      return 'pick-up-leads'
    case 'pick_up_respite_shift':
      return 'pick-up-respite-shift'
    case 'huddle_due':
      return `huddle:${task.slotId}`
    case 'eotd_due':
      return `eotd:${task.slotId}`
    case 'lead_follow':
      return `lead:${task.leadId}`
    case 'priority':
      return `priority:${task.noteId}`
    case 'contact_bridgeline':
    case 'follow_up':
      return `${task.kind}:${task.id}`
    default: {
      const exhaustive: never = task
      return exhaustive
    }
  }
}

/** The enrollee a task belongs to, or null for a task that carries no enrollee. The person circles filter by this id. */
export function taskPersonId(task: WalletTask): string | null {
  switch (task.kind) {
    case 'ipscc_due':
    case 'instrument_due':
      return task.personId
    case 'self_reflection_due':
    case 'create_session_due':
    case 'navigator_review_due':
    case 'navigator_create_session_due':
    case 'contact_bridgeline':
    case 'pick_up_leads':
    case 'pick_up_respite_shift':
    case 'follow_up':
    case 'huddle_due':
    case 'eotd_due':
    case 'lead_follow':
    case 'priority':
      return null
    default: {
      const exhaustive: never = task
      return exhaustive
    }
  }
}

/** The category a task files under, or null for a task that only the all-tasks tab lists. */
export function taskCategory(task: WalletTask): TaskCategory | null {
  switch (task.kind) {
    case 'ipscc_due':
    case 'instrument_due':
    case 'contact_bridgeline':
      return 'enrollees'
    case 'create_session_due':
    case 'navigator_review_due':
    case 'navigator_create_session_due':
      return 'supervision'
    case 'pick_up_leads':
    case 'lead_follow':
      return 'leads'
    case 'self_reflection_due':
    case 'pick_up_respite_shift':
    case 'huddle_due':
    case 'eotd_due':
    case 'priority':
      return null
    case 'follow_up':
      return task.category
    default: {
      const exhaustive: never = task
      return exhaustive
    }
  }
}

/** The flag a task's row prints: the color and label of the tab that lists the task's category; null for a task with no category. */
export function taskFlag(task: WalletTask, tabs: WalletTab[]): { color: string; label: string } | null {
  const category = taskCategory(task)
  if (!category) return null
  const tab = tabs.find((candidate) => candidate.category === category)
  return tab ? { color: tab.color, label: tab.label } : null
}

/** With a person chosen, keeps only that person's tasks. */
export function filterTasksByPerson(tasks: WalletTask[], personId: string | null): WalletTask[] {
  if (!personId) return tasks
  return tasks.filter((task) => taskPersonId(task) === personId)
}

/** A tab with a category keeps that category's tasks; the all-tasks tab keeps every task. */
export function filterTasksByTab(tasks: WalletTask[], tab: WalletTab): WalletTask[] {
  if (!tab.category) return tasks
  return tasks.filter((task) => taskCategory(task) === tab.category)
}

/** First word of the name, printed inside the expanded filter pill. */
export function personFirstName(person: WalletPerson): string {
  return person.name.trim().split(/\s+/)[0] || person.name
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readDaysWaiting(value: unknown): number | null | undefined {
  if (value === null) return null
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined
}

/**
 * Reads one stored task back from JavaScript Object Notation (JSON). Returns
 * null for a value that is not a task of a kind this file lists, so a row
 * written by a later version of the app is left off the pad.
 */
export function parseWalletTask(value: unknown): WalletTask | null {
  if (!isRecord(value) || typeof value.id !== 'string' || !value.id || typeof value.kind !== 'string') return null
  const id = value.id
  const kind = value.kind as WalletTask['kind']
  const person =
    typeof value.personId === 'string' && value.personId && typeof value.personName === 'string'
      ? { personId: value.personId, personName: value.personName }
      : null
  const daysWaiting = readDaysWaiting(value.daysWaiting)
  switch (kind) {
    case 'ipscc_due':
    case 'navigator_review_due':
    case 'navigator_create_session_due':
      return person && daysWaiting !== undefined ? { kind, id, ...person, daysWaiting } : null
    case 'self_reflection_due':
    case 'create_session_due':
      return daysWaiting !== undefined ? { kind, id, daysWaiting } : null
    case 'instrument_due': {
      const instrument = REGULATION_INSTRUMENTS.find((candidate) => candidate === value.instrument)
      return person && instrument ? { kind, id, ...person, instrument } : null
    }
    case 'contact_bridgeline':
      return Array.isArray(value.zCodes) && value.zCodes.every((code) => typeof code === 'string')
        ? { kind, id, zCodes: value.zCodes as string[] }
        : null
    case 'pick_up_leads':
      return typeof value.availableCount === 'number' && Number.isFinite(value.availableCount)
        ? { kind, id, availableCount: value.availableCount }
        : null
    case 'huddle_due':
    case 'eotd_due':
      return typeof value.slotId === 'string' && value.slotId ? { kind, id, slotId: value.slotId } : null
    case 'lead_follow':
      return typeof value.leadId === 'string' && value.leadId && typeof value.displayName === 'string' && typeof value.stage === 'string'
        ? {
            kind,
            id,
            leadId: value.leadId,
            displayName: value.displayName,
            stage: value.stage,
            coverageName: typeof value.coverageName === 'string' ? value.coverageName : null,
            scaStatus: value.scaStatus === 'needed' || value.scaStatus === 'cleared' ? value.scaStatus : null
          }
        : null
    case 'pick_up_respite_shift':
      return {
        kind,
        id,
        availableCount: typeof value.availableCount === 'number' && Number.isFinite(value.availableCount) ? value.availableCount : null
      }
    case 'follow_up': {
      const category = TASK_CATEGORIES.find((candidate) => candidate === value.category)
      return category && typeof value.text === 'string' ? { kind, id, category, text: value.text } : null
    }
    case 'priority':
      return typeof value.noteId === 'string' && value.noteId && typeof value.onDate === 'string' && value.onDate && typeof value.text === 'string'
        ? { kind, id, noteId: value.noteId, onDate: value.onDate, text: value.text }
        : null
    default: {
      // A kind this version does not list reaches here at run time; the row is dropped.
      const unlisted: never = kind
      void unlisted
      return null
    }
  }
}

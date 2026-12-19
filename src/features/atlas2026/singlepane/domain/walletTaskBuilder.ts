/**
 * Builds the My Wallet task pad's due tasks from records the workspace has
 * already loaded and the form schedules. Nothing here reads the network or
 * the clock; the caller passes `now`.
 */
import type { RegulationReviewDueItem } from '@/features/atlas2026/shared/contracts'
import { latestOccurrence, localDayKey, type FormSchedule, type FormSchedules } from './formSchedule'
import type { RegulationInstrument, WalletPerson, WalletTask } from './walletTasks'

const DAY_MS = 24 * 60 * 60 * 1000

export interface WalletTaskSources {
  now: Date
  /** The repeat rule of each scheduled form, from `atlas.form_schedules`. */
  schedules: FormSchedules
  /** `enrollee_profile.write`. */
  canWorkEnrollees: boolean
  /** `supervision.receive`. */
  canReceiveSupervision: boolean
  /** `supervision.give`. */
  canGiveSupervision: boolean
  /** `leads.engage`. */
  canEngageLeads: boolean
  /** `respite_shifts.take`. */
  canTakeRespiteShifts: boolean
  /** The viewer's name on the records they submit as the supervised person. */
  viewerName: string
  /** The viewer's name on the records they submit as the supervisor. */
  supervisorName: string
  assignedEnrollees: WalletPerson[]
  /** The viewer's Intentional Peer Support Core Competencies (IPSCC) encounter records. */
  ipsccSubmissions: Array<{ enrolleeId: string; submittedAtIso: string }>
  regulationReviews: Array<Pick<RegulationReviewDueItem, 'enrolleeId' | 'enrolleeName' | 'status' | 'missingInstruments'>>
  /** The viewer's own self-reflection records. */
  selfAssessments: Array<{ submittedAtIso: string }>
  /** The Connect, Recognize, Encourage, Acknowledge, Train, and Empower (C.R.E.A.T.E.) sessions the viewer is a party to. */
  createSessions: Array<{ navigatorName: string; supervisorName: string; status: string; submittedAtIso: string; sessionAtIso: string }>
  /** The people the viewer supervises. */
  managedNavigators: WalletPerson[]
  supervisorAssessments: Array<{ supervisorName: string; navigatorName: string; submittedAtIso: string }>
  /** Leads with no owner that are not closed; null when the count was not read. */
  availableLeadCount: number | null
  /** Cancelled respite shifts that have not ended; null when the count was not read. */
  openRespiteShiftCount: number | null
  /** The shift the viewer is in, while a huddle or end of the day (EOTD) form is still open. */
  shiftHold?: { slotId: string; huddleOpen: boolean; eotdOpen: boolean } | null
  /** Leads the viewer owns that are not closed and not yet referred. Each one is a pad row. */
  openLeads?: Array<{
    id: string
    displayName: string
    stage: string
    coverageName: string | null
    scaStatus: 'needed' | 'cleared' | null
  }>
}

function sameName(left: string, right: string): boolean {
  return left.trim().toLowerCase() === right.trim().toLowerCase()
}

/** The local calendar day `date` is in, as `YYYY-MM-DD`. */
export function businessDayKey(date: Date): string {
  return localDayKey(date)
}

/** The Monday of the local calendar week `date` is in, as `YYYY-MM-DD`. */
export function businessWeekKey(date: Date): string {
  const monday = new Date(date.getFullYear(), date.getMonth(), date.getDate() - ((date.getDay() + 6) % 7))
  return businessDayKey(monday)
}

/** The latest valid time in `isos`, in milliseconds; null when none is valid. */
function latestMs(isos: string[]): number | null {
  const times = isos.map((iso) => new Date(iso).getTime()).filter((time) => Number.isFinite(time))
  return times.length ? Math.max(...times) : null
}

/** Whole days from the latest record to `now`; null when there is no record. A record in the future counts as zero days. */
function daysSinceLatest(isos: string[], now: Date): number | null {
  const latest = latestMs(isos)
  return latest === null ? null : Math.max(0, Math.floor((now.getTime() - latest) / DAY_MS))
}

interface DueForm {
  /** Names the occurrence the form fell due in; the task id ends with it. */
  occurrenceKey: string
  /** Whole days since the latest record; null when there is no record. */
  daysWaiting: number | null
}

/**
 * Reads whether a form is due now. The form is due when its schedule has an
 * occurrence at or before `now` and no record was saved at or after that
 * occurrence began. Null when it is not due.
 */
function dueForm(schedule: FormSchedule, recordIsos: string[], now: Date): DueForm | null {
  const occurrence = latestOccurrence(schedule, now)
  if (!occurrence) return null
  const latest = latestMs(recordIsos)
  if (latest !== null && latest >= occurrence.startsAt.getTime()) return null
  return { occurrenceKey: occurrence.key, daysWaiting: daysSinceLatest(recordIsos, now) }
}

type WaitingTask = Extract<WalletTask, { daysWaiting: number | null }>

/** Longest wait first; a task with no record sorts ahead of every counted wait. */
function byLongestWait(left: WaitingTask, right: WaitingTask): number {
  return (right.daysWaiting ?? Number.POSITIVE_INFINITY) - (left.daysWaiting ?? Number.POSITIVE_INFINITY)
}

/**
 * The due tasks, in pad order: the scheduled form tasks that are due (longest
 * wait first), then one task per missing regulation instrument, then the lead
 * and respite pickup tasks.
 *
 * A form task's id ends with the key of the occurrence it fell due in, an
 * instrument task's id ends with the Monday of the current week, and a pickup
 * task's id ends with the current day. A task checked without its record
 * being submitted is therefore a new, unchecked task in the next occurrence,
 * week or day.
 */
export function buildWalletTasks(sources: WalletTaskSources): WalletTask[] {
  const { now, schedules } = sources
  const week = businessWeekKey(now)
  const day = businessDayKey(now)
  const waiting: WaitingTask[] = []

  if (sources.canWorkEnrollees) {
    sources.assignedEnrollees.forEach((enrollee) => {
      const due = dueForm(
        schedules.ipscc_encounter,
        sources.ipsccSubmissions.filter((record) => record.enrolleeId === enrollee.id).map((record) => record.submittedAtIso),
        now
      )
      if (!due) return
      waiting.push({
        kind: 'ipscc_due',
        id: `ipscc:${enrollee.id}:${due.occurrenceKey}`,
        personId: enrollee.id,
        personName: enrollee.name,
        daysWaiting: due.daysWaiting
      })
    })
  }

  if (sources.canWorkEnrollees || sources.canReceiveSupervision) {
    const due = dueForm(
      schedules.self_reflection,
      sources.selfAssessments.map((record) => record.submittedAtIso),
      now
    )
    if (due) waiting.push({ kind: 'self_reflection_due', id: `self-reflection:${due.occurrenceKey}`, daysWaiting: due.daysWaiting })
  }

  // A closed session is a record; an open session is not.
  const closedSessions = sources.createSessions.filter((session) => session.status !== 'open')
  const sessionTime = (session: (typeof closedSessions)[number]) => session.submittedAtIso || session.sessionAtIso

  if (sources.canGiveSupervision) {
    // A supervisor's session list holds the sessions they gave, so their tasks are one per supervised person.
    sources.managedNavigators.forEach((navigator) => {
      const review = dueForm(
        schedules.supervisor_weekly_review,
        sources.supervisorAssessments
          .filter((record) => sameName(record.supervisorName, sources.supervisorName) && sameName(record.navigatorName, navigator.name))
          .map((record) => record.submittedAtIso),
        now
      )
      if (review) {
        waiting.push({
          kind: 'navigator_review_due',
          id: `navigator-review:${navigator.id}:${review.occurrenceKey}`,
          personId: navigator.id,
          personName: navigator.name,
          daysWaiting: review.daysWaiting
        })
      }
      const session = dueForm(
        schedules.create_session,
        closedSessions
          .filter((record) => sameName(record.supervisorName, sources.supervisorName) && sameName(record.navigatorName, navigator.name))
          .map(sessionTime),
        now
      )
      if (session) {
        waiting.push({
          kind: 'navigator_create_session_due',
          id: `navigator-create-session:${navigator.id}:${session.occurrenceKey}`,
          personId: navigator.id,
          personName: navigator.name,
          daysWaiting: session.daysWaiting
        })
      }
    })
  } else if (sources.canReceiveSupervision) {
    const due = dueForm(
      schedules.create_session,
      closedSessions.filter((session) => sameName(session.navigatorName, sources.viewerName)).map(sessionTime),
      now
    )
    if (due) waiting.push({ kind: 'create_session_due', id: `create-session:${due.occurrenceKey}`, daysWaiting: due.daysWaiting })
  }

  const tasks: WalletTask[] = waiting.sort(byLongestWait)

  if (sources.canWorkEnrollees) {
    sources.regulationReviews
      .filter((review) => review.status === 'open')
      .forEach((review) => {
        // An open review that names no instrument is missing both.
        const instruments: RegulationInstrument[] = review.missingInstruments ?? ['mh_sca', 'svs']
        instruments.forEach((instrument) => {
          tasks.push({
            kind: 'instrument_due',
            id: `instrument:${review.enrolleeId}:${instrument}:${week}`,
            personId: review.enrolleeId,
            personName: review.enrolleeName,
            instrument
          })
        })
      })
  }

  if (sources.canEngageLeads && sources.availableLeadCount) {
    tasks.push({ kind: 'pick_up_leads', id: `pick-up-leads:${day}`, availableCount: sources.availableLeadCount })
  }
  if (sources.canTakeRespiteShifts && sources.openRespiteShiftCount) {
    tasks.push({ kind: 'pick_up_respite_shift', id: `pick-up-respite-shift:${day}`, availableCount: sources.openRespiteShiftCount })
  }

  if (sources.shiftHold?.huddleOpen) {
    tasks.push({ kind: 'huddle_due', id: `huddle:${sources.shiftHold.slotId}`, slotId: sources.shiftHold.slotId })
  }
  if (sources.shiftHold?.eotdOpen) {
    tasks.push({ kind: 'eotd_due', id: `eotd:${sources.shiftHold.slotId}`, slotId: sources.shiftHold.slotId })
  }
  sources.openLeads?.forEach((lead) => {
    tasks.push({
      kind: 'lead_follow',
      id: `lead:${lead.id}`,
      leadId: lead.id,
      displayName: lead.displayName,
      stage: lead.stage,
      coverageName: lead.coverageName,
      scaStatus: lead.scaStatus
    })
  })

  return tasks
}

export interface SponseeTaskSources {
  now: Date
  schedules: FormSchedules
  /** The sponsee's name as their records carry it. */
  name: string
  /** `supervision.receive`, as the sponsee's active tier seeds it. */
  canReceiveSupervision: boolean
  selfAssessments: WalletTaskSources['selfAssessments']
  createSessions: WalletTaskSources['createSessions']
}

/**
 * The two form tasks a sponsor is shown for one sponsee: the sponsee's
 * self-reflection and their supervisor session, each when it is due. Enrollee,
 * supervisor and pickup tasks are not built for a sponsee.
 */
export function buildSponseeTasks(sources: SponseeTaskSources): WalletTask[] {
  return buildWalletTasks({
    now: sources.now,
    schedules: sources.schedules,
    canWorkEnrollees: false,
    canReceiveSupervision: sources.canReceiveSupervision,
    canGiveSupervision: false,
    canEngageLeads: false,
    canTakeRespiteShifts: false,
    viewerName: sources.name,
    supervisorName: '',
    assignedEnrollees: [],
    ipsccSubmissions: [],
    regulationReviews: [],
    selfAssessments: sources.selfAssessments,
    createSessions: sources.createSessions,
    managedNavigators: [],
    supervisorAssessments: [],
    availableLeadCount: null,
    openRespiteShiftCount: null
  })
}

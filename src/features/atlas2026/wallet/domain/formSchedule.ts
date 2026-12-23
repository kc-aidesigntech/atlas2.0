/**
 * The repeat rule of each form that falls due on a schedule, as stored in
 * `atlas.form_schedules`, and the pure functions that read one: the latest
 * time the form fell due, the sentence that describes the rule, and the check
 * the editor runs before a save. Nothing here reads the network or the clock;
 * the caller passes `now`. Every date is read in the viewer's local time.
 */

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS

/** The forms the My Wallet task pad schedules. Each key is one row of `atlas.form_schedules`. */
export const FORM_KEYS = ['ipscc_encounter', 'self_reflection', 'create_session', 'supervisor_weekly_review'] as const
export type FormKey = (typeof FORM_KEYS)[number]

export const FORM_SCHEDULE_FREQUENCIES = ['hourly', 'daily', 'weekly', 'monthly'] as const
export type FormScheduleFrequency = (typeof FORM_SCHEDULE_FREQUENCIES)[number]

export const FORM_SCHEDULE_MONTHLY_MODES = ['day_of_month', 'nth_weekday'] as const
export type FormScheduleMonthlyMode = (typeof FORM_SCHEDULE_MONTHLY_MODES)[number]

/** The largest `intervalCount` the table accepts. */
export const MAX_INTERVAL_COUNT = 99

/** `nthWeek` values: the first through fourth weekday of the month, and -1 for the last. */
export const NTH_WEEK_VALUES = [1, 2, 3, 4, -1] as const

export interface FormSchedule {
  formKey: FormKey
  label: string
  /** False: the form never falls due and writes no task. */
  isActive: boolean
  frequency: FormScheduleFrequency
  /** The form repeats every this many hours, days, weeks or months. */
  intervalCount: number
  /** Weekly: the days it falls due on, 0 Sunday through 6 Saturday. */
  weekdays: number[]
  /** Monthly: which of the two rules below applies. */
  monthlyMode: FormScheduleMonthlyMode | null
  /** Monthly by day: the days of the month, 1 through 31. A day past the month's end falls on the month's last day. */
  monthDays: number[]
  /** Monthly by weekday: 1 through 4, or -1 for the last. */
  nthWeek: number | null
  /** Monthly by weekday: 0 Sunday through 6 Saturday. */
  nthWeekday: number | null
  /** `YYYY-MM-DD`. The repeat count starts here, and the form does not fall due before it. */
  anchorDate: string
}

export type FormSchedules = Record<FormKey, FormSchedule>

/** The first Monday of 2026. */
const DEFAULT_ANCHOR_DATE = '2026-01-05'

function weeklyOnMonday(formKey: FormKey, label: string): FormSchedule {
  return {
    formKey,
    label,
    isActive: true,
    frequency: 'weekly',
    intervalCount: 1,
    weekdays: [1],
    monthlyMode: null,
    monthDays: [],
    nthWeek: null,
    nthWeekday: null,
    anchorDate: DEFAULT_ANCHOR_DATE
  }
}

/**
 * The rules used until `atlas.form_schedules` answers, and when it cannot be
 * read: every form weekly on Monday. The migration seeds the same four rows.
 * Intentional Peer Support Core Competencies (IPSCC); Connect, Recognize,
 * Encourage, Acknowledge, Train, and Empower (C.R.E.A.T.E.).
 */
export const DEFAULT_FORM_SCHEDULES: FormSchedules = {
  ipscc_encounter: weeklyOnMonday('ipscc_encounter', 'enrollee IPSCC survey'),
  self_reflection: weeklyOnMonday('self_reflection', 'self-reflection'),
  create_session: weeklyOnMonday('create_session', 'supervisor C.R.E.A.T.E. session'),
  supervisor_weekly_review: weeklyOnMonday('supervisor_weekly_review', 'supervisor review of a navigator')
}

export const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const
const NTH_WEEK_NAMES: Record<number, string> = { 1: 'first', 2: 'second', 3: 'third', 4: 'fourth', [-1]: 'last' }

/** The word for an `nthWeek` value; an empty string for a value outside `NTH_WEEK_VALUES`. */
export function nthWeekName(nthWeek: number): string {
  return NTH_WEEK_NAMES[nthWeek] ?? ''
}

function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

/** The local calendar day `date` is in, as `YYYY-MM-DD`. */
export function localDayKey(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
}

interface CalendarDay {
  year: number
  /** 0 January through 11 December. */
  month: number
  day: number
}

/** Reads `YYYY-MM-DD`; null for any other text and for a date the calendar does not hold (`2026-02-31`). */
function parseDayKey(key: string): CalendarDay | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2]) - 1
  const day = Number(match[3])
  const date = new Date(year, month, day)
  return date.getFullYear() === year && date.getMonth() === month && date.getDate() === day ? { year, month, day } : null
}

/** True for text `parseDayKey` reads. */
export function isDayKey(key: string): boolean {
  return parseDayKey(key) !== null
}

/** Days from 1 January 1970 to the calendar day; daylight-saving changes do not move it. */
function dayNumber({ year, month, day }: CalendarDay): number {
  return Math.round(Date.UTC(year, month, day) / DAY_MS)
}

/** Weeks run Monday through Sunday. Day number 4 is Monday 5 January 1970, the first day of week 1. */
function weekNumber(day: number): number {
  return Math.floor((day + 3) / 7)
}

function daysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate()
}

/** True when the form falls due on `date` under a daily, weekly or monthly rule that began on `anchor`. */
function fallsDueOn(schedule: FormSchedule, date: CalendarDay, anchor: CalendarDay): boolean {
  const dateNumber = dayNumber(date)
  const anchorNumber = dayNumber(anchor)
  if (dateNumber < anchorNumber) return false
  const every = schedule.intervalCount
  switch (schedule.frequency) {
    case 'hourly':
      // An hourly rule is read by `latestOccurrence` from the clock, not day by day.
      return false
    case 'daily':
      return (dateNumber - anchorNumber) % every === 0
    case 'weekly': {
      const weekday = new Date(date.year, date.month, date.day).getDay()
      return schedule.weekdays.includes(weekday) && (weekNumber(dateNumber) - weekNumber(anchorNumber)) % every === 0
    }
    case 'monthly': {
      const months = date.year * 12 + date.month - (anchor.year * 12 + anchor.month)
      if (months % every !== 0) return false
      const lastDay = daysInMonth(date.year, date.month)
      if (schedule.monthlyMode === 'day_of_month') {
        return schedule.monthDays.some((monthDay) => Math.min(monthDay, lastDay) === date.day)
      }
      if (schedule.monthlyMode === 'nth_weekday' && schedule.nthWeek !== null && schedule.nthWeekday !== null) {
        if (new Date(date.year, date.month, date.day).getDay() !== schedule.nthWeekday) return false
        return schedule.nthWeek === -1 ? date.day + 7 > lastDay : Math.ceil(date.day / 7) === schedule.nthWeek
      }
      return false
    }
    default: {
      const exhaustive: never = schedule.frequency
      return exhaustive
    }
  }
}

export interface FormOccurrence {
  /** The first moment of the occurrence: local midnight of its day, or the top of its hour block. */
  startsAt: Date
  /** Names the occurrence: its local day, or for an hourly rule its start hour in Coordinated Universal Time (UTC). */
  key: string
}

/** The furthest back `latestOccurrence` looks: the longest gap a rule the table accepts can leave, plus two months. */
const MAX_SCAN_DAYS = MAX_INTERVAL_COUNT * 31 + 62

/**
 * The latest time at or before `now` that the form fell due. Null for an
 * inactive rule, a rule that fails `formScheduleProblem`, and a rule whose
 * first occurrence is after `now`.
 */
export function latestOccurrence(schedule: FormSchedule, now: Date): FormOccurrence | null {
  if (!schedule.isActive || formScheduleProblem(schedule)) return null
  const anchor = parseDayKey(schedule.anchorDate)
  if (!anchor) return null

  if (schedule.frequency === 'hourly') {
    const anchorStart = new Date(anchor.year, anchor.month, anchor.day).getTime()
    const hoursSinceAnchor = Math.floor((now.getTime() - anchorStart) / HOUR_MS)
    if (hoursSinceAnchor < 0) return null
    const startsAt = new Date(anchorStart + Math.floor(hoursSinceAnchor / schedule.intervalCount) * schedule.intervalCount * HOUR_MS)
    return { startsAt, key: startsAt.toISOString().slice(0, 13) }
  }

  // Walks back one day at a time from today until a day the form falls due on.
  for (let back = 0; back <= MAX_SCAN_DAYS; back += 1) {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - back)
    const day: CalendarDay = { year: date.getFullYear(), month: date.getMonth(), day: date.getDate() }
    if (dayNumber(day) < dayNumber(anchor)) return null
    if (fallsDueOn(schedule, day, anchor)) return { startsAt: date, key: localDayKey(date) }
  }
  return null
}

function isWholeNumberIn(value: unknown, low: number, high: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= low && value <= high
}

/** The reason a rule cannot be saved, in words for the editor; null for a rule the table accepts. */
export function formScheduleProblem(schedule: FormSchedule): string | null {
  if (!isWholeNumberIn(schedule.intervalCount, 1, MAX_INTERVAL_COUNT)) return `repeat every 1 to ${MAX_INTERVAL_COUNT}`
  if (!isDayKey(schedule.anchorDate)) return 'choose a start date'
  switch (schedule.frequency) {
    case 'hourly':
    case 'daily':
      return null
    case 'weekly':
      return schedule.weekdays.length && schedule.weekdays.every((weekday) => isWholeNumberIn(weekday, 0, 6))
        ? null
        : 'choose at least one day of the week'
    case 'monthly':
      if (schedule.monthlyMode === 'day_of_month') {
        return schedule.monthDays.length && schedule.monthDays.every((monthDay) => isWholeNumberIn(monthDay, 1, 31))
          ? null
          : 'choose at least one day of the month'
      }
      if (schedule.monthlyMode === 'nth_weekday') {
        return NTH_WEEK_VALUES.some((value) => value === schedule.nthWeek) && isWholeNumberIn(schedule.nthWeekday, 0, 6)
          ? null
          : 'choose which weekday of the month'
      }
      return 'choose how the month repeats'
    default: {
      const exhaustive: never = schedule.frequency
      return exhaustive
    }
  }
}

function joinWords(words: string[]): string {
  if (words.length <= 1) return words.join('')
  return `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`
}

function everyUnit(count: number, unit: string): string {
  return count === 1 ? `every ${unit}` : `every ${count} ${unit}s`
}

/** The day of the month with its ordinal ending: `1st`, `22nd`, `31st`. */
function ordinalDay(day: number): string {
  const lastTwo = day % 100
  if (lastTwo >= 11 && lastTwo <= 13) return `${day}th`
  const ending = ['th', 'st', 'nd', 'rd'][day % 10] ?? 'th'
  return `${day}${ending}`
}

/** The rule as one sentence: `every 2 weeks on Monday and Thursday`. */
export function describeFormSchedule(schedule: FormSchedule): string {
  if (!schedule.isActive) return 'not scheduled'
  const problem = formScheduleProblem(schedule)
  if (problem) return problem
  switch (schedule.frequency) {
    case 'hourly':
      return everyUnit(schedule.intervalCount, 'hour')
    case 'daily':
      return everyUnit(schedule.intervalCount, 'day')
    case 'weekly': {
      const days = [...schedule.weekdays].sort((left, right) => left - right).map((weekday) => WEEKDAY_NAMES[weekday])
      return `${everyUnit(schedule.intervalCount, 'week')} on ${joinWords(days)}`
    }
    case 'monthly': {
      const every = everyUnit(schedule.intervalCount, 'month')
      if (schedule.monthlyMode === 'day_of_month') {
        const days = [...schedule.monthDays].sort((left, right) => left - right).map(ordinalDay)
        return `${every} on the ${joinWords(days)}`
      }
      return `${every} on the ${nthWeekName(schedule.nthWeek ?? 0)} ${WEEKDAY_NAMES[schedule.nthWeekday ?? 0]}`
    }
    default: {
      const exhaustive: never = schedule.frequency
      return exhaustive
    }
  }
}

function readWholeNumbers(value: unknown, low: number, high: number): number[] | null {
  if (!Array.isArray(value)) return null
  const numbers = value.map((entry) => Number(entry))
  return numbers.every((entry) => isWholeNumberIn(entry, low, high)) ? Array.from(new Set(numbers)) : null
}

/**
 * Reads one `atlas.form_schedules` row. Null for a row whose `form_key` is
 * not in `FORM_KEYS` and for a row `formScheduleProblem` rejects, so the
 * caller keeps the default rule for that form.
 */
export function parseFormSchedule(row: Record<string, unknown>): FormSchedule | null {
  const formKey = FORM_KEYS.find((key) => key === row.form_key)
  const frequency = FORM_SCHEDULE_FREQUENCIES.find((value) => value === row.frequency)
  const weekdays = readWholeNumbers(row.weekdays ?? [], 0, 6)
  const monthDays = readWholeNumbers(row.month_days ?? [], 1, 31)
  if (!formKey || !frequency || !weekdays || !monthDays) return null
  const schedule: FormSchedule = {
    formKey,
    label: typeof row.label === 'string' && row.label.trim() ? row.label.trim() : DEFAULT_FORM_SCHEDULES[formKey].label,
    isActive: row.is_active !== false,
    frequency,
    intervalCount: Number(row.interval_count),
    weekdays,
    monthlyMode: FORM_SCHEDULE_MONTHLY_MODES.find((value) => value === row.monthly_mode) ?? null,
    monthDays,
    nthWeek: row.nth_week === null || row.nth_week === undefined ? null : Number(row.nth_week),
    nthWeekday: row.nth_weekday === null || row.nth_weekday === undefined ? null : Number(row.nth_weekday),
    anchorDate: typeof row.anchor_date === 'string' ? row.anchor_date.slice(0, 10) : ''
  }
  return formScheduleProblem(schedule) ? null : schedule
}

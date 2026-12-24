/**
 * Clock and standing rules for the shift planner. The database applies the
 * same standing thresholds when a supervisor logs attendance. End of the day
 * (EOTD) is the report due near the end of a shift.
 */

export const HUDDLE_DUE_AFTER_START_MS = 10 * 60 * 1000
export const EOTD_FLASH_BEFORE_END_MS = 30 * 60 * 1000
export const EOTD_DUE_BEFORE_END_MS = 10 * 60 * 1000
export const CALLOUT_REMOVAL_COUNT = 3

export type ShiftStanding = 'clear' | 'schedule_removed' | 'separation_recommended'
export type ShiftKind = 'respite' | 'warmline'
export type ShiftStatus = 'open' | 'covered' | 'offered'
export type PillGlow = 'idle' | 'flash' | 'done'
export type CoverageDot = 'open' | 'offered' | 'covered' | null
export type DayMark = 'it_sucked' | 'good_day' | 'helpful' | 'confused'

export const DAY_MARKS: Array<{ value: DayMark; label: string }> = [
  { value: 'it_sucked', label: 'it sucked' },
  { value: 'good_day', label: 'it was a good day' },
  { value: 'helpful', label: 'i was helpful' },
  { value: 'confused', label: 'i was confused' }
]

export function dayMarkFlagsSupervision(mark: DayMark): boolean {
  return mark === 'it_sucked' || mark === 'confused'
}

/** Inside the shift, red starts 10 minutes after the start until the huddle is in. */
export function huddleGlow(nowMs: number, startsMs: number, endsMs: number, submitted: boolean): PillGlow {
  if (submitted) return 'done'
  if (nowMs < startsMs || nowMs > endsMs) return 'idle'
  if (nowMs >= startsMs + HUDDLE_DUE_AFTER_START_MS) return 'flash'
  return 'idle'
}

/** Inside the shift, red can start in the last 30 minutes. Due at 10 minutes before the end. */
export function eotdGlow(nowMs: number, startsMs: number, endsMs: number, submitted: boolean): PillGlow {
  if (submitted) return 'done'
  if (nowMs < startsMs || nowMs > endsMs) return 'idle'
  if (nowMs >= endsMs - EOTD_FLASH_BEFORE_END_MS) return 'flash'
  return 'idle'
}

export function eotdIsDue(nowMs: number, endsMs: number): boolean {
  return nowMs >= endsMs - EOTD_DUE_BEFORE_END_MS && nowMs <= endsMs
}

/**
 * 3 callouts or 1 no-call no-show removes the person from the open schedule.
 * A no-show on a stay they sourced recommends separation and does not step back down.
 */
export function standingAfterAttendance(input: {
  calloutCount: number
  noCallNoShowCount: number
  sourcedNoShow: boolean
  previous: ShiftStanding
}): ShiftStanding {
  if (input.previous === 'separation_recommended' || input.sourcedNoShow) return 'separation_recommended'
  if (input.previous === 'schedule_removed' || input.noCallNoShowCount > 0 || input.calloutCount >= CALLOUT_REMOVAL_COUNT) {
    return 'schedule_removed'
  }
  return 'clear'
}

/** Red wins over yellow, yellow over green, so a day that still has an open slot stays red. */
export function coverageDot(statuses: readonly ShiftStatus[]): CoverageDot {
  if (statuses.includes('open')) return 'open'
  if (statuses.includes('offered')) return 'offered'
  if (statuses.includes('covered')) return 'covered'
  return null
}

export function canTakeShift(input: {
  status: ShiftStatus
  assigneePersonId: string | null
  sourcedByPersonId: string | null
  viewerId: string
  standing: ShiftStanding
  unavailable: boolean
  kindAllowed: boolean
}): boolean {
  if (!input.kindAllowed || input.unavailable) return false
  if (input.status !== 'open' && input.status !== 'offered') return false
  if (input.assigneePersonId === input.viewerId) return false
  if (input.standing === 'separation_recommended') return false
  if (input.standing === 'schedule_removed' && input.sourcedByPersonId !== input.viewerId) return false
  return true
}

export function dayKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

export function dayKeyFromIso(iso: string): string {
  return dayKey(new Date(iso))
}

export interface CalendarCell {
  date: Date
  inMonth: boolean
  key: string
}

export type CalendarView = 'week' | 'month' | 'day'

/** Six Sunday-first weeks covering the month. */
export function monthGrid(year: number, monthIndex: number): CalendarCell[] {
  const first = new Date(year, monthIndex, 1)
  const start = new Date(year, monthIndex, 1 - first.getDay())
  const cells: CalendarCell[] = []
  for (let index = 0; index < 42; index += 1) {
    const date = new Date(start)
    date.setDate(start.getDate() + index)
    cells.push({ date, inMonth: date.getMonth() === monthIndex, key: dayKey(date) })
  }
  return cells
}

/** The Sunday-first week that contains `anchor`. */
export function weekRow(anchor: Date): CalendarCell[] {
  const start = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() - anchor.getDay())
  const cells: CalendarCell[] = []
  for (let index = 0; index < 7; index += 1) {
    const date = new Date(start)
    date.setDate(start.getDate() + index)
    cells.push({ date, inMonth: true, key: dayKey(date) })
  }
  return cells
}

/** The viewer's assigned shift whose window contains now. The latest start wins when two overlap. */
export function activeAssignment<T extends { assigneePersonId: string | null; startsAt: string; endsAt: string }>(
  slots: readonly T[],
  personId: string,
  nowMs: number
): T | null {
  const hits = slots.filter((slot) => {
    if (slot.assigneePersonId !== personId) return false
    const startsMs = new Date(slot.startsAt).getTime()
    const endsMs = new Date(slot.endsAt).getTime()
    return nowMs >= startsMs && nowMs <= endsMs
  })
  if (!hits.length) return null
  return hits.reduce((latest, slot) => (new Date(slot.startsAt).getTime() > new Date(latest.startsAt).getTime() ? slot : latest))
}

export function rangesOverlap(leftStart: string, leftEnd: string, rightStart: string, rightEnd: string): boolean {
  return new Date(leftStart).getTime() < new Date(rightEnd).getTime() && new Date(leftEnd).getTime() > new Date(rightStart).getTime()
}

export function touchesLocalDay(window: { startsAt: string; endsAt: string }, day: Date): boolean {
  const midnight = new Date(day.getFullYear(), day.getMonth(), day.getDate())
  const next = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1)
  return Date.parse(window.startsAt) < +next && Date.parse(window.endsAt) > +midnight
}

export function plannerRange(visibleMonth: Date, now: Date): { startIso: string; endIso: string } {
  const cells = monthGrid(visibleMonth.getFullYear(), visibleMonth.getMonth())
  const monthStart = +cells[0].date
  const last = cells[cells.length - 1].date
  const monthEnd = +new Date(last.getFullYear(), last.getMonth(), last.getDate() + 1)
  const start = new Date(Math.min(monthStart, now.getTime() - 90 * 24 * 60 * 60 * 1000))
  const end = new Date(Math.max(monthEnd, now.getTime() + 70 * 24 * 60 * 60 * 1000))
  return { startIso: start.toISOString(), endIso: end.toISOString() }
}

/** 12-hour clock with a or p, dropping :00 so 4:00 PM prints as 4p and 4:30 PM as 4:30p. */
export function compactClock(date: Date): string {
  const hours = date.getHours()
  const minutes = date.getMinutes()
  const suffix = hours < 12 ? 'a' : 'p'
  const hour12 = hours % 12 || 12
  return minutes ? `${hour12}:${String(minutes).padStart(2, '0')}${suffix}` : `${hour12}${suffix}`
}

/** Wall minutes from midnight. 1440 is the following midnight and prints as 12a. */
export function compactClockMinutes(minute: number): string {
  if (!Number.isFinite(minute)) return ''
  const wrapped = ((Math.round(minute) % 1440) + 1440) % 1440
  const hours = Math.floor(wrapped / 60)
  const minutes = wrapped % 60
  const suffix = hours < 12 ? 'a' : 'p'
  const hour12 = hours % 12 || 12
  return minutes ? `${hour12}:${String(minutes).padStart(2, '0')}${suffix}` : `${hour12}${suffix}`
}

export function hourTickLabel(hour: number): string {
  return compactClockMinutes(hour * 60)
}

export function shiftTimeLabel(startsIso: string, endsIso: string): string {
  return `${compactClock(new Date(startsIso))}-${compactClock(new Date(endsIso))}`
}

export function compactStamp(iso: string): string {
  const date = new Date(iso)
  const day = date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }).toLowerCase()
  return `${day} ${compactClock(date)}`
}

function localDayBounds(day: Date) {
  const start = new Date(day.getFullYear(), day.getMonth(), day.getDate())
  const next = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1)
  return { startMs: +start, endMs: +next }
}

function mergedDayClips(windows: readonly { startsAt: string; endsAt: string }[], day: Date) {
  const { startMs, endMs } = localDayBounds(day)
  const clips = windows.flatMap((window) => {
    const lo = Math.max(Date.parse(window.startsAt), startMs)
    const hi = Math.min(Date.parse(window.endsAt), endMs)
    return hi > lo ? [{ lo, hi }] : []
  }).sort((left, right) => left.lo - right.lo)
  const merged: Array<{ lo: number; hi: number }> = []
  for (const clip of clips) {
    const last = merged[merged.length - 1]
    // Adjacent or overlapping clips join so 5p-7p and 7p-9p print as one span.
    if (last && clip.lo <= last.hi) last.hi = Math.max(last.hi, clip.hi)
    else merged.push({ ...clip })
  }
  return { startMs, endMs, merged }
}

function spanList(clips: Array<{ lo: number; hi: number }>, endMs: number): string {
  return clips.map((clip) => {
    const startLabel = compactClock(new Date(clip.lo))
    const endLabel = clip.hi >= endMs ? '12a' : compactClock(new Date(clip.hi))
    return `${startLabel}-${endLabel}`
  }).join(', ')
}

/** Off-hours that fall on this local day. A window covering midnight to midnight prints as Blocked. */
export function dayOffLabel(windows: readonly { startsAt: string; endsAt: string }[], day: Date): string | null {
  const hours = dayOffHoursLabel(windows, day)
  if (!hours) return null
  return hours === 'Blocked' ? 'Blocked' : `off ${hours}`
}

/** Blocked hours on this local day, without the off prefix. A full local day prints as Blocked. */
export function dayOffHoursLabel(windows: readonly { startsAt: string; endsAt: string }[], day: Date): string | null {
  const { startMs, endMs, merged } = mergedDayClips(windows, day)
  if (!merged.length) return null
  if (merged.length === 1 && merged[0].lo <= startMs && merged[0].hi >= endMs) return 'Blocked'
  return spanList(merged, endMs)
}

/** Open hours left after unavailability on this local day. A fully open or fully blocked day returns null. */
export function dayOpenLabel(windows: readonly { startsAt: string; endsAt: string }[], day: Date): string | null {
  const { startMs, endMs, merged } = mergedDayClips(windows, day)
  if (!merged.length) return null
  if (merged.length === 1 && merged[0].lo <= startMs && merged[0].hi >= endMs) return null
  const open: Array<{ lo: number; hi: number }> = []
  let cursor = startMs
  for (const clip of merged) {
    if (clip.lo > cursor) open.push({ lo: cursor, hi: clip.lo })
    cursor = Math.max(cursor, clip.hi)
  }
  if (cursor < endMs) open.push({ lo: cursor, hi: endMs })
  return open.length ? spanList(open, endMs) : null
}

export function coversLocalDay(window: { startsAt: string; endsAt: string }, day: Date): boolean {
  const { startMs, endMs } = localDayBounds(day)
  return Date.parse(window.startsAt) <= startMs && Date.parse(window.endsAt) >= endMs
}

export function dayHeading(date: Date): string {
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }).toLowerCase()
}

export function monthHeading(date: Date): string {
  return date.toLocaleDateString(undefined, { month: 'short', year: 'numeric' }).toLowerCase()
}

export function statusLabel(status: ShiftStatus): string {
  if (status === 'covered') return 'scheduled'
  if (status === 'offered') return 'offered up'
  return 'open'
}

export function toLocalInput(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}T${hours}:${minutes}`
}

export function fromLocalInput(value: string): string | null {
  if (!value) return null
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return null
  return parsed.toISOString()
}

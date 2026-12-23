import type { AvailabilityBlock, AvailabilitySet } from '../../data-access/shiftPlannerRepository'
import { compactClockMinutes } from '../../domain/shiftPlannerRules'

export const DAY = 1440
export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const
const DAY_MS = DAY * 60_000
const serial = (date: string) => Date.parse(`${date}T00:00:00Z`) / DAY_MS
export const daysApart = (first: string, last: string) => serial(last) - serial(first)
export const addDays = (date: string, days: number) => new Date((serial(date) + days) * DAY_MS).toISOString().slice(0, 10)
export const validDate = (date: string) => /^\d{4}-\d\d-\d\d$/.test(date) && Number.isFinite(serial(date)) && addDays(date, 0) === date
export const weekday = (date: string) => (new Date(serial(date) * DAY_MS).getUTCDay() + 6) % 7
export const monday = (date: string) => addDays(date, -weekday(date))
const onOrAfter = (date: string, day: number) => addDays(date, (day - weekday(date) + 7) % 7)
export const deviceZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
export const emptySet = (): AvailabilitySet => ({ id: null, label: '', zone: deviceZone(), weekly: false, until_date: null, blocks: [] })
export const newBlock = (date: string, allDay = false): AvailabilityBlock => ({
  local_date: date, start_minute: allDay ? 0 : 540, end_minute: allDay ? DAY : 600, all_day: allDay
})

export function validZone(zone: string) {
  try { return Boolean(zone && new Intl.DateTimeFormat('en', { timeZone: zone })) } catch { return false }
}

export const clock = (minute: number) => Number.isFinite(minute)
  ? `${String(Math.floor(minute / 60) % 24).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}` : ''
export const minutes = (clock: string) => /^\d\d:\d\d$/.test(clock) ? Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3)) : NaN
const duration = (n: number) => [n >= 60 && `${Math.floor(n / 60)}h`, n % 60 !== 0 && `${n % 60}m`].filter(Boolean).join(' ')
export function blockLabel(b: AvailabilityBlock) {
  if (b.all_day) return 'All day · 24h'
  if (!validMinutes(b)) return 'Set start and end times'
  return `${compactClockMinutes(b.start_minute)}-${compactClockMinutes(b.end_minute)}${b.end_minute >= DAY ? ' +1d' : ''} · ${duration(b.end_minute - b.start_minute)}`
}

const validMinutes = (b: AvailabilityBlock) => Number.isInteger(b.start_minute) && Number.isInteger(b.end_minute)
  && b.start_minute >= 0 && b.start_minute < DAY && b.end_minute > b.start_minute && b.end_minute <= b.start_minute + DAY
  && (!b.all_day || (b.start_minute === 0 && b.end_minute === DAY))

export function patternError(s: AvailabilitySet) {
  if (!s.blocks.length) return 'Draw a block or add one in the day editor.'
  if (!validZone(s.zone)) return 'Choose a recognized time zone.'
  if (s.blocks.some(b => !validDate(b.local_date) || !validMinutes(b))) return 'Each block needs a first date and a later end, within 24 hours. For overnight times, select “Ends next day”.'
  if (s.until_date && (!s.weekly || !validDate(s.until_date) || s.blocks.some(b => b.local_date > s.until_date!))) return 'Until must include the first date of every block.'
  return ''
}

export function firstDate(s: AvailabilitySet, fallback: string) {
  return s.blocks.reduce((first, b) => validDate(b.local_date) && (!first || b.local_date < first) ? b.local_date : first, '') || fallback
}

// Each block keeps its weekday and its extra weeks beyond the first matching weekday.
export function rebase(blocks: AvailabilityBlock[], from: string, next: string) {
  return blocks.map(b => {
    const day = weekday(b.local_date)
    return { ...b, local_date: addDays(onOrAfter(next, day), daysApart(onOrAfter(from, day), b.local_date)) }
  })
}

export function copyToDays(b: AvailabilityBlock, days: number[], from: string, existing: AvailabilityBlock[]) {
  const floor = monday(b.local_date) < from ? from : monday(b.local_date)
  return [...new Set(days)].filter(d => d !== weekday(b.local_date)).map(d => ({ ...b, local_date: onOrAfter(floor, d) }))
    .filter(copy => !existing.some(other => other.local_date === copy.local_date && other.start_minute === copy.start_minute
      && other.end_minute === copy.end_minute && other.all_day === copy.all_day))
}

export function occurs(s: AvailabilitySet, b: AvailabilityBlock, date: string) {
  const delta = daysApart(b.local_date, date)
  return delta >= 0 && (delta === 0 || (s.weekly && delta % 7 === 0)) && (!s.until_date || date <= s.until_date)
}

export interface Segment { start: number; end: number }
export interface BlockSegment extends Segment { index: number; occurrence: string; first: boolean; last: boolean }
export function blocksOnDay(set: AvailabilitySet, date: string): BlockSegment[] {
  const previous = addDays(date, -1)
  return set.blocks.flatMap((b, index) => {
    if (!validMinutes(b)) return []
    const parts: BlockSegment[] = []
    if (b.end_minute > DAY && occurs(set, b, previous)) parts.push({ index, occurrence: previous, start: 0, end: b.end_minute - DAY, first: false, last: true })
    if (occurs(set, b, date)) parts.push({ index, occurrence: date, start: b.start_minute, end: Math.min(DAY, b.end_minute), first: true, last: b.end_minute <= DAY })
    return parts
  })
}

export function lanes<T extends Segment>(segments: T[]) {
  const ends: number[] = []
  return [...segments].sort((a, b) => a.start - b.start || b.end - a.end).map(s => {
    let lane = ends.findIndex(end => end <= s.start)
    if (lane === -1) lane = ends.length
    ends[lane] = s.end
    return { ...s, lane }
  })
}

export type Drag = { mode: 'create'; anchor: number }
  | { mode: 'move' | 'start' | 'end'; anchor: number; original: AvailabilityBlock; occurrence: string }

// Drag coordinates count wall minutes from Monday; existing dates move by the edit delta, not to the viewed occurrence.
export function dragBlock(week: string, drag: Drag, point: number): AvailabilityBlock {
  const snap = (n: number) => Math.round(n / 15) * 15
  const bounded = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))
  const withinWeek = (n: number) => bounded(n, 0, 7 * DAY)
  if (drag.mode === 'create') {
    const anchor = bounded(snap(drag.anchor), 0, 7 * DAY - 15)
    const next = bounded(withinWeek(snap(point)), anchor - DAY, anchor + DAY)
    const start = Math.min(anchor, next)
    const end = next === anchor ? anchor + 15 : Math.max(anchor, next)
    return { local_date: addDays(week, Math.floor(start / DAY)), start_minute: start % DAY, end_minute: start % DAY + end - start, all_day: false }
  }
  const b = drag.original
  const delta = snap(point - drag.anchor)
  if (!delta) return b
  const day = daysApart(week, drag.occurrence)
  const oldStart = day * DAY + b.start_minute
  const oldEnd = day * DAY + b.end_minute
  const start = drag.mode === 'end' ? oldStart : drag.mode === 'start'
    ? bounded(snap(oldStart + delta), oldEnd - DAY, oldEnd - 1)
    : b.all_day ? oldStart + (Math.floor(withinWeek(Math.min(point, 7 * DAY - 1)) / DAY) - Math.floor(drag.anchor / DAY)) * DAY
      : bounded(snap(oldStart + delta), -DAY + 1, 7 * DAY - 1)
  const end = drag.mode === 'move' ? start + oldEnd - oldStart : drag.mode === 'start' ? oldEnd : bounded(snap(oldEnd + delta), start + 1, start + DAY)
  const offset = Math.floor(start / DAY)
  return {
    local_date: addDays(b.local_date, offset - day), start_minute: start - offset * DAY,
    end_minute: end - offset * DAY, all_day: b.all_day && end - start === DAY && start % DAY === 0
  }
}

export function previewRange(set: AvailabilitySet, week: string) {
  const first = firstDate(set, week)
  const last = set.blocks.reduce((d, b) => b.local_date > d ? b.local_date : d, first)
  const from = set.weekly && first < week && (!set.until_date || set.until_date >= week) ? week : first
  const end = set.weekly ? set.until_date || addDays(from, 89) : last
  const spill = set.blocks.some(b => b.end_minute > DAY)
  return { from, through: spill ? addDays(end, 1) : end }
}

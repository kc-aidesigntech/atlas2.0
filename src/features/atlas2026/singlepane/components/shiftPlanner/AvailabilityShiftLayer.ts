import type { ShiftBoard } from '../../data-access/shiftPlannerRepository'
import { compactClockMinutes } from '../../domain/shiftPlannerRules'
import { addDays, DAY, validZone, WEEKDAYS, type Segment } from './AvailabilityModel'

export interface HeldShift { id: string; label: string; startsAt: string; endsAt: string }
export interface ShiftSegment extends Segment { id: string; label: string; span: string }
export interface ClockChange extends Segment { label: string }

export function boardRange(week: string) {
  return { start: `${addDays(week, -1)}T00:00:00Z`, end: `${addDays(week, 8)}T00:00:00Z` }
}

export function heldShifts(board?: ShiftBoard) {
  return board?.personId ? board.slots.filter(s => s.assigneePersonId === board.personId && s.status !== 'open') : []
}

export function shiftSpan(shift: HeldShift, zone: string) {
  const day = new Intl.DateTimeFormat(undefined, { timeZone: zone, weekday: 'short', month: 'short', day: 'numeric' })
  const clock = (iso: string) => {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: 'numeric', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(iso))
    const hour = Number(parts.find(part => part.type === 'hour')?.value ?? 0) % 24
    const minute = Number(parts.find(part => part.type === 'minute')?.value ?? 0)
    return compactClockMinutes(hour * 60 + minute)
  }
  return `${day.format(new Date(shift.startsAt))} ${clock(shift.startsAt)}-${day.format(new Date(shift.endsAt))} ${clock(shift.endsAt)}`
}

// Each run ends at the instant the offset changes. A shift in a repeated hour draws both real pieces.
function zoneRuns(week: string, zone: string) {
  const fmt = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'longOffset' })
  function offset(t: number) {
    const text = fmt.formatToParts(t).find(part => part.type === 'timeZoneName')!.value
    const match = /([+-])(\d\d):(\d\d)(?::(\d\d))?/.exec(text)
    return match ? (match[1] === '-' ? -1 : 1) * (Number(match[2]) * 3600 + Number(match[3]) * 60 + Number(match[4] ?? 0)) * 1000 : 0
  }
  const range = boardRange(week)
  let start = Date.parse(range.start)
  const end = Date.parse(range.end)
  const result: { start: number; end: number; offset: number }[] = []
  let current = offset(start)
  for (let probe = start + 6 * 3_600_000; probe <= end; probe += 6 * 3_600_000) {
    const next = offset(probe)
    if (next === current) continue
    let lo = probe - 6 * 3_600_000
    let hi = probe
    while (hi - lo > 1) {
      const mid = Math.floor((lo + hi) / 2)
      if (offset(mid) === current) lo = mid
      else hi = mid
    }
    result.push({ start, end: hi, offset: current })
    start = hi
    current = next
  }
  result.push({ start, end, offset: current })
  return result
}

export function clockChangeRows(week: string, zone: string): ClockChange[][] {
  const rows = Array.from({ length: 7 }, (): ClockChange[] => [])
  if (!validZone(zone)) return rows
  const base = Date.parse(`${week}T00:00:00Z`)
  const runs = zoneRuns(week, zone)
  for (let i = 1; i < runs.length; i++) {
    const before = (runs[i].start + runs[i - 1].offset - base) / 60_000
    const after = (runs[i].start + runs[i].offset - base) / 60_000
    for (let day = 0; day < 7; day++) {
      const start = Math.max(0, Math.min(before, after) - day * DAY)
      const end = Math.min(DAY, Math.max(before, after) - day * DAY)
      if (end <= start) continue
      const span = `${compactClockMinutes(Math.floor(start))}-${end === DAY ? '12a' : compactClockMinutes(Math.ceil(end))}`
      const label = `${WEEKDAYS[day]} ${span}: ${after > before ? 'skipped by the clock; those wall times do not occur.' : 'repeated by the clock; unavailable times use the later occurrence.'}`
      rows[day].push({ start, end, label })
    }
  }
  return rows
}

export function shiftRows(shifts: HeldShift[], week: string, zone: string): ShiftSegment[][] {
  const rows = Array.from({ length: 7 }, (): ShiftSegment[] => [])
  if (!shifts.length || !validZone(zone)) return rows
  const base = Date.parse(`${week}T00:00:00Z`)
  const runs = zoneRuns(week, zone)
  for (const shift of shifts) {
    const lo = Date.parse(shift.startsAt)
    const hi = Date.parse(shift.endsAt)
    if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi <= lo) continue
    for (const run of runs) {
      const first = Math.max(run.start, lo)
      const last = Math.min(run.end, hi)
      if (first >= last) continue
      const wallStart = (first + run.offset - base) / 60_000
      const wallEnd = (last + run.offset - base) / 60_000
      for (let day = 0; day < 7; day++) {
        const start = Math.max(0, wallStart - day * DAY)
        const end = Math.min(DAY, wallEnd - day * DAY)
        if (end > start) rows[day].push({ id: shift.id, label: shift.label, span: shiftSpan(shift, zone), start, end })
      }
    }
  }
  return rows
}

/**
 * Checks the shift planner clock and standing rules against the same thresholds
 * the database applies. End of the day (EOTD) flashes in the last 30 minutes.
 */
import assert from 'node:assert/strict'
import {
  CALLOUT_REMOVAL_COUNT,
  EOTD_DUE_BEFORE_END_MS,
  EOTD_FLASH_BEFORE_END_MS,
  HUDDLE_DUE_AFTER_START_MS,
  activeAssignment,
  canTakeShift,
  coverageDot,
  dayKey,
  eotdGlow,
  eotdIsDue,
  huddleGlow,
  monthGrid,
  plannerRange,
  standingAfterAttendance,
  compactClock,
  compactClockMinutes,
  coversLocalDay,
  dayOffLabel,
  dayOffHoursLabel,
  dayOpenLabel,
  hourTickLabel,
  shiftTimeLabel,
  touchesLocalDay,
  weekRow
} from '../src/features/atlas2026/calendar/domain/shiftPlannerRules.ts'

const start = Date.parse('2026-12-04T15:00:00.000Z')
const end = start + 8 * 60 * 60 * 1000

assert.equal(huddleGlow(start + HUDDLE_DUE_AFTER_START_MS - 1, start, end, false), 'idle')
assert.equal(huddleGlow(start + HUDDLE_DUE_AFTER_START_MS, start, end, false), 'flash')
assert.equal(huddleGlow(start + HUDDLE_DUE_AFTER_START_MS, start, end, true), 'done')
assert.equal(huddleGlow(start - 1, start, end, false), 'idle')

assert.equal(eotdGlow(end - EOTD_FLASH_BEFORE_END_MS - 1, start, end, false), 'idle')
assert.equal(eotdGlow(end - EOTD_FLASH_BEFORE_END_MS, start, end, false), 'flash')
assert.equal(eotdGlow(end - EOTD_DUE_BEFORE_END_MS, start, end, false), 'flash')
assert.equal(eotdIsDue(end - EOTD_DUE_BEFORE_END_MS, end), true)
assert.equal(eotdIsDue(end - EOTD_DUE_BEFORE_END_MS - 1, end), false)
assert.equal(eotdGlow(end - 1, start, end, true), 'done')
assert.equal(eotdGlow(end + 1, start, end, false), 'idle')

const clearAttendance = { calloutCount: 0, noCallNoShowCount: 0, sourcedNoShow: false, previous: 'clear' } as const
assert.equal(standingAfterAttendance({ ...clearAttendance, calloutCount: CALLOUT_REMOVAL_COUNT - 1 }), 'clear')
assert.equal(standingAfterAttendance({ ...clearAttendance, calloutCount: CALLOUT_REMOVAL_COUNT }), 'schedule_removed')
assert.equal(standingAfterAttendance({ ...clearAttendance, noCallNoShowCount: 1 }), 'schedule_removed')
assert.equal(standingAfterAttendance({ ...clearAttendance, noCallNoShowCount: 1, sourcedNoShow: true, previous: 'schedule_removed' }), 'separation_recommended')
assert.equal(standingAfterAttendance({ ...clearAttendance, previous: 'separation_recommended' }), 'separation_recommended')

assert.equal(coverageDot([]), null)
assert.equal(coverageDot(['covered', 'offered']), 'offered')
assert.equal(coverageDot(['covered', 'offered', 'open']), 'open')

const slot = {
  assigneePersonId: 'person-a',
  startsAt: new Date(start).toISOString(),
  endsAt: new Date(end).toISOString(),
  status: 'offered' as const,
  sourcedByPersonId: null
}
assert.equal(activeAssignment([slot], 'person-a', start + 1000)?.status, 'offered')
assert.equal(activeAssignment([slot], 'person-b', start + 1000), null)
assert.equal(canTakeShift({ ...slot, viewerId: 'person-a', standing: 'clear', unavailable: false, kindAllowed: true }), false)

const openForRemovedStaff = {
  status: 'open',
  assigneePersonId: null,
  sourcedByPersonId: null,
  viewerId: 'person-b',
  standing: 'schedule_removed',
  unavailable: false,
  kindAllowed: true
} as const
assert.equal(canTakeShift({ ...openForRemovedStaff, sourcedByPersonId: 'person-b' }), true)
assert.equal(canTakeShift(openForRemovedStaff), false)

const week = weekRow(new Date(2026, 11, 4))
assert.equal(week.length, 7)
assert.equal(week[0].date.getDay(), 0)
assert.equal(week[0].key, dayKey(new Date(2026, 10, 29)))
assert.equal(week[5].key, '2026-12-04')
assert.equal(week.every((cell) => cell.inMonth), true)

const overnight = {
  startsAt: new Date(2027, 2, 13, 23).toISOString(),
  endsAt: new Date(2027, 2, 15, 0).toISOString()
}
assert.equal(touchesLocalDay(overnight, new Date(2027, 2, 13)), true)
assert.equal(touchesLocalDay(overnight, new Date(2027, 2, 14)), true)
assert.equal(touchesLocalDay(overnight, new Date(2027, 2, 15)), false)
for (const year of [2023, 2029]) {
  const cells = monthGrid(year, 1)
  const range = plannerRange(new Date(year, 1, 15), new Date(2026, 11, 18))
  assert.ok(+new Date(range.startIso) <= +cells[0].date)
  const last = cells[cells.length - 1].date
  assert.ok(+new Date(range.endIso) >= +new Date(last.getFullYear(), last.getMonth(), last.getDate() + 1))
}

assert.equal(compactClock(new Date(2026, 11, 15, 16, 0)), '4p')
assert.equal(compactClock(new Date(2026, 11, 15, 16, 30)), '4:30p')
assert.equal(compactClock(new Date(2026, 11, 15, 8, 0)), '8a')
assert.equal(compactClockMinutes(0), '12a')
assert.equal(compactClockMinutes(12 * 60), '12p')
assert.equal(compactClockMinutes(1440), '12a')
assert.equal(hourTickLabel(0), '12a')
assert.equal(hourTickLabel(13), '1p')
assert.equal(shiftTimeLabel(new Date(2026, 11, 15, 16, 0).toISOString(), new Date(2026, 11, 15, 16, 30).toISOString()), '4p-4:30p')
assert.equal(shiftTimeLabel(new Date(2026, 11, 15, 8, 0).toISOString(), new Date(2026, 11, 15, 21, 0).toISOString()), '8a-9p')

const tuesday = new Date(2026, 11, 15)
const evening = { startsAt: new Date(2026, 11, 15, 17).toISOString(), endsAt: new Date(2026, 11, 15, 21).toISOString() }
const allDay = { startsAt: new Date(2026, 11, 19).toISOString(), endsAt: new Date(2026, 11, 20).toISOString() }
assert.equal(dayOffLabel([evening], tuesday), 'off 5p-9p')
assert.equal(dayOffLabel([allDay], new Date(2026, 11, 19)), 'Blocked')
assert.equal(coversLocalDay(allDay, new Date(2026, 11, 19)), true)
assert.equal(coversLocalDay(evening, tuesday), false)
assert.equal(dayOffLabel([evening], new Date(2026, 11, 16)), null)
assert.equal(dayOffHoursLabel([evening], tuesday), '5p-9p')
assert.equal(dayOpenLabel([evening], tuesday), '12a-5p, 9p-12a')
assert.equal(dayOpenLabel([allDay], new Date(2026, 11, 19)), null)
assert.equal(dayOffHoursLabel([allDay], new Date(2026, 11, 19)), 'Blocked')
assert.equal(dayOpenLabel([], tuesday), null)
assert.equal(dayOpenLabel([evening], new Date(2026, 11, 16)), null)
const splitMorning = { startsAt: new Date(2026, 11, 15, 8).toISOString(), endsAt: new Date(2026, 11, 15, 12).toISOString() }
assert.equal(dayOpenLabel([splitMorning, evening], tuesday), '12a-8a, 12p-5p, 9p-12a')
assert.equal(dayOffHoursLabel([splitMorning, evening], tuesday), '8a-12p, 5p-9p')

console.log('shift planner rules ok')

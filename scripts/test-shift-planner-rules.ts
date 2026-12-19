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
  touchesLocalDay,
  weekRow
} from '../src/features/atlas2026/singlepane/domain/shiftPlannerRules.ts'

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

assert.equal(standingAfterAttendance({ calloutCount: CALLOUT_REMOVAL_COUNT - 1, noCallNoShowCount: 0, sourcedNoShow: false, previous: 'clear' }), 'clear')
assert.equal(standingAfterAttendance({ calloutCount: CALLOUT_REMOVAL_COUNT, noCallNoShowCount: 0, sourcedNoShow: false, previous: 'clear' }), 'schedule_removed')
assert.equal(standingAfterAttendance({ calloutCount: 0, noCallNoShowCount: 1, sourcedNoShow: false, previous: 'clear' }), 'schedule_removed')
assert.equal(standingAfterAttendance({ calloutCount: 0, noCallNoShowCount: 1, sourcedNoShow: true, previous: 'schedule_removed' }), 'separation_recommended')
assert.equal(standingAfterAttendance({ calloutCount: 0, noCallNoShowCount: 0, sourcedNoShow: false, previous: 'separation_recommended' }), 'separation_recommended')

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

assert.equal(canTakeShift({
  status: 'offered',
  assigneePersonId: 'person-a',
  sourcedByPersonId: null,
  viewerId: 'person-a',
  standing: 'clear',
  unavailable: false,
  kindAllowed: true
}), false)
assert.equal(canTakeShift({
  status: 'open',
  assigneePersonId: null,
  sourcedByPersonId: 'person-b',
  viewerId: 'person-b',
  standing: 'schedule_removed',
  unavailable: false,
  kindAllowed: true
}), true)
assert.equal(canTakeShift({
  status: 'open',
  assigneePersonId: null,
  sourcedByPersonId: null,
  viewerId: 'person-b',
  standing: 'schedule_removed',
  unavailable: false,
  kindAllowed: true
}), false)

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

console.log('shift planner rules ok')

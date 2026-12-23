import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { build } from 'esbuild'

const dir = fileURLToPath(new URL('../src/features/atlas2026/singlepane/components/shiftPlanner/', import.meta.url))
const bundle = await build({ stdin: { contents: "export * from './AvailabilityModel';export * from './AvailabilityShiftLayer'", resolveDir: dir },
  write: false, format: 'esm', platform: 'node', bundle: true })
const {
  DAY, addDays, blockLabel, blocksOnDay, boardRange, clockChangeRows, copyToDays, dragBlock, heldShifts, lanes, monday, newBlock,
  patternError, previewRange, rebase, shiftRows, validDate
} = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)

const mon = '2026-12-14'
const wed = addDays(mon, 2)
const block = (date, start, end) => ({ ...newBlock(date), start_minute: start, end_minute: end })
const set = (blocks, more = {}) => ({ id: 'existing', label: 'Classes', weekly: true, zone: 'America/New_York', until_date: null, blocks, ...more })
const slot = (id, startsAt, endsAt) => ({ id, label: id, startsAt, endsAt })

test('calendar rows use civil dates across year, leap day and clock changes', () => {
  assert.equal(monday('2027-01-03'), '2026-12-28')
  assert.equal(addDays('2028-02-28', 2), '2028-03-01')
  assert.equal(addDays('2026-03-07', 2), '2026-03-09')
  assert.equal(validDate('2026-02-30'), false)
  assert.equal(validDate(''), false)
})

test('mixed starting dates, exact minutes and overlapping intervals survive projection', () => {
  const blocks = [block(mon, 481, 724), block(addDays(mon, 7), 500, 699), block(wed, 510, 570)]
  const s = set(blocks)
  const before = structuredClone(s)
  assert.deepEqual(blocksOnDay(s, mon).map(p => p.index), [0])
  assert.deepEqual(lanes(blocksOnDay(s, addDays(mon, 7))).map(p => p.lane), [0, 1])
  assert.deepEqual(blocksOnDay(s, addDays(wed, 1)), [])
  assert.equal(blockLabel(blocks[0]), '8:01a-12:04p · 4h 3m')
  assert.deepEqual(s, before)
  assert.deepEqual(rebase(blocks, mon, wed).map(b => b.local_date), ['2026-12-21', '2026-12-28', wed])
  assert.deepEqual(rebase(blocks, mon, mon), blocks)
})

test('one-offs do not repeat and inclusive Sunday overnight reaches Monday even after Until', () => {
  const sunday = addDays(mon, 6), night = block(sunday, 1379, 1527)
  const s = set([night], { until_date: sunday })
  assert.deepEqual(blocksOnDay(s, sunday), [{ index: 0, occurrence: sunday, start: 1379, end: DAY, first: true, last: false }])
  assert.deepEqual(blocksOnDay(s, addDays(sunday, 1)), [{ index: 0, occurrence: sunday, start: 0, end: 87, first: false, last: true }])
  assert.deepEqual(blocksOnDay(s, addDays(sunday, 7)), [])
  assert.deepEqual(blocksOnDay(set([night], { weekly: false }), addDays(sunday, 7)), [])
  assert.equal(blocksOnDay(set([newBlock(mon, true)]), addDays(mon, 1)).length, 0)
})

test('drawing, clicking, moving and resizing are chronological and preserve unrelated first dates', () => {
  assert.deepEqual(dragBlock(mon, { mode: 'create', anchor: 720 }, 479), block(mon, 480, 720))
  assert.deepEqual(dragBlock(mon, { mode: 'create', anchor: 480 }, 480), block(mon, 480, 495))
  assert.deepEqual(dragBlock(mon, { mode: 'create', anchor: 1380 }, DAY + 45), block(mon, 1380, 1485))
  const original = block('2026-12-02', 487, 723)
  const drag = { mode: 'move', anchor: 2 * DAY + 510, original, occurrence: wed }
  assert.equal(dragBlock(mon, drag, drag.anchor + 1), original)
  assert.deepEqual(dragBlock(mon, drag, drag.anchor + DAY + 30), block('2026-12-03', 510, 746))
  assert.deepEqual(dragBlock(mon, { ...drag, mode: 'start' }, drag.anchor + 30), block(original.local_date, 510, 723))
  assert.deepEqual(dragBlock(mon, { ...drag, mode: 'end' }, drag.anchor + 30), block(original.local_date, 487, 750))
  const overnight = block(addDays(mon, -1), 1410, 1500)
  assert.deepEqual(dragBlock(mon, { mode: 'end', original: overnight, anchor: 60, occurrence: overnight.local_date }, 120),
    block(overnight.local_date, 1410, 1560))
  const all = newBlock(mon, true)
  assert.deepEqual(dragBlock(mon, { mode: 'move', original: all, anchor: 100, occurrence: mon }, DAY + 200), newBlock(addDays(mon, 1), true))
})

test('copy is additive, retains minute precision, and does not create duplicates or pre-start days', () => {
  const source = block(wed, 1327, 1523)
  const existing = [source, { ...source, local_date: addDays(wed, 2) }]
  assert.deepEqual(copyToDays(source, [0, 0, 2, 4], wed, existing), [{ ...source, local_date: addDays(mon, 7) }])
  assert.equal(existing.length, 2)
})

test('preview covers the term, noncontiguous one-offs and final overnight spill, with explicit open-ended horizon', () => {
  const first = block(mon, 1380, 1500)
  const far = addDays(mon, 45)
  assert.deepEqual(previewRange(set([first], { until_date: far }), mon), { from: mon, through: addDays(far, 1) })
  assert.deepEqual(previewRange(set([first, block(far, 9, 10)], { weekly: false }), mon), { from: mon, through: addDays(far, 1) })
  assert.deepEqual(previewRange(set([block(mon, 9, 10)]), mon), { from: mon, through: addDays(mon, 89) })
  assert.equal(patternError(set([first])), '')
  assert.ok(patternError(set([first], { until_date: addDays(mon, -1) })))
  assert.ok(patternError(set([first], { zone: 'Not/A_Timezone' })))
  assert.ok(patternError(set([block(mon, 123, 123)])))
  assert.ok(patternError(set([block(mon, 123, 123 + DAY + 1)])))
})

test('published overlay includes only the viewer’s covered and offered shifts', () => {
  const mine = { status: 'covered', assigneePersonId: 'p' }
  const offered = { status: 'offered', assigneePersonId: 'p' }
  assert.deepEqual(heldShifts({ personId: 'p', slots: [mine, offered, { ...mine, assigneePersonId: 'q' }, { ...mine, status: 'open' }] }), [mine, offered])
  assert.deepEqual(heldShifts(undefined), [])
  assert.deepEqual(boardRange(mon), { start: '2026-12-13T00:00:00Z', end: '2026-12-22T00:00:00Z' })
})

test('overlay uses set zone, including half-hour offsets, midnight clipping and exact interval endpoints', () => {
  const india = shiftRows([slot('overnight', '2026-12-14T18:00Z', '2026-12-14T19:00Z')], mon, 'Asia/Kolkata')
  assert.deepEqual(india.slice(0, 2).flatMap(rows => rows.map(s => [s.start, s.end])), [[1410, DAY], [0, 30]])
  const atEdge = shiftRows([slot('end', '2026-12-13T23:00Z', '2026-12-14T00:00Z')], mon, 'UTC')
  assert.equal(atEdge.flat().length, 0)
})

test('spring-forward gap stays empty and the repeated fall-back hour appears twice', () => {
  const [gap] = clockChangeRows('2026-03-02', 'America/New_York')[6]
  assert.deepEqual([gap.start, gap.end], [120, 180])
  assert.match(gap.label, /skipped/)
  const [fold] = clockChangeRows('2026-10-26', 'America/New_York')[6]
  assert.deepEqual([fold.start, fold.end], [60, 120])
  assert.match(fold.label, /later occurrence/)
  assert.deepEqual(clockChangeRows(mon, 'UTC').flat(), [])
  const spring = shiftRows([slot('spring', '2026-03-08T06:30Z', '2026-03-08T07:30Z')], '2026-03-02', 'America/New_York')[6]
  assert.deepEqual(spring.map(s => [s.start, s.end]), [[90, 120], [180, 210]])
  const fall = shiftRows([slot('fall', '2026-11-01T05:30Z', '2026-11-01T06:45Z')], '2026-10-26', 'America/New_York')[6]
  assert.deepEqual(fall.map(s => [s.start, s.end]), [[90, 120], [60, 105]])
  assert.deepEqual(lanes(fall).map(s => s.lane), [0, 1])
})

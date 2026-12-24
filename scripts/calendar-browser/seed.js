export const viewer = new URL(location.href).searchParams.get('viewer') ?? 'employee'
export const id = n => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`
export const staff = [
  { person_id: id(1), display_name: 'Alex Rivers', standing: 'clear', tier_key: 't3a' },
  { person_id: id(2), display_name: 'Blair Chen', standing: 'clear', tier_key: 't2b' },
  { person_id: id(3), display_name: 'Chris Moss', standing: 'clear', tier_key: 't4' },
]
export const person = staff[viewer === 'scheduler' ? 2 : 0]
export const account = person.person_id
export const block = (day, start, end) => ({
  local_date: `2026-12-${day}`, start_minute: start, end_minute: end, all_day: start === 0 && end === 1440,
})
const shift = (n, kind, label, owner, day, start, end) => ({
  id: id(n), kind, label, assignee_person_id: owner?.person_id ?? null,
  assignee_name: owner?.display_name ?? null, assignee_tier_key: owner?.tier_key ?? null,
  starts_at: `2026-12-${day}T${start}:00Z`,
  ends_at: `2026-12-${day}T${end}:00Z`, status: owner ? 'covered' : 'open',
  note: null, sourced_by_person_id: null, completed_at: null,
  on_call_person_id: null, on_call_name: null, on_call_tier_key: null,
})
const savedSet = (n, label, blocks, weekly = true) => ({
  id: id(n), label, blocks, zone: 'UTC', weekly, until_date: weekly ? '2027-02-28' : null,
  effective_from: blocks[0].local_date,
})
export function seed() {
  const example = new URL(location.href).searchParams.has('example')
  const [alex, blair] = staff
  const sets = [
    savedSet(20, 'Family evenings', [block(15, 17 * 60, 21 * 60), block(17, 17 * 60, 21 * 60)]),
    savedSet(21, 'Holiday travel', [block(19, 0, 1440)], false),
  ]
  if (example) sets.unshift(savedSet(22, 'Winter classes & family time', [
    block(14, 480, 720), block(15, 1020, 1260), block(16, 480, 720),
    block(17, 1020, 1260), block(18, 780, 960), block(19, 0, 1440),
    block(20, 600, 780),
  ]))
  return {
    slots: [
      shift(10, 'respite', 'Morning respite', alex, 14, '09:00', '13:00'),
      shift(11, 'warmline', 'Peer check-ins', alex, 16, '10:00', '14:00'),
      shift(12, 'respite', 'Following Monday respite', alex, 21, '09:00', '13:00'),
      shift(13, 'warmline', 'Evening warm line', blair, 14, '17:00', '21:00'),
      shift(14, 'respite', 'Open respite', null, 15, '13:00', '17:00'),
      shift(15, 'warmline', 'Afternoon warm line', alex, 18, '13:30', '17:30'),
      { ...shift(16, 'respite', 'Sunday respite', blair, 20, '09:00', '13:00'),
        on_call_person_id: alex.person_id, on_call_name: alex.display_name, on_call_tier_key: alex.tier_key },
      shift(17, 'warmline', 'Sunday warm line', blair, 20, '17:00', '21:00'),
    ],
    sets: { [alex.person_id]: sets, [blair.person_id]: [], [staff[2].person_id]: [] },
    legacy: [{ id: id(30), person_id: alex.person_id, starts_at: '2026-12-17T05:11:37Z',
      ends_at: '2026-12-17T06:12:49Z', note: 'Early appointment' }],
    links: {}, sequence: 100, requests: [], updates: [], drafts: {},
    calendarBlocks: [], dayNotes: [],
  }
}

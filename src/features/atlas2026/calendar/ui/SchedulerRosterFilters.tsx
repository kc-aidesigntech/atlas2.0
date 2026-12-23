import React from 'react'
import { AtlasTextButton } from '@/features/atlas2026/components/AtlasPrimitives'
import { loadRosterAssignments, saveRosterAssignment, type RosterAssignment } from '../../data-access/calendarWeekRepository'
import type { ShiftKind } from '../../domain/shiftPlannerRules'
import { PlannerField, plannerInputClass } from './plannerChrome'
import { clearBoardFilters, type BoardFilters } from './SchedulerBoardModel'

export function useRosterAssignments() {
  const [rows, setRows] = React.useState(new Map<string, RosterAssignment>())
  const [busy, setBusy] = React.useState(true)
  const [error, setError] = React.useState('')
  const version = React.useRef(0)
  const reload = React.useCallback(async () => {
    const request = ++version.current
    setBusy(true); setError('')
    try {
      const saved = await loadRosterAssignments()
      if (request === version.current) setRows(new Map(saved.map(a => [a.person_id, a])))
    } catch (e) {
      if (request === version.current) setError(e instanceof Error ? e.message : 'Roster assignments could not be loaded.')
    } finally { if (request === version.current) setBusy(false) }
  }, [])
  React.useEffect(() => { void reload(); return () => { version.current++ } }, [reload])
  async function save(person: string, location: string, group: string, expected: number) {
    const request = ++version.current
    setBusy(true); setError('')
    try {
      const row = await saveRosterAssignment(person, location, group, expected)
      if (request === version.current) setRows(previous => new Map(previous).set(row.person_id, row))
      return true
    } catch (e) {
      if (request === version.current) setError(e instanceof Error ? e.message : 'Roster assignment could not be saved.')
      return false
    } finally { if (request === version.current) setBusy(false) }
  }
  return { rows, busy, error, reload, save }
}

type Assignments = ReturnType<typeof useRosterAssignments>
type People = [string, string][]

function AssignmentForm({ person, assignments, onSaved }: { person: string; assignments: Assignments; onSaved: () => void }) {
  const current = assignments.rows.get(person)
  const [location, setLocation] = React.useState(current?.work_location ?? '')
  const [group, setGroup] = React.useState(current?.scheduling_group ?? '')
  return <form className="space-y-2" onSubmit={async e => {
    e.preventDefault()
    if (await assignments.save(person, location, group, current?.version ?? 0)) onSaved()
  }}>
    <div className="grid gap-2 sm:grid-cols-2">
      <PlannerField label="Assigned work location"><input className={plannerInputClass} maxLength={100}
        value={location} onChange={e => setLocation(e.target.value)} /></PlannerField>
      <PlannerField label="Assigned scheduling group"><input className={plannerInputClass} maxLength={100}
        value={group} onChange={e => setGroup(e.target.value)} /></PlannerField>
    </div>
    <AtlasTextButton type="submit" disabled={!person || assignments.busy || Boolean(assignments.error) ||
      (location.trim() === (current?.work_location ?? '') && group.trim() === (current?.scheduling_group ?? ''))}>
      Save roster assignment
    </AtlasTextButton>
  </form>
}

export default function SchedulerRosterFilters({ people, positions, assignments, filters, onChange }: {
  people: People
  positions: ShiftKind[]
  assignments: Assignments
  filters: BoardFilters
  onChange: (value: BoardFilters) => void
}) {
  const [person, setPerson] = React.useState('')
  const [notice, setNotice] = React.useState('')
  const locations = new Set<string>(), groups = new Set<string>()
  for (const [id] of people) {
    const row = assignments.rows.get(id)
    if (row?.work_location) locations.add(row.work_location)
    if (row?.scheduling_group) groups.add(row.scheduling_group)
  }
  function filter(label: string, key: keyof BoardFilters, options: [string, string][], all: string) {
    return <PlannerField label={label}><select aria-label={label} className={plannerInputClass} value={filters[key]}
      onChange={e => onChange({ ...filters, [key]: e.target.value })}>
      <option value="">{all}</option>
      {filters[key] && !options.some(([value]) => value === filters[key]) &&
        <option value={filters[key]}>{filters[key]} (no matches)</option>}
      {options.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
    </select></PlannerField>
  }
  return <section aria-label="Roster filters" className="space-y-2">
    <h4 className="font-semibold">Filter the board</h4>
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
      {filter('Roster / person', 'person', [['open', 'Open coverage'], ...people], 'Everyone and open coverage')}
      {filter('Shift position', 'position', positions.map(k => [k, k === 'respite' ? 'Respite' : 'Warm line']), 'All positions')}
      {filter('Roster location', 'location', [...locations].sort().map(v => [v, v]), 'All work locations')}
      {filter('Roster group', 'group', [...groups].sort().map(v => [v, v]), 'All scheduling groups')}
    </div>
    {Object.values(filters).some(Boolean) && <AtlasTextButton onClick={() => onChange(clearBoardFilters)}>Clear filters</AtlasTextButton>}
    {assignments.error && <div><p role="alert">{assignments.error}</p>
      <AtlasTextButton disabled={assignments.busy} onClick={() => void assignments.reload()}>Reload roster assignments</AtlasTextButton></div>}
    <details>
      <summary className="cursor-pointer py-2">Edit roster assignments</summary>
      <p className="text-sm">Location and group describe the staff member, not the shift. These roster changes take effect immediately for schedulers.</p>
      <fieldset disabled={assignments.busy} className="box-border min-w-0 space-y-2">
        <PlannerField label="Roster member to edit"><select aria-label="Roster member to edit" className={plannerInputClass} value={person}
          onChange={e => { setPerson(e.target.value); setNotice('') }}>
          <option value="">Choose staff member</option>
          {people.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select></PlannerField>
        {person && <AssignmentForm key={`${person}/${assignments.rows.get(person)?.version ?? 0}`} person={person}
          assignments={assignments} onSaved={() => setNotice('Roster assignment saved.')} />}
      </fieldset>
      <p role="status">{notice}</p>
    </details>
  </section>
}

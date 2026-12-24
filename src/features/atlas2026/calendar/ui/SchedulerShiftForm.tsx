import React from 'react'
import { AtlasTextButton } from '@/features/atlas2026/components/AtlasPrimitives'
import { editWeek, type DraftShift, type ShiftFields, type WeekDraft, type WeekStaff } from '../data/calendarWeekRepository'
import { rangesOverlap, toLocalInput, type ShiftKind } from '../domain/shiftPlannerRules'
import { PlannerField, plannerInputClass } from './plannerChrome'

// Both offsets are offered when the local clock repeats; a skipped time has no matching instant.
function instants(wall: string, original?: string): string[] {
  const first = new Date(wall)
  if (!Number.isFinite(first.getTime()) || toLocalInput(first) !== wall) return []
  const before = new Date(first)
  const after = new Date(first)
  before.setDate(before.getDate() - 1)
  after.setDate(after.getDate() + 1)
  const offsets = [first, before, after].map(date => date.getTimezoneOffset())
  return [...new Set(offsets)].map(offset => new Date(+first + (offset - first.getTimezoneOffset()) * 60000))
    .filter(date => toLocalInput(date) === wall).sort((a,b) => +a - +b)
    .map(date => original && toLocalInput(new Date(original)) === wall && new Date(original).getTimezoneOffset() === date.getTimezoneOffset()
      ? original : date.toISOString())
}

function useWallTime(initial: string, original?: string) {
  const [wall, setWall] = React.useState(initial)
  const [choice, setChoice] = React.useState(original)
  const options = instants(wall, original)
  return { wall, setWall, setChoice, options, value: options.find(value => value === choice) ?? options[0] }
}

function WallTimeField({ label, clock }: { label: string; clock: ReturnType<typeof useWallTime> }) {
  return <>
    <PlannerField label={label}>
      <input type="datetime-local" required className={plannerInputClass} value={clock.wall} onChange={event => clock.setWall(event.target.value)} />
    </PlannerField>
    {clock.options.length > 1 && <PlannerField label={`${label}: repeated hour`}>
      <select className={plannerInputClass} value={clock.value} onChange={event => clock.setChoice(event.target.value)}>
        {clock.options.map(value => <option key={value} value={value}>{new Date(value).toLocaleTimeString(undefined, {
          hour: 'numeric', minute: '2-digit', timeZoneName: 'shortOffset'
        })}</option>)}
      </select>
    </PlannerField>}
  </>
}

interface Props {
  slotId: string
  shift?: DraftShift
  day: Date
  draft: WeekDraft
  staff: WeekStaff
  busy: boolean
  onClose: () => void
  onSave: (fields: ShiftFields) => void
  onCancel: () => void
  onUndo: () => void
}

export default function SchedulerShiftForm({ slotId, shift, day, draft, staff, busy, onClose, onSave, onCancel, onUndo }: Props) {
  const [kind, setKind] = React.useState<ShiftKind>(shift?.kind ?? 'respite')
  const [label, setLabel] = React.useState(shift?.label ?? '')
  const [holder, setHolder] = React.useState(shift?.assignee_person_id ?? '')
  const [backup, setBackup] = React.useState(shift?.on_call_person_id ?? '')
  const localHour = (hour: number) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour)
  const start = useWallTime(toLocalInput(shift ? new Date(shift.starts_at) : localHour(9)), shift?.starts_at)
  const end = useWallTime(toLocalInput(shift ? new Date(shift.ends_at) : localHour(17)), shift?.ends_at)
  const heading = React.useRef<HTMLHeadingElement>(null)
  React.useEffect(() => { heading.current?.focus() }, [])

  const blocked = start.value && end.value && holder && draft.busy.some(b => b.person_id === holder &&
    rangesOverlap(start.value!, end.value!, b.starts_at, b.ends_at))
  const overlap = start.value && end.value && holder && draft.rows.some(s =>
    s.id !== shift?.id && s.change !== 'cancel' && !s.completed_at && s.assignee_person_id === holder &&
    rangesOverlap(start.value!, end.value!, s.starts_at, s.ends_at))
  const person = staff[kind].find(p => p.personId === holder)
  const ineligible = holder && (!person || person.standing === 'separation_recommended' ||
    (person.standing === 'schedule_removed' && shift?.sourced_by_person_id !== holder))
  const localProblems = [blocked && 'Unavailable', overlap && 'Overlapping shift', ineligible && 'Not eligible for this assignment'].filter(Boolean)
  const invalid = !start.value || !end.value ? 'Choose valid local times; skipped clock times do not exist.'
    : +new Date(end.value) <= +new Date(start.value) ? 'End must be after start.'
    : +new Date(start.value) < +new Date(draft.range_start) || +new Date(start.value) >= +new Date(draft.range_end)
      ? 'Start must fall in this week.' : null
  const startsAt = start.value, endsAt = end.value
  const extendsPastWeek = !invalid && holder && +new Date(endsAt) > +new Date(draft.range_end)
  const previewKey = extendsPastWeek ? `${draft.version}/${kind}/${holder}/${startsAt}/${endsAt}` : ''
  const [preview, setPreview] = React.useState<{ key: string; conflicts: string[]; error?: string }>()
  React.useEffect(() => {
    if (!previewKey) return
    let active = true
    const timer = window.setTimeout(() => {
      void editWeek(draft,'preview',slotId,{ kind, label: kind, starts_at: startsAt, ends_at: endsAt, assignee_person_id: holder, on_call_person_id: backup || null })
        .then(result => { if (active) setPreview({key: previewKey, conflicts: result.rows.find(s => s.id === slotId)?.conflicts ?? []}) })
        .catch((e: unknown) => { if (active) setPreview({key: previewKey, conflicts: [], error: e instanceof Error ? e.message : 'Cross-week check failed.'}) })
    }, 250)
    return () => { active = false; window.clearTimeout(timer) }
  }, [draft, endsAt, holder, kind, previewKey, slotId, startsAt])
  const checked = preview?.key === previewKey ? preview : undefined
  const problems = checked && !checked.error ? checked.conflicts : localProblems
  const hint = invalid || checked?.error || (problems.length ? `${problems.join(' · ')}. You can save the draft, but not publish this assignment.`
    : previewKey && !checked ? 'Checking the rest of the shift beyond this week…' : '')

  return <form className="my-4 space-y-3" onSubmit={event => {
    event.preventDefault()
    if (!invalid && label.trim() && start.value && end.value) onSave({
      kind, label: label.trim(), starts_at: start.value, ends_at: end.value, assignee_person_id: holder || null,
      on_call_person_id: holder && backup && backup !== holder ? backup : null
    })
  }}>
    <h4 ref={heading} tabIndex={-1} className="font-semibold">{shift ? 'Revise shift' : 'New shift'}</h4>
    <fieldset disabled={busy} className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
      <PlannerField label="Shift kind"><select className={plannerInputClass} value={kind} onChange={event => {
        setKind(event.target.value === 'respite' ? 'respite' : 'warmline')
      }}><option value="respite">Respite</option><option value="warmline">Warm line</option></select></PlannerField>
      <PlannerField label="Shift label"><input required className={plannerInputClass} value={label} onChange={event => setLabel(event.target.value)} /></PlannerField>
      <WallTimeField label="Starts" clock={start} /><WallTimeField label="Ends" clock={end} />
      <PlannerField label="Assigned to"><select className={plannerInputClass} value={holder} onChange={event => setHolder(event.target.value)}>
        <option value="">Open shift</option>
        {holder && !person && <option value={holder}>{shift?.assignee_person_id === holder ? shift.assignee_name : 'Current selection'} (ineligible)</option>}
        {staff[kind].map(p => <option value={p.personId} key={p.personId}>{p.displayName}{p.standing !== 'clear' ? ' (restricted standing)' : ''}</option>)}
      </select></PlannerField>
      <PlannerField label="On-call backup"><select className={plannerInputClass} value={holder ? backup : ''} disabled={!holder}
        onChange={event => setBackup(event.target.value)}>
        <option value="">Open on-call seat</option>
        {backup && holder && backup !== holder && !staff[kind].some(p => p.personId === backup) &&
          <option value={backup}>{shift?.on_call_person_id === backup ? shift.on_call_name : 'Current backup'}</option>}
        {staff[kind].filter(p => p.personId !== holder).map(p =>
          <option value={p.personId} key={p.personId}>{p.displayName}{p.standing !== 'clear' ? ' (restricted standing)' : ''}</option>)}
      </select></PlannerField>
    </fieldset>
    {shift?.note && <p className="text-sm">Shift note: {shift.note}</p>}
    <p role="status" className="text-sm">{hint}</p>
    <div className="flex flex-wrap gap-2">
      <AtlasTextButton type="submit" disabled={busy || Boolean(invalid) || !label.trim()}>Save to draft</AtlasTextButton>
      {shift && <AtlasTextButton disabled={busy} onClick={onCancel}>{shift.change === 'new' ? 'Remove draft shift' : 'Cancel shift in draft'}</AtlasTextButton>}
      {shift?.change === 'revise' && <AtlasTextButton disabled={busy} onClick={onUndo}>Undo revision</AtlasTextButton>}
      <AtlasTextButton disabled={busy} onClick={onClose}>Close editor</AtlasTextButton>
    </div>
  </form>
}

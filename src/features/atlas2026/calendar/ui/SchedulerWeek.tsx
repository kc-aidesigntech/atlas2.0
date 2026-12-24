import React from 'react'
import { AtlasTextButton } from '@/features/atlas2026/components/AtlasPrimitives'
import { stageBatch, undoBatch } from '../data/calendarBatchRepository'
import { editWeek, loadWeekStaff, openWeek, publishWeek, type DraftShift, type WeekDraft, type WeekStaff } from '../data/calendarWeekRepository'
import { compactClock, dayKey, rangesOverlap, shiftTimeLabel, statusLabel, weekRow, type CalendarCell } from '../domain/shiftPlannerRules'
import { PlannerField, plannerInputClass, ShiftRow } from './plannerChrome'
import SchedulerBatchPanel from './SchedulerBatchPanel'
import { clearBoardFilters, matchesRoster, reviewTime, selectableShift } from './SchedulerBoardModel'
import SchedulerRosterFilters, { useRosterAssignments } from './SchedulerRosterFilters'
import SchedulerShiftForm from './SchedulerShiftForm'

interface SchedulerWeekProps {
  selected: Date
  onSelectDay: (date: Date) => void
  onPublished: () => void
  initialSlotIds?: string[]
}

function dayEnd(day: Date) { return new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1) }
function dayName(day: Date) { return day.toLocaleDateString(undefined, { weekday: 'short', month: 'numeric', day: 'numeric' }) }
function spanLabel(shift: DraftShift) {
  const a = new Date(shift.starts_at), b = new Date(shift.ends_at)
  if (dayKey(a) === dayKey(b) && a.getTimezoneOffset() === b.getTimezoneOffset()) return shiftTimeLabel(shift.starts_at, shift.ends_at)
  const format = (date: Date) => `${date.toLocaleDateString(undefined, { weekday: 'short' })} ${compactClock(date)}`
  return `${format(a)}-${format(b)}`
}
function hours(rows: DraftShift[], draft: WeekDraft) {
  const lo = +new Date(draft.range_start), hi = +new Date(draft.range_end)
  const ms = rows.reduce((sum,s) => sum + (s.change === 'cancel' ? 0 :
    Math.max(0, Math.min(hi, +new Date(s.ends_at)) - Math.max(lo, +new Date(s.starts_at)))), 0)
  return (ms / 3_600_000).toLocaleString(undefined, { maximumFractionDigits: 2 })
}

export default function SchedulerWeek(props: SchedulerWeekProps) {
  // A skipped Sunday midnight does not move Monday's boundary to 1 a.m.
  const days = weekRow(props.selected).map(cell => ({
    ...cell, date: new Date(cell.date.getFullYear(), cell.date.getMonth(), cell.date.getDate())
  }))
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
  return <WeekBoard key={`${zone}/${days[0].key}`} {...props} days={days} zone={zone} />
}

function WeekBoard({ selected, onSelectDay, onPublished, initialSlotIds, days, zone }: SchedulerWeekProps & { days: CalendarCell[]; zone: string }) {
  const sunday = days[0].key
  const [draft, setDraft] = React.useState<WeekDraft | null>(null)
  const [staff, setStaff] = React.useState<WeekStaff | null>(null)
  const [editor, setEditor] = React.useState<{ id: string; day: Date; shift?: DraftShift } | null>(null)
  const [busy, setBusy] = React.useState(true)
  const [error, setError] = React.useState('')
  const [message, setMessage] = React.useState('')
  const [confirmReset, setConfirmReset] = React.useState(false)
  const [filters, setFilters] = React.useState(clearBoardFilters)
  const [selectedIds, setSelectedIds] = React.useState(new Set<string>())
  const [reviewEpoch, setReviewEpoch] = React.useState(0)
  const assignments = useRosterAssignments()
  const selectionHeading = React.useRef<HTMLHeadingElement>(null)
  const appliedAttention = React.useRef('')
  const container = React.useRef<HTMLElement>(null)
  const newButton = React.useRef<HTMLButtonElement>(null)
  const opener = React.useRef<HTMLElement | null>(null)
  const [width, setWidth] = React.useState(0)
  const narrow = width < 720
  const showShiftRows = narrow && width >= 360
  const inFlight = React.useRef(false)
  const mounted = React.useRef(false)
  const generation = React.useRef(0)
  React.useLayoutEffect(() => {
    const el = container.current
    if (!el) return
    const measure = () => setWidth(el.clientWidth)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const reload = React.useCallback(async () => {
    const sequence = ++generation.current
    setBusy(true); setError(''); setEditor(null); setConfirmReset(false)
    try {
      const [saved, people] = await Promise.all([openWeek(sunday, zone), loadWeekStaff()])
      if (sequence === generation.current) { setDraft(saved); setStaff(people); setReviewEpoch(n => n + 1) }
    } catch (e) {
      if (sequence === generation.current) setError(e instanceof Error ? e.message : 'Week could not be loaded.')
    } finally { if (sequence === generation.current) setBusy(false) }
  }, [sunday, zone])
  React.useEffect(() => {
    mounted.current = true
    void reload()
    return () => { mounted.current = false; generation.current++ }
  }, [reload])

  const attention = [...new Set(initialSlotIds)].sort().join(',')
  React.useEffect(() => {
    if (!attention) { appliedAttention.current = ''; return }
    if (!draft || appliedAttention.current === attention) return
    appliedAttention.current = attention
    const wanted = new Set(attention.split(','))
    const matches = draft.rows.filter(s => wanted.has(s.id) && selectableShift(s, draft))
    setSelectedIds(new Set(matches.map(s => s.id))); setEditor(null); setFilters(clearBoardFilters)
    if (matches[0]) onSelectDay(new Date(matches[0].starts_at))
    setMessage(`${matches.length} of ${wanted.size} requested shifts available to select in this week.`)
    selectionHeading.current?.focus()
  }, [attention, draft, onSelectDay])

  function closeEditor() {
    setEditor(null)
    requestAnimationFrame(() => (opener.current?.isConnected ? opener.current : newButton.current)?.focus())
  }
  function startEditor(day: Date, shift?: DraftShift) {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setError(''); setMessage(''); setEditor({ id: shift?.id ?? crypto.randomUUID(), day, shift })
    onSelectDay(day)
  }
  async function write(action: () => Promise<WeekDraft | null>, success: string, clearSelection = false) {
    if (busy || inFlight.current) return
    inFlight.current = true
    setBusy(true); setError(''); setMessage('')
    try {
      const saved = await action()
      if (!mounted.current) return
      if (editor) closeEditor()
      if (clearSelection) {
        setSelectedIds(new Set())
        selectionHeading.current?.focus()
      }
      setConfirmReset(false); setMessage(success)
      if (saved) setDraft(saved)
      else { setDraft(null); await reload() }
    } catch (e) {
      if (mounted.current) setError(e instanceof Error ? e.message : 'Change failed. Reload the saved draft.')
    } finally {
      inFlight.current = false
      if (mounted.current) setBusy(false)
    }
  }
  const changes = draft?.rows.filter(s => s.change) ?? []
  const blocked = changes.some(s => s.conflicts.length)
  const active = draft?.rows.filter(s => s.change !== 'cancel') ?? []
  const staffRows = new Map<string,string>()
  for (const p of [...(staff?.respite ?? []), ...(staff?.warmline ?? [])]) staffRows.set(p.personId,p.displayName)
  for (const s of draft?.rows ?? []) if (s.assignee_person_id) {
    staffRows.set(s.assignee_person_id, s.assignee_name || staffRows.get(s.assignee_person_id) || 'Staff member')
  }
  const holder = (s: DraftShift) => s.assignee_person_id ? staffRows.get(s.assignee_person_id) : 'Open coverage'
  const roster: [string | null, string][] = [[null,'Open shifts'], ...[...staffRows].sort((a,b) => a[1].localeCompare(b[1]))]
  const selectedKey = dayKey(selected)
  const selectedDay = days[selected.getDay()].date
  const weekRows = draft ? draft.rows.filter(s => rangesOverlap(s.starts_at, s.ends_at, draft.range_start, draft.range_end)) : []
  const positions = [...new Set(weekRows.map(s => s.kind))].sort()
  const filteredRoster = roster.filter(([id]) => matchesRoster(id, filters, id ? assignments.rows.get(id) : undefined) &&
    (!filters.position || weekRows.some(s => s.assignee_person_id === id && s.kind === filters.position)))
  const rosterIds = new Set(filteredRoster.map(([id]) => id))
  const filtered = weekRows.filter(s => rosterIds.has(s.assignee_person_id) && (!filters.position || filters.position === s.kind))
  const selectable = draft ? weekRows.filter(s => selectableShift(s, draft)) : []
  const selectableIds = new Set(selectable.map(s => s.id))
  const outsideWeek = changes.filter(s => !s.completed_at && s.change !== 'cancel' && !selectableIds.has(s.id))
  const selectedRows = [...selectable, ...outsideWeek].filter(s => selectedIds.has(s.id))
  const filteredWeek = filtered.filter(s => selectableIds.has(s.id))
  const visible = narrow ? filteredWeek.filter(s =>
    rangesOverlap(selectedDay.toISOString(), dayEnd(selectedDay).toISOString(), s.starts_at, s.ends_at)) : filteredWeek
  const noBatch = busy || draft?.stale || Boolean(editor)
  function addSelection(rows: DraftShift[]) { setSelectedIds(ids => new Set([...ids, ...rows.map(s => s.id)])) }
  function toggleSelection(id: string) {
    setSelectedIds(ids => { const next = new Set(ids); if (next.has(id)) next.delete(id); else next.add(id); return next })
  }

  function cell(person: string | null, day: Date) {
    if (!draft) return null
    const lo = day.toISOString(), hi = dayEnd(day).toISOString()
    const rows = filtered.filter(s => s.assignee_person_id === person && rangesOverlap(lo,hi,s.starts_at,s.ends_at))
    const windows = draft.busy.filter(w => w.person_id === person && rangesOverlap(lo,hi,w.starts_at,w.ends_at))
    return <div className="space-y-2 break-words text-xs">
      {rows.map(s => {
        const time = spanLabel(s)
        const carry = +new Date(s.starts_at) < +new Date(draft.range_start)
        const editable = !draft.stale && !busy && !s.completed_at && !carry
        return <div key={s.id}>
          {s.change === 'cancel' ? <><span>{s.label} · cancellation drafted</span>{editable && <AtlasTextButton onClick={() =>
            void write(() => editWeek(draft,'undo',s.id),'Cancellation undone.')}>Undo cancellation</AtlasTextButton>}</>
            : <>
              {selectableIds.has(s.id) && <label className="flex items-center gap-2 py-2">
                <input type="checkbox" disabled={noBatch} checked={selectedIds.has(s.id)} onChange={() => toggleSelection(s.id)}
                  aria-label={`Select ${s.label}, ${reviewTime(s.starts_at, s.ends_at)}`} />Select
              </label>}
              {showShiftRows && editable ? <ShiftRow kind={s.kind} label={s.label} time={time} status={s.status}
                selected={editor?.id === s.id} onSelect={() => startEditor(day,s)} />
                : editable ? <AtlasTextButton className="max-w-full whitespace-normal break-words" onClick={() => startEditor(day,s)}>{s.label}</AtlasTextButton>
                  : <span>{s.label}</span>}
              {(!showShiftRows || !editable) && <p>{time} · {statusLabel(s.status)}</p>}
              {s.on_call_person_id && <p>on call · {s.on_call_name || staffRows.get(s.on_call_person_id) || 'Staff member'}</p>}
              <p>{[s.kind === 'warmline' ? 'Warm line' : 'Respite', s.completed_at ? 'completed' : null,
                carry ? 'edit in starting week' : null, s.change === 'new' ? 'new in draft' : s.change === 'revise' ? 'revised in draft' : null
              ].filter(Boolean).join(' · ')}</p>
              {s.conflicts.length > 0 && <strong>Conflict: {s.conflicts.join(' · ')}</strong>}
            </>}
        </div>
      })}
      {windows.map(w => <p key={`${w.starts_at}/${w.ends_at}`}>Unavailable: {shiftTimeLabel(
        new Date(Math.max(+day, +new Date(w.starts_at))).toISOString(),
        new Date(Math.min(+dayEnd(day), +new Date(w.ends_at))).toISOString())}</p>)}
      {!rows.length && !windows.length && <span className="text-white/50">—</span>}
    </div>
  }

  return <section ref={container} className="mt-6 box-border min-w-0 space-y-3 [&_:focus-visible]:outline [&_:focus-visible]:outline-2 [&_:focus-visible]:outline-white"
    aria-label="Scheduler week">
    <h3 className="text-xl font-semibold">Draft week of {dayName(days[0].date)}</h3>
    <p className="text-sm text-white/70">Only you can see this draft. Staff see changes after you publish. Times in {zone}.</p>
    {error && <p role="alert">{error}</p>}
    <p role="status" className="text-sm">{busy ? 'Working…' : message}</p>
    {draft && staff && <>
      <p>{hours(active.filter(s => s.assignee_person_id),draft)} assigned hours · {weekRows.filter(s => s.change !== 'cancel' && !s.assignee_person_id).length} uncovered · {changes.length} draft changes</p>
      {draft.stale && <p role="alert">Published shifts changed since you started. Review your draft, then restart from the published week.</p>}
      {blocked && <p>Resolve conflicts on changed shifts before publishing.</p>}
      {changes.length > 0 && <details>
        <summary className="cursor-pointer py-2">Review all {changes.length} draft changes</summary>
        <ul className="space-y-2 text-sm">{changes.map(s => <li key={s.id}>
          <strong>{s.label}</strong> · {s.change === 'cancel' ? 'Cancellation' : s.change === 'new' ? 'New shift' : 'Revised shift'}
          <p>{reviewTime(s.starts_at, s.ends_at)} · {holder(s)}</p>
          {s.conflicts.length > 0 && <p>Conflict: {s.conflicts.join(' · ')}</p>}
          {outsideWeek.includes(s) && <label className="flex items-center gap-2 py-2">
            <input type="checkbox" checked={selectedIds.has(s.id)} disabled={noBatch} onChange={() => toggleSelection(s.id)} />
            Select {s.label} outside this week
          </label>}
        </li>)}</ul>
      </details>}
      <div className="flex flex-wrap gap-2">
        <AtlasTextButton ref={newButton} disabled={busy || draft.stale} onClick={() => startEditor(selected)}>New shift</AtlasTextButton>
        <AtlasTextButton disabled={noBatch || blocked || !changes.length || selectedRows.length > 0} onClick={() =>
          void write(async () => { await publishWeek(draft); onPublished(); return null },'Week published. Staff can see the changes.', true)}>Publish week</AtlasTextButton>
        {draft.can_undo_batch && <AtlasTextButton disabled={busy || Boolean(editor)} onClick={() =>
          void write(() => undoBatch(draft), 'Last batch undone. The published schedule is unchanged.', true)}>Undo last batch</AtlasTextButton>}
        {draft.stale && <AtlasTextButton disabled={busy} onClick={() => setConfirmReset(true)}>Restart draft</AtlasTextButton>}
      </div>
      {confirmReset && <div>
        <p>Discard your saved changes and use the current published shifts?</p>
        <AtlasTextButton disabled={busy} onClick={() => void write(() => editWeek(draft,'reset'),'Draft restarted from the published roster.', true)}>Discard draft changes</AtlasTextButton>
        <AtlasTextButton disabled={busy} onClick={() => setConfirmReset(false)}>Keep draft</AtlasTextButton>
      </div>}
      {editor && <SchedulerShiftForm key={editor.id} slotId={editor.id} shift={editor.shift} day={editor.day} staff={staff} draft={draft} busy={busy}
        onClose={closeEditor} onSave={fields => void write(() => editWeek(draft,'save',editor.id,fields),'Saved privately.')}
        onUndo={() => void write(() => editWeek(draft,'undo',editor.id),'Revision undone.')}
        onCancel={() => void write(() => editWeek(draft,'cancel',editor.id),'Draft updated. The published roster is unchanged.')} />}
      <SchedulerRosterFilters people={[...staffRows].sort((a,b) => a[1].localeCompare(b[1]))} positions={positions}
        assignments={assignments} filters={filters} onChange={setFilters} />
      <section aria-label="Shift selection" className="space-y-2">
        <h4 ref={selectionHeading} tabIndex={-1} className="font-semibold">Selected shifts ({selectedRows.length})</h4>
        <div className="flex flex-wrap gap-2">
          <AtlasTextButton disabled={noBatch || !visible.length} onClick={() => addSelection(visible)}>
            Select all visible ({visible.length})
          </AtlasTextButton>
          {narrow && Object.values(filters).some(Boolean) && <AtlasTextButton disabled={noBatch || !filteredWeek.length}
            onClick={() => addSelection(filteredWeek)}>Select filtered week ({filteredWeek.length})</AtlasTextButton>}
          <AtlasTextButton disabled={noBatch || !selectable.length} onClick={() => addSelection(selectable)}>
            Select full week ({selectable.length})
          </AtlasTextButton>
          <AtlasTextButton disabled={busy || !selectedRows.length} onClick={() => {
            setSelectedIds(new Set()); selectionHeading.current?.focus()
          }}>Clear selection</AtlasTextButton>
        </div>
        <p className="text-sm">{narrow && `Visible selection is for ${dayName(selectedDay)}. `}Full week selects editable shifts starting this week. Changing filters keeps your selection.
          {outsideWeek.length > 0 && ' Select changes outside this week under “Review all draft changes”.'}</p>
        {selectedRows.length > 0 && changes.length > 0 && <p className="text-sm">Stage or clear your selection before publishing the draft.</p>}
        {selectedRows.length > 0 && <>
          <ul className="space-y-1 text-sm">{selectedRows.map(s => <li key={s.id}>
            {s.label} · {reviewTime(s.starts_at, s.ends_at)} · {holder(s)}
            {s.conflicts.length > 0 && <strong> · Conflict: {s.conflicts.join(' · ')}</strong>}
            <AtlasTextButton disabled={busy} aria-label={`Remove ${s.label} from selection`} onClick={() => {
              toggleSelection(s.id); selectionHeading.current?.focus()
            }}>Remove</AtlasTextButton>
          </li>)}</ul>
          {!draft.stale && !editor && <SchedulerBatchPanel key={`${draft.id}/${reviewEpoch}`} draft={draft} sunday={sunday} staff={staff}
            names={staffRows} selected={selectedRows} busy={busy} onStage={command =>
              void write(() => stageBatch(draft, command), 'Batch staged privately. Publish when the draft is ready.', true)} />}
        </>}
      </section>
      {!filteredRoster.length && <p>No roster rows match these filters.</p>}
      {narrow ? <>
        <PlannerField label="Board day"><select aria-label="Board day" className={plannerInputClass} value={selectedKey} onChange={event => {
          const day = days.find(d => d.key === event.target.value)
          if (day) onSelectDay(day.date)
        }}>{days.map(d => <option key={d.key} value={d.key}>{dayName(d.date)}</option>)}</select></PlannerField>
        {filteredRoster.map(([person,name]) => <section key={person ?? 'open'} className="space-y-1">
          <h4 className="font-semibold">{name}{person && ` · ${hours(active.filter(s => s.assignee_person_id === person),draft)} h this week`}</h4>
          {cell(person,selectedDay)}
        </section>)}
      </> : <table className="w-full table-fixed text-left text-xs">
        <caption className="sr-only">Week draft: assigned hours, shifts, and blocked times by staff member and day</caption>
        <thead><tr><th scope="col">Staff</th>{days.map(d => <th scope="col" key={d.key}>
          <AtlasTextButton aria-pressed={selectedKey === d.key} onClick={() => onSelectDay(d.date)}>{dayName(d.date)}</AtlasTextButton>
        </th>)}</tr></thead>
        <tbody>{filteredRoster.map(([person,name]) => <tr key={person ?? 'open'} className="border-t border-white/15 align-top">
          <th scope="row" className="break-words py-2">{name}{person && <p>{hours(active.filter(s => s.assignee_person_id === person),draft)} h</p>}</th>
          {days.map(d => <td key={d.key} className="p-1">{cell(person,d.date)}</td>)}
        </tr>)}</tbody>
      </table>}
    </>}
    <AtlasTextButton disabled={busy} onClick={() => void reload()}>Reload saved draft</AtlasTextButton>
  </section>
}

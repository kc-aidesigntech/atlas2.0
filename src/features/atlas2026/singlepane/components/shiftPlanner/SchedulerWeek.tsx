import React from 'react'
import { AtlasTextButton } from '@/features/atlas2026/components/AtlasPrimitives'
import { editWeek, loadWeekStaff, openWeek, publishWeek, type DraftShift, type WeekDraft, type WeekStaff } from '../../data-access/calendarWeekRepository'
import { dayKey, rangesOverlap, shiftTimeLabel, statusLabel, weekRow, type CalendarCell } from '../../domain/shiftPlannerRules'
import { PlannerField, plannerInputClass, ShiftRow } from './plannerChrome'
import SchedulerShiftForm from './SchedulerShiftForm'

interface SchedulerWeekProps {
  selected: Date
  onSelectDay: (date: Date) => void
  onPublished: () => void
}

function dayEnd(day: Date) { return new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1) }
function dayName(day: Date) { return day.toLocaleDateString(undefined, { weekday: 'short', month: 'numeric', day: 'numeric' }) }
function spanLabel(shift: DraftShift) {
  const a = new Date(shift.starts_at), b = new Date(shift.ends_at)
  if (dayKey(a) === dayKey(b) && a.getTimezoneOffset() === b.getTimezoneOffset()) return shiftTimeLabel(shift.starts_at, shift.ends_at)
  const format = (date: Date) => date.toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' })
  return `${format(a)} – ${format(b)}`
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

function WeekBoard({ selected, onSelectDay, onPublished, days, zone }: SchedulerWeekProps & { days: CalendarCell[]; zone: string }) {
  const sunday = days[0].key
  const [draft, setDraft] = React.useState<WeekDraft | null>(null)
  const [staff, setStaff] = React.useState<WeekStaff | null>(null)
  const [editor, setEditor] = React.useState<{ id: string; day: Date; shift?: DraftShift } | null>(null)
  const [busy, setBusy] = React.useState(true)
  const [error, setError] = React.useState('')
  const [message, setMessage] = React.useState('')
  const [confirmReset, setConfirmReset] = React.useState(false)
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
      if (sequence === generation.current) { setDraft(saved); setStaff(people) }
    } catch (e) {
      if (sequence === generation.current) setError(e instanceof Error ? e.message : 'Week could not be loaded.')
    } finally { if (sequence === generation.current) setBusy(false) }
  }, [sunday, zone])
  React.useEffect(() => {
    mounted.current = true
    void reload()
    return () => { mounted.current = false; generation.current++ }
  }, [reload])

  function closeEditor() {
    setEditor(null)
    requestAnimationFrame(() => (opener.current?.isConnected ? opener.current : newButton.current)?.focus())
  }
  function startEditor(day: Date, shift?: DraftShift) {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setError(''); setMessage(''); setEditor({ id: shift?.id ?? crypto.randomUUID(), day, shift })
    onSelectDay(day)
  }
  async function write(action: () => Promise<WeekDraft | null>, success: string) {
    if (busy || inFlight.current) return
    inFlight.current = true
    setBusy(true); setError(''); setMessage('')
    try {
      const saved = await action()
      if (!mounted.current) return
      closeEditor(); setConfirmReset(false); setMessage(success)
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
  for (const s of draft?.rows ?? []) if (s.assignee_person_id) staffRows.set(s.assignee_person_id,s.assignee_name ?? 'Staff member')
  const roster: [string | null, string][] = [[null,'Open shifts'], ...[...staffRows].sort((a,b) => a[1].localeCompare(b[1]))]
  const selectedKey = dayKey(selected)
  const selectedDay = days[selected.getDay()].date

  function cell(person: string | null, day: Date) {
    if (!draft) return null
    const lo = day.toISOString(), hi = dayEnd(day).toISOString()
    const rows = draft.rows.filter(s => s.assignee_person_id === person && rangesOverlap(lo,hi,s.starts_at,s.ends_at))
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
              {showShiftRows && editable ? <ShiftRow kind={s.kind} label={s.label} time={time} status={s.status}
                selected={editor?.id === s.id} onSelect={() => startEditor(day,s)} />
                : editable ? <AtlasTextButton className="max-w-full whitespace-normal break-words" onClick={() => startEditor(day,s)}>{s.label}</AtlasTextButton>
                  : <span>{s.label}</span>}
              {(!showShiftRows || !editable) && <p>{time} · {statusLabel(s.status)}</p>}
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

  return <section ref={container} className="mt-6 min-w-0 space-y-3" aria-label="Scheduler week">
    <h3 className="text-xl font-semibold">Draft week of {dayName(days[0].date)}</h3>
    <p className="text-sm text-white/70">Only you can see this draft. Staff see changes after you publish. Times in {zone}.</p>
    {error && <p role="alert">{error}</p>}
    <p role="status" className="text-sm">{busy ? 'Working…' : message}</p>
    {draft && staff && <>
      <p>{hours(active.filter(s => s.assignee_person_id),draft)} assigned hours · {active.filter(s => !s.assignee_person_id).length} uncovered · {changes.length} draft changes</p>
      {draft.stale && <p role="alert">Published shifts changed since you started. Review your draft, then restart from the published week.</p>}
      {blocked && <p>Resolve conflicts on changed shifts before publishing.</p>}
      <div className="flex flex-wrap gap-2">
        <AtlasTextButton ref={newButton} disabled={busy || draft.stale} onClick={() => startEditor(selected)}>New shift</AtlasTextButton>
        <AtlasTextButton disabled={busy || draft.stale || blocked || !changes.length || Boolean(editor)} onClick={() =>
          void write(async () => { await publishWeek(draft); onPublished(); return null },'Week published. Staff can see the changes.')}>Publish week</AtlasTextButton>
        {draft.stale && <AtlasTextButton disabled={busy} onClick={() => setConfirmReset(true)}>Restart draft</AtlasTextButton>}
      </div>
      {confirmReset && <div>
        <p>Discard your saved changes and use the current published shifts?</p>
        <AtlasTextButton disabled={busy} onClick={() => void write(() => editWeek(draft,'reset'),'Draft restarted from the published roster.')}>Discard draft changes</AtlasTextButton>
        <AtlasTextButton disabled={busy} onClick={() => setConfirmReset(false)}>Keep draft</AtlasTextButton>
      </div>}
      {editor && <SchedulerShiftForm key={editor.id} slotId={editor.id} shift={editor.shift} day={editor.day} staff={staff} draft={draft} busy={busy}
        onClose={closeEditor} onSave={fields => void write(() => editWeek(draft,'save',editor.id,fields),'Saved privately.')}
        onUndo={() => void write(() => editWeek(draft,'undo',editor.id),'Revision undone.')}
        onCancel={() => void write(() => editWeek(draft,'cancel',editor.id),'Draft updated. The published roster is unchanged.')} />}
      {narrow ? <>
        <PlannerField label="Board day"><select className={plannerInputClass} value={selectedKey} onChange={event => {
          const day = days.find(d => d.key === event.target.value)
          if (day) onSelectDay(day.date)
        }}>{days.map(d => <option key={d.key} value={d.key}>{dayName(d.date)}</option>)}</select></PlannerField>
        {roster.map(([person,name]) => <section key={person ?? 'open'} className="space-y-1">
          <h4 className="font-semibold">{name}{person && ` · ${hours(active.filter(s => s.assignee_person_id === person),draft)} h this week`}</h4>
          {cell(person,selectedDay)}
        </section>)}
      </> : <table className="w-full table-fixed text-left text-xs">
        <caption className="sr-only">Week draft: assigned hours, shifts, and blocked times by staff member and day</caption>
        <thead><tr><th scope="col">Staff</th>{days.map(d => <th scope="col" key={d.key}>
          <AtlasTextButton aria-pressed={selectedKey === d.key} onClick={() => onSelectDay(d.date)}>{dayName(d.date)}</AtlasTextButton>
        </th>)}</tr></thead>
        <tbody>{roster.map(([person,name]) => <tr key={person ?? 'open'} className="border-t border-white/15 align-top">
          <th scope="row" className="break-words py-2">{name}{person && <p>{hours(active.filter(s => s.assignee_person_id === person),draft)} h</p>}</th>
          {days.map(d => <td key={d.key} className="p-1">{cell(person,d.date)}</td>)}
        </tr>)}</tbody>
      </table>}
    </>}
    <AtlasTextButton disabled={busy} onClick={() => void reload()}>Reload saved draft</AtlasTextButton>
  </section>
}

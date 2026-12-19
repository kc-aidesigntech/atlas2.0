import React from 'react'
import { AtlasTextButton } from '@/features/atlas2026/components/AtlasPrimitives'
import { supabase } from '@/lib/supabaseClient'
import {
  deleteAvailabilitySet, loadMyAvailability, loadShiftPlanner, saveAvailabilitySet,
  type AvailabilityBlock, type AvailabilitySet, type ShiftBoard
} from '../../data-access/shiftPlannerRepository'
import { dayKey } from '../../domain/shiftPlannerRules'
import AvailabilityDayEditor from './AvailabilityDayEditor'
import AvailabilityImpact, { useAvailabilityImpact } from './AvailabilityImpact'
import {
  addDays, blocksOnDay, deviceZone, emptySet, firstDate, monday, newBlock, occurs, rebase, validDate, weekday
} from './AvailabilityModel'
import { boardRange, clockChangeRows, heldShifts, shiftRows } from './AvailabilityShiftLayer'
import AvailabilityTimeline from './AvailabilityTimeline'
import { PlannerField, plannerInputClass } from './plannerChrome'

interface AvailabilityEditorProps {
  selected: Date
  board?: ShiftBoard
  onSaved: () => void
  onShift?: (slotId: string, startsAt?: string) => void
  onDirtyChange?: (dirty: boolean) => void
}

export default function AvailabilityEditor(props: AvailabilityEditorProps) {
  const [account, setAccount] = React.useState<string | null | undefined>()
  React.useEffect(() => {
    if (!supabase) { setAccount(null); return }
    const { data } = supabase.auth.onAuthStateChange((_event, session) => setAccount(session?.user.id ?? null))
    return () => data.subscription.unsubscribe()
  }, [])
  if (account === undefined) return <p role="status">Loading your unavailability…</p>
  if (!account) return <p>Sign in to manage your unavailability.</p>
  return <LoadSets key={account} {...props} />
}

function LoadSets(props: AvailabilityEditorProps) {
  const [sets, setSets] = React.useState<AvailabilitySet[] | null>(null)
  const [error, setError] = React.useState('')
  const [attempt, retry] = React.useReducer(n => n + 1, 0)
  React.useEffect(() => {
    let active = true
    setError('')
    void loadMyAvailability().then(rows => { if (active) setSets(rows) })
      .catch((e: Error) => { if (active) setError(e.message) })
    return () => { active = false }
  }, [attempt])
  if (error) return <p role="alert">{error} <AtlasTextButton onClick={retry}>Reload sets</AtlasTextButton></p>
  if (!sets) return <p role="status">Loading your sets…</p>
  return <SetEditor {...props} initial={sets} />
}

function useWeekBoard(week: string, selectedWeek: string, board?: ShiftBoard) {
  const given = selectedWeek === week ? board : undefined
  const [loaded, setLoaded] = React.useState<{ week: string; board?: ShiftBoard; error?: string }>()
  const [version, retry] = React.useReducer(n => n + 1, 0)
  React.useEffect(() => {
    if (given) return
    let active = true
    setLoaded(undefined)
    const { start, end } = boardRange(week)
    void loadShiftPlanner(start, end).then(next => { if (active) setLoaded({ week, board: next }) })
      .catch((e: Error) => { if (active) setLoaded({ week, error: e.message }) })
    return () => { active = false }
  }, [given, week, version, board])
  return { board: given ?? (loaded?.week === week ? loaded.board : undefined), error: !given && loaded?.week === week ? loaded.error : '', retry }
}

function SetEditor({ selected, board, initial, onDirtyChange, onSaved, onShift }: AvailabilityEditorProps & { initial: AvailabilitySet[] }) {
  const selectedDate = dayKey(selected)
  const selectedWeek = monday(selectedDate)
  const [sets, setSets] = React.useState(initial)
  const [baseline, setBaseline] = React.useState(() => initial[0] ?? emptySet())
  const [draft, setDraft] = React.useState(baseline)
  const baselineFrom = baseline.effective_from ?? firstDate(baseline, selectedWeek)
  const [from, setFrom] = React.useState(baselineFrom)
  const [day, setDay] = React.useState(selectedDate)
  const [index, setIndex] = React.useState<number | null>(null)
  const [pending, setPending] = React.useState(false)
  const [deleting, setDeleting] = React.useState(false)
  const [error, setError] = React.useState('')
  const [message, setMessage] = React.useState('')
  const writing = React.useRef(false)
  const mounted = React.useRef(true)
  const zoneList = React.useId()
  const week = monday(day)
  const weekBoard = useWeekBoard(week, selectedWeek, board)
  const shifts = React.useMemo(() => shiftRows(heldShifts(weekBoard.board), week, draft.zone), [weekBoard.board, week, draft.zone])
  const clockChanges = React.useMemo(() => clockChangeRows(week, draft.zone), [week, draft.zone])
  const dirty = JSON.stringify(draft) !== JSON.stringify(baseline) || from !== baselineFrom
  const impact = useAvailabilityImpact(draft, selectedWeek)
  const zones = React.useMemo(() => {
    const intl = Intl as typeof Intl & { supportedValuesOf?: (key: 'timeZone') => string[] }
    return [...new Set([deviceZone(), 'UTC', ...(intl.supportedValuesOf?.('timeZone') ?? [])])]
  }, [])

  React.useLayoutEffect(() => { onDirtyChange?.(dirty) }, [dirty, onDirtyChange])
  React.useEffect(() => () => { onDirtyChange?.(false) }, [onDirtyChange])
  React.useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])

  function choose(date: string, block: number | null) { setDay(date); setIndex(block) }
  function reset(next: AvailabilitySet, date = selectedDate) {
    setBaseline(next); setDraft(next); setFrom(next.effective_from ?? firstDate(next, selectedWeek))
    onDirtyChange?.(false)
    choose(date, null); setError(''); setMessage(''); setDeleting(false)
    impact.setRange(null)
  }
  function edit(patch: Partial<AvailabilitySet>) {
    setDraft(current => ({ ...current, ...patch }))
    setDeleting(false); setError(''); setMessage('')
  }
  function commit(block: AvailabilityBlock, at: number | null, viewed: string) {
    if (block.local_date < from) setFrom(block.local_date)
    edit({ blocks: at === null ? [...draft.blocks, block] : draft.blocks.map((b, i) => i === at ? block : b) })
    choose(viewed, at ?? draft.blocks.length)
  }
  function allDay(date: string) {
    const existing = draft.blocks.findIndex(b => b.all_day && occurs(draft, b, date))
    if (existing < 0) commit(newBlock(date, true), null, date)
    else choose(date, existing)
  }
  function navigate(date: string) { choose(date, blocksOnDay(draft, date)[0]?.index ?? null) }
  async function persist(remove = false) {
    if (writing.current || (!remove && (!impact.result?.shifts || !draft.label.trim() || !dirty))) return
    writing.current = true
    setPending(true); setError(''); setMessage('')
    try {
      if (remove && draft.id) {
        await deleteAvailabilitySet(draft.id)
        if (!mounted.current) return
        const remaining = sets.filter(s => s.id !== draft.id)
        setSets(remaining); reset(remaining[0] ?? emptySet()); setMessage('Set deleted. Your shift assignments have not changed.')
      } else {
        const saved = { ...draft, effective_from: from, label: draft.label.trim(), id: await saveAvailabilitySet(draft, from) }
        if (!mounted.current) return
        setSets(current => [...current.filter(s => s.id !== saved.id), saved])
        setBaseline(saved); setDraft(saved); setDeleting(false)
        onDirtyChange?.(false)
        setMessage('Set saved. Published shifts remain assigned until coverage changes.')
      }
      onSaved()
    } catch (e) {
      if (mounted.current) setError(e instanceof Error ? e.message : 'Unavailability could not be saved.')
    } finally { writing.current = false; if (mounted.current) setPending(false) }
  }
  return <section aria-label="My unavailability editor" className="min-w-0 space-y-3 text-sm">
    <header className="flex flex-wrap items-end justify-between gap-2">
      <div>
        <h3 className="text-xl font-semibold">My unavailability</h3>
        <p className="text-white/70">Block time you cannot work. Only you can see your set names.</p>
      </div>
      <div className="flex max-w-full flex-wrap items-end gap-2">
        {sets.length > 0 && <PlannerField label={`Saved sets (${sets.length})`}>
          <select className={plannerInputClass} disabled={pending || dirty} value={draft.id ?? ''}
            onChange={e => reset(sets.find(s => s.id === e.target.value) ?? emptySet())}>
            <option value="">New set</option>{sets.map(s => <option value={s.id!} key={s.id}>{s.label}</option>)}
          </select>
        </PlannerField>}
        <AtlasTextButton disabled={pending || dirty} onClick={() => reset(emptySet())}>Add new set</AtlasTextButton>
      </div>
    </header>
    {dirty && <p className="text-xs text-white/70">Save or cancel your changes before switching sets.</p>}
    <form onSubmit={e => { e.preventDefault(); void persist() }}>
      <fieldset disabled={pending} className="min-w-0 space-y-3">
        <legend className="sr-only">{draft.id ? 'Edit saved set' : 'New unavailability set'}</legend>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <PlannerField label="Private set name"><input required className={plannerInputClass} placeholder="School schedule" value={draft.label}
            onChange={e => edit({ label: e.target.value })} /></PlannerField>
          <PlannerField label="From"><input type="date" required className={plannerInputClass} value={from}
            onChange={e => {
              const next = e.target.value
              if (!validDate(next)) return
              edit({ blocks: rebase(draft.blocks, from, next) }); setFrom(next); choose(next, null)
            }} /></PlannerField>
          <PlannerField label="Repeat"><select className={plannerInputClass} value={draft.weekly ? 'weekly' : 'once'}
            onChange={e => edit({ weekly: e.target.value === 'weekly', until_date: e.target.value === 'weekly' ? draft.until_date : null })}>
            <option value="once">Once</option><option value="weekly">Every week</option>
          </select></PlannerField>
          <PlannerField label={draft.weekly ? 'Until (inclusive; blank = indefinitely)' : 'Until (not repeating)'}>
            <input type="date" className={plannerInputClass} disabled={!draft.weekly} value={draft.until_date ?? ''} min={from}
              onChange={e => edit({ until_date: e.target.value || null })} />
          </PlannerField>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <PlannerField label="Set time zone"><input required className={plannerInputClass} list={zoneList} value={draft.zone}
            onChange={e => edit({ zone: e.target.value })} /></PlannerField>
          <datalist id={zoneList}>{zones.map(zone => <option key={zone} value={zone} />)}</datalist>
          <PlannerField label="Week containing"><input type="date" className={plannerInputClass} value={day}
            onChange={e => { if (validDate(e.target.value)) navigate(e.target.value) }} /></PlannerField>
          <AtlasTextButton type="button" onClick={() => navigate(addDays(day, -7))}>Previous week</AtlasTextButton>
          <AtlasTextButton type="button" onClick={() => navigate(addDays(day, 7))}>Next week</AtlasTextButton>
        </div>
        <p className="font-semibold">{week} – {addDays(week, 6)} · {draft.zone}</p>
        {clockChanges.flat().map(c => <p key={c.label} className="text-sm">{c.label}</p>)}
        {!weekBoard.board && <p role="status">{weekBoard.error
          ? <>Assigned shifts could not be loaded. <AtlasTextButton onClick={weekBoard.retry}>Retry assigned shifts</AtlasTextButton></>
          : 'Loading assigned shifts…'}</p>}
        <AvailabilityTimeline set={draft} from={from} week={week} shifts={shifts} clockChanges={clockChanges} selectedIndex={index} locked={pending}
          onSelect={choose} onCommit={commit} onAllDay={allDay} />
        <AvailabilityDayEditor set={draft} from={from} week={week} day={day} index={index} shifts={shifts[weekday(day)]}
          onSelect={choose} onCommit={commit} onAllDay={allDay}
          onCopy={blocks => edit({ blocks: [...draft.blocks, ...blocks] })}
          onRemove={i => { edit({ blocks: draft.blocks.filter((_, n) => n !== i) }); setIndex(null) }} />
        <AvailabilityImpact impact={impact} set={draft} saved={Boolean(draft.id) && !dirty} onShift={onShift} />
        <div className="sticky bottom-0 z-10 flex flex-wrap items-center gap-2 border-t border-white/15 bg-[var(--surface-panel-soft)] py-2">
          {dirty && <span className="mr-auto text-sm" role="status">{impact.result?.shifts
            ? `${impact.result.shifts.length} overlapping published ${impact.result.shifts.length === 1 ? 'shift' : 'shifts'} in preview`
            : impact.invalid || impact.result?.error || 'Checking published shifts…'}</span>}
          <AtlasTextButton type="button" disabled={!dirty && !deleting} onClick={() => reset(baseline)}>Cancel</AtlasTextButton>
          <AtlasTextButton type="submit" disabled={!dirty || !draft.label.trim() || !impact.result?.shifts}>{pending ? 'Saving…' : 'Save set'}</AtlasTextButton>
          {draft.id && <AtlasTextButton type="button" onClick={() => setDeleting(!deleting)}>Delete set</AtlasTextButton>}
        </div>
        {deleting && <div role="alert" className="flex flex-wrap items-center gap-2">
          <span>Delete “{baseline.label}” and its blocks?</span>
          <AtlasTextButton type="button" onClick={() => setDeleting(false)}>Keep set</AtlasTextButton>
          <AtlasTextButton type="button" onClick={() => void persist(true)}>Confirm delete</AtlasTextButton>
        </div>}
      </fieldset>
    </form>
    {error && <p role="alert">{error}</p>}
    {message && <p role="status">{message}</p>}
  </section>
}

import React from 'react'
import { AtlasTextButton } from '@/features/atlas2026/components/AtlasPrimitives'
import { supabase } from '@/lib/supabaseClient'
import { dayKey } from '@/features/atlas2026/singlepane/domain/shiftPlannerRules'
import {
  deleteAvailabilitySet, loadMyAvailability, saveAvailabilitySet,
  type AvailabilityBlock, type AvailabilitySet
} from '@/features/atlas2026/singlepane/data-access/shiftPlannerRepository'
import { PlannerField, plannerInputClass } from './plannerChrome'

const DAY = 1440
const deviceZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
const newBlock = (date: string): AvailabilityBlock => ({ local_date: date, start_minute: 540, end_minute: 1020, all_day: false })
const newSet = (date: string): AvailabilitySet => ({ id: null, label: '', zone: deviceZone(), weekly: false, until_date: null, blocks: [newBlock(date)] })
const clock = (minute: number) => {
  if (!Number.isFinite(minute)) return ''
  const m = minute % DAY
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}
const minutes = (time: string) => {
  if (!time) return NaN
  const [h, m] = time.split(':').map(Number)
  return h * 60 + m
}

function describeBlock(b: AvailabilityBlock) {
  return `${b.local_date} · ${b.all_day ? 'all day' : `${clock(b.start_minute)}–${clock(b.end_minute)}${b.end_minute >= DAY ? ' next day' : ''}`}`
}

// Pointer capture keeps the original row active when the mouse leaves it during a drag.
function TimeStrip({ block, update }: { block: AvailabilityBlock; update: (patch: Partial<AvailabilityBlock>) => void }) {
  const anchor = React.useRef<number | null>(null)
  function halfHour(event: React.PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect()
    return Math.max(0, Math.min(47, Math.floor(48 * (event.clientX - box.left) / box.width)))
  }
  function apply(end: number) {
    if (anchor.current === null) return
    update({ start_minute: Math.min(anchor.current, end) * 30, end_minute: (Math.max(anchor.current, end) + 1) * 30 })
  }
  return (
    <div className="hidden select-none [@media(pointer:fine)]:block" aria-hidden="true">
      <p className="text-xs text-white/70">Drag across the day to select half-hours.</p>
      <div className="mt-1 flex h-8 cursor-crosshair touch-none border border-white/20"
        onPointerDown={(event) => {
          if (event.button !== 0 || !event.isPrimary) return
          event.currentTarget.setPointerCapture(event.pointerId)
          anchor.current = halfHour(event)
          apply(anchor.current)
        }}
        onPointerMove={(event) => { if (anchor.current !== null) apply(halfHour(event)) }}
        onPointerUp={(event) => { apply(halfHour(event)); anchor.current = null }}
        onLostPointerCapture={() => { anchor.current = null }}>
        {Array.from({ length: 48 }, (_, index) => {
          const minute = index * 30
          const selected = minute < block.end_minute && minute + 30 > block.start_minute
          return <span key={index} className={`pointer-events-none flex-1 ${selected ? 'bg-white/60' : ''} ${index % 2 === 0 ? 'border-l border-white/15' : ''}`} />
        })}
      </div>
      <div className="flex justify-between text-xs text-white/60"><span>00:00</span><span>12:00</span><span>24:00</span></div>
    </div>
  )
}

function BlockFields({ block, update }: { block: AvailabilityBlock; update: (patch: Partial<AvailabilityBlock>) => void }) {
  const overnight = block.end_minute >= DAY
  return <>
    <PlannerField label="First date">
      <input required type="date" className={plannerInputClass} value={block.local_date} onChange={(e) => update({ local_date: e.target.value })} />
    </PlannerField>
    <label className="flex items-center gap-2"><input type="checkbox" checked={block.all_day} onChange={(e) =>
      update(e.target.checked ? { all_day: true, start_minute: 0, end_minute: DAY } : { all_day: false, start_minute: 540, end_minute: 1020 })} /> All day</label>
    {!block.all_day && <>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <PlannerField label="Starts"><input required type="time" className={plannerInputClass} value={clock(block.start_minute)}
          onChange={(e) => update({ start_minute: minutes(e.target.value) })} /></PlannerField>
        <PlannerField label="Ends"><input required type="time" className={plannerInputClass} value={clock(block.end_minute)}
          onChange={(e) => update({ end_minute: minutes(e.target.value) + (overnight ? DAY : 0) })} /></PlannerField>
      </div>
      <label className="flex items-center gap-2"><input type="checkbox" checked={overnight}
        onChange={(e) => update({ end_minute: block.end_minute % DAY + (e.target.checked ? DAY : 0) })} /> Ends the next day</label>
      <TimeStrip block={block} update={update} />
    </>}
  </>
}

interface AvailabilityEditorProps { selected: Date; onSaved: () => void }

export default function AvailabilityEditor(props: AvailabilityEditorProps) {
  const [account, setAccount] = React.useState<string | null | undefined>(undefined)
  React.useEffect(() => {
    if (!supabase) { setAccount(null); return }
    const { data } = supabase.auth.onAuthStateChange((_event, session) => setAccount(session?.user.id ?? null))
    return () => data.subscription.unsubscribe()
  }, [])
  if (account === undefined) return <p role="status">Loading your availability…</p>
  if (!account) return <p>Sign in to manage your availability.</p>
  return <SetEditor key={account} {...props} />
}

function SetEditor({ selected, onSaved }: AvailabilityEditorProps) {
  const date = dayKey(selected)
  const [draft, setDraft] = React.useState(() => newSet(date))
  const [sets, setSets] = React.useState<AvailabilitySet[]>([])
  const [loading, setLoading] = React.useState(true)
  const [pending, setPending] = React.useState(false)
  const [error, setError] = React.useState('')
  const [message, setMessage] = React.useState('')
  const [attempt, retry] = React.useReducer((n: number) => n + 1, 0)
  const pendingRef = React.useRef(false)
  const zoneList = React.useId()
  const zones = React.useMemo(() => {
    const intl = Intl as typeof Intl & { supportedValuesOf?: (key: 'timeZone') => string[] }
    return [...new Set([deviceZone(), 'UTC', ...(intl.supportedValuesOf?.('timeZone') ?? [])])]
  }, [])
  React.useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    void loadMyAvailability().then((items) => { if (active) setSets(items) })
      .catch((e: Error) => { if (active) setError(e.message) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [attempt])

  function change(patch: Partial<AvailabilitySet>) { setDraft((s) => ({ ...s, ...patch })); setMessage(''); setError('') }
  async function persist(remove = false) {
    if (pendingRef.current) return
    if (!remove && draft.blocks.some((b) => !Number.isFinite(b.start_minute) || !Number.isFinite(b.end_minute) ||
      b.end_minute <= b.start_minute || b.end_minute - b.start_minute > DAY)) {
      setError('Each block needs a later end, within 24 hours. Select “Ends the next day” for an overnight block.')
      return
    }
    pendingRef.current = true
    setPending(true); setError(''); setMessage('')
    try {
      if (remove && draft.id) {
        await deleteAvailabilitySet(draft.id)
        setSets((current) => current.filter((s) => s.id !== draft.id))
      } else {
        const id = await saveAvailabilitySet(draft)
        setSets((current) => [...current.filter((s) => s.id !== id), { ...draft, id }])
      }
      setDraft(newSet(date))
      setMessage(remove ? 'Set removed.' : 'Set saved. Any conflicting published shifts remain assigned.')
      onSaved()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Availability could not be saved.')
    } finally { pendingRef.current = false; setPending(false) }
  }

  return <section aria-label="My availability" className="space-y-3 text-sm">
    <p>Block time you cannot work. Only you can see your set names. If a shift is already published, you still hold it until coverage changes.</p>
    {loading && <p role="status">Loading your sets…</p>}
    {sets.length > 0 && <ul aria-label="Saved sets" className="space-y-2">{sets.map((s) =>
      <li key={s.id}>
        <AtlasTextButton type="button" className="max-w-full whitespace-normal break-all" disabled={pending}
          onClick={() => { setDraft(s); setError(''); setMessage('') }}>{s.label}</AtlasTextButton>
        <p>{s.zone} · {s.weekly ? `weekly${s.until_date ? ` through ${s.until_date}` : ', no end date'}` : 'once'}</p>
        <ul>{s.blocks.map((b, i) => <li key={i}>{describeBlock(b)}</li>)}</ul>
      </li>)}</ul>}
    <form onSubmit={(e) => { e.preventDefault(); void persist() }}>
      <fieldset disabled={pending || loading} className="flex min-w-0 flex-col gap-3">
        <legend className="font-semibold">{draft.id ? 'Edit blocked time' : 'New blocked time'}</legend>
        <PlannerField label="Private set name"><input required className={plannerInputClass} value={draft.label}
          placeholder="School schedule" onChange={(e) => change({ label: e.target.value })} /></PlannerField>
        <PlannerField label="Time zone"><input required className={plannerInputClass} list={zoneList} value={draft.zone}
          onChange={(e) => change({ zone: e.target.value })} /></PlannerField>
        <datalist id={zoneList}>{zones.map((zone) => <option key={zone} value={zone} />)}</datalist>
        <p className="text-xs text-white/70">Times follow this zone. A skipped clock time moves to the next valid time; a repeated clock time uses the later occurrence.</p>
        <PlannerField label="Repeat"><select aria-label="Repeat" className={plannerInputClass} value={draft.weekly ? 'weekly' : 'once'}
          onChange={(e) => change({ weekly: e.target.value === 'weekly', until_date: null })}>
          <option value="once">Once</option><option value="weekly">Every week</option>
        </select></PlannerField>
        {draft.weekly && <PlannerField label="Through date (included; leave blank to repeat indefinitely)">
          <input type="date" className={plannerInputClass} value={draft.until_date ?? ''} min={draft.blocks.reduce((last, b) => b.local_date > last ? b.local_date : last, '')}
            onChange={(e) => change({ until_date: e.target.value || null })} />
        </PlannerField>}
        {draft.blocks.map((b, i) => <fieldset key={i} className="flex min-w-0 flex-col gap-2 border-t border-white/15 pt-2">
          <legend>Block {i + 1}</legend>
          <BlockFields block={b} update={(patch) => change({ blocks: draft.blocks.map((item, n) => n === i ? { ...item, ...patch } : item) })} />
          {draft.blocks.length > 1 && <AtlasTextButton type="button"
            onClick={() => change({ blocks: draft.blocks.filter((_, n) => i !== n) })}>Remove block {i + 1}</AtlasTextButton>}
        </fieldset>)}
        <div className="flex flex-wrap gap-2">
          <AtlasTextButton type="button"
            onClick={() => change({ blocks: [...draft.blocks, newBlock(date)] })}>Add block</AtlasTextButton>
          <AtlasTextButton type="submit" disabled={!draft.label.trim()}>Save set</AtlasTextButton>
          {draft.id && <><AtlasTextButton type="button" onClick={() => void persist(true)}>Delete set</AtlasTextButton>
            <AtlasTextButton type="button" onClick={() => setDraft(newSet(date))}>Cancel edit</AtlasTextButton></>}
        </div>
      </fieldset>
    </form>
    {error && <div role="alert">{error} <AtlasTextButton type="button" onClick={retry}>Reload sets</AtlasTextButton></div>}
    {message && <p role="status">{message}</p>}
  </section>
}

import React from 'react'
import { AtlasInsetCard, AtlasTextButton } from '@/features/atlas2026/components/AtlasPrimitives'
import type { AvailabilityBlock, AvailabilitySet } from '../../data-access/shiftPlannerRepository'
import { addDays, blockLabel, blocksOnDay, clock, copyToDays, DAY, minutes, newBlock, occurs, validDate, weekday, WEEKDAYS } from './AvailabilityModel'
import type { ShiftSegment } from './AvailabilityShiftLayer'
import { PlannerField, plannerInputClass } from './plannerChrome'

interface DayEditorProps {
  set: AvailabilitySet
  from: string
  week: string
  day: string
  index: number | null
  shifts: ShiftSegment[]
  onSelect: (date: string, index: number | null) => void
  onCommit: (b: AvailabilityBlock, index: number | null, viewedDate: string) => void
  onCopy: (blocks: AvailabilityBlock[]) => void
  onRemove: (index: number) => void
  onAllDay: (date: string) => void
}

export default function AvailabilityDayEditor({ set, from, week, day, index, shifts, onSelect, onCommit, onCopy, onRemove, onAllDay }: DayEditorProps) {
  const [targets, setTargets] = React.useState<number[]>([])
  const block = index === null ? null : set.blocks[index]
  React.useEffect(() => { setTargets([]) }, [index, day, set.id])
  const visible = new Set(blocksOnDay(set, day).map(p => p.index))
  set.blocks.forEach((b, i) => { if (occurs(set, b, day)) visible.add(i) })
  const permitted = day >= from && (!set.until_date || day <= set.until_date)
  const copied = block ? copyToDays(block, targets, from, set.blocks) : []
  function update(patch: Partial<AvailabilityBlock>, viewed = day) {
    if (block) onCommit({ ...block, ...patch }, index, viewed)
  }
  return <AtlasInsetCard>
    <h4 className="font-semibold">Day editor</h4>
    <div className="mt-2 grid gap-2 sm:grid-cols-2">
      <PlannerField label="Day to edit"><select className={plannerInputClass} value={day} onChange={e => {
        const next = e.target.value
        onSelect(next, blocksOnDay(set, next)[0]?.index ?? null)
      }}>{WEEKDAYS.map((d, i) => {
        const value = addDays(week, i)
        return <option key={value} value={value}>{d} · {value}</option>
      })}</select></PlannerField>
      {set.blocks.length > 0 && <PlannerField label="Find a block in this set"><select className={plannerInputClass} value={index ?? ''} onChange={e => {
        const next = Number(e.target.value)
        if (e.target.value !== '') onSelect(set.blocks[next].local_date, next)
        else onSelect(day, null)
      }}><option value="">Select a block</option>{set.blocks.map((b, i) => <option key={i} value={i}>
        {WEEKDAYS[weekday(b.local_date)]} · {blockLabel(b)} · from {b.local_date}
      </option>)}</select></PlannerField>}
    </div>
    <div className="my-3 space-y-2">
      <p className="text-xs text-white/70">Unavailable on {day}</p>
      {!visible.size && <p>No blocks on this day.</p>}
      {[...visible].map(i => <AtlasTextButton type="button" className="mr-2" key={i} aria-pressed={i === index}
        onClick={() => onSelect(day, i)}>{blockLabel(set.blocks[i])}{occurs(set, set.blocks[i], day) ? '' : ' · from previous day'}</AtlasTextButton>)}
      <div className="flex flex-wrap gap-2">
        <AtlasTextButton type="button" disabled={!permitted} onClick={() => onCommit(newBlock(day), null, day)}>Add block</AtlasTextButton>
        <AtlasTextButton type="button" disabled={!permitted} onClick={() => onAllDay(day)}>Block all day</AtlasTextButton>
      </div>
      {!permitted && <p className="text-xs text-white/70">This day is outside the set dates. Change From or Until to add a block here.</p>}
    </div>
    {block && index !== null && <div className="space-y-3 border-t border-white/15 pt-3">
      <p className="font-semibold">Edit {WEEKDAYS[weekday(block.local_date)]} block · {blockLabel(block)}</p>
      {set.weekly && <p className="text-xs text-white/70">Changes to this block apply to each occurrence, starting {block.local_date}.</p>}
      <div className="grid gap-2 sm:grid-cols-3">
        <PlannerField label="First date of this block"><input type="date" required className={plannerInputClass} value={block.local_date}
          onChange={e => { if (validDate(e.target.value)) update({ local_date: e.target.value }, e.target.value) }} /></PlannerField>
        {!block.all_day && <>
          <PlannerField label="Start time"><input required type="time" step="60" className={plannerInputClass} value={clock(block.start_minute)}
            onChange={e => update({ start_minute: minutes(e.target.value) })} /></PlannerField>
          <PlannerField label="End time"><input required type="time" step="60" className={plannerInputClass} value={clock(block.end_minute)}
            onChange={e => update({ end_minute: minutes(e.target.value) + (block.end_minute >= DAY ? DAY : 0) })} /></PlannerField>
        </>}
      </div>
      <div className="flex flex-wrap gap-4">
        <label><input type="checkbox" checked={block.all_day} onChange={e => update(e.target.checked
          ? { all_day: true, start_minute: 0, end_minute: DAY } : { all_day: false })} /> All day</label>
        {!block.all_day && <label><input type="checkbox" checked={block.end_minute >= DAY} onChange={e =>
          update({ end_minute: (Number.isFinite(block.end_minute) ? block.end_minute % DAY : 0) + (e.target.checked ? DAY : 0) })} /> Ends next day</label>}
      </div>
      <fieldset className="space-y-2">
        <legend className="text-xs text-white/70">Copy this block to selected weekdays</legend>
        <div className="flex flex-wrap gap-3">{WEEKDAYS.map((d, i) => i !== weekday(block.local_date) && <label key={d}>
          <input type="checkbox" aria-label={`Copy to ${d}`} checked={targets.includes(i)}
            onChange={e => setTargets(e.target.checked ? [...targets, i] : targets.filter(v => v !== i))} /> {d.slice(0, 3)}
        </label>)}</div>
        {targets.length > 0 && <p className="text-xs text-white/70">{copied.length ? `First dates: ${copied.map(b => b.local_date).join(', ')}` : 'These dates already have matching blocks.'}</p>}
        <div className="flex flex-wrap gap-2">
          <AtlasTextButton type="button" disabled={!copied.length} onClick={() => { onCopy(copied); setTargets([]) }}>Copy block</AtlasTextButton>
          <AtlasTextButton type="button" onClick={() => onRemove(index)}>Remove block</AtlasTextButton>
        </div>
      </fieldset>
    </div>}
    <div className="mt-3 border-t border-white/15 pt-2">
      <p className="text-xs text-white/70">Assigned shifts on {day} · read only</p>
      {shifts.length ? <ul>{[...new Map(shifts.map(s => [s.id, s])).values()].map(s => <li key={s.id}>{s.label} · {s.span}</li>)}</ul> : <p>No held shifts shown.</p>}
    </div>
  </AtlasInsetCard>
}

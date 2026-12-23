import React from 'react'
import { AtlasTextButton } from '@/features/atlas2026/components/AtlasPrimitives'
import type { AvailabilityBlock, AvailabilitySet } from '../../data-access/shiftPlannerRepository'
import { hourTickLabel } from '../../domain/shiftPlannerRules'
import { addDays, blockLabel, blocksOnDay, DAY, daysApart, dragBlock, lanes, WEEKDAYS, type Drag, type Segment } from './AvailabilityModel'
import type { ClockChange, ShiftSegment } from './AvailabilityShiftLayer'

interface TimelineProps {
  set: AvailabilitySet
  from: string
  week: string
  shifts: ShiftSegment[][]
  clockChanges: ClockChange[][]
  selectedIndex: number | null
  locked: boolean
  onSelect: (date: string, index: number | null) => void
  onCommit: (b: AvailabilityBlock, index: number | null, viewedDate: string) => void
  onAllDay: (date: string) => void
}

interface Gesture { pointer: number; drag: Drag; index: number | null; date: string; block: AvailabilityBlock }
const position = (part: Segment) => ({ left: `${100 * part.start / DAY}%`, width: `${100 * (part.end - part.start) / DAY}%` })
const HOUR_TICKS = Array.from({ length: 24 }, (_, i) => i)
const rowColumns = 'grid grid-cols-[8rem_minmax(0,1fr)]'

export default function AvailabilityTimeline({ set, from, week, shifts, clockChanges, selectedIndex, locked, onSelect, onCommit, onAllDay }: TimelineProps) {
  const [gesture, setGesture] = React.useState<Gesture | null>(null)
  const current = React.useRef<Gesture | null>(null)
  const root = React.useRef<HTMLDivElement>(null)
  function display(next: Gesture | null) { current.current = next; setGesture(next) }
  const shown = !gesture ? set : { ...set, blocks: gesture.index === null ? [...set.blocks, gesture.block] : set.blocks.map((b, i) => i === gesture.index ? gesture.block : b) }

  function point(e: React.PointerEvent, edge: boolean) {
    const tracks = Array.from(root.current!.querySelectorAll<HTMLElement>('[data-day-track]'))
    let day = tracks.findIndex(node => e.clientY < node.getBoundingClientRect().bottom)
    if (day < 0) day = 6
    const box = tracks[day].getBoundingClientRect()
    const fraction = Math.min(1, Math.max(0, (e.clientX - box.left) / box.width))
    return day * DAY + Math.min(edge ? DAY : DAY - 0.001, fraction * DAY)
  }
  function start(e: React.PointerEvent<HTMLDivElement>) {
    if (locked || e.button !== 0 || !e.isPrimary || current.current) return
    const target = e.target as HTMLElement
    const track = target.closest<HTMLElement>('[data-day-track]')
    if (!track || target.closest('[data-held-shift]')) return
    const date = track.dataset.dayTrack!
    const bar = target.closest<HTMLElement>('[data-block]')
    let anchor = point(e, false)
    let drag: Drag
    const index = bar ? Number(bar.dataset.block) : null
    if (bar && index !== null) {
      const handle = target.closest<HTMLElement>('[data-edge]')?.dataset.edge
      drag = { mode: handle === 'start' || handle === 'end' ? handle : 'move', anchor, original: set.blocks[index], occurrence: bar.dataset.occurrence! }
    } else {
      if (date < from || (set.until_date && date > set.until_date)) return
      anchor = Math.floor(anchor / DAY) * DAY + Math.min(DAY - 15, Math.round((anchor % DAY) / 15) * 15)
      drag = { mode: 'create', anchor }
    }
    e.preventDefault()
    e.currentTarget.focus({ preventScroll: true })
    e.currentTarget.setPointerCapture(e.pointerId)
    display({ pointer: e.pointerId, index, date, drag, block: dragBlock(week, drag, anchor) })
  }
  function nextBlock(e: React.PointerEvent, g: Gesture) {
    const block = dragBlock(week, g.drag, point(e, true))
    if (g.drag.mode === 'create' && (block.local_date < from || (set.until_date && block.local_date > set.until_date))) return g.block
    return block
  }
  function finish(e: React.PointerEvent) {
    const g = current.current
    if (!g || g.pointer !== e.pointerId) return
    const b = nextBlock(e, g)
    if (g.drag.mode !== 'create' && b === g.drag.original) onSelect(g.date, g.index)
    else {
      const visible = g.drag.mode === 'create' ? b.local_date : addDays(g.drag.occurrence, daysApart(g.drag.original.local_date, b.local_date))
      onCommit(b, g.index, visible)
    }
    display(null)
  }

  return <div className="hidden min-w-0 md:block">
    <p className="mb-2 text-xs text-white/70">Drag on a row to block time in 15-minute steps. Drag a bar to move it, or either edge to resize it. Use the day editor below for exact times.</p>
    <div className="overflow-x-auto">
      <div ref={root} tabIndex={-1} data-drawing={Boolean(gesture)} aria-label="Weekly time drawing area" className="min-w-[48rem] select-none"
        onPointerDown={start} onPointerMove={e => {
          const g = current.current
          if (g && g.pointer === e.pointerId) display({ ...g, block: nextBlock(e, g) })
        }} onPointerUp={finish} onPointerCancel={() => display(null)} onLostPointerCapture={() => display(null)}
        onKeyDown={e => { if (current.current && e.key === 'Escape') { e.stopPropagation(); display(null) } }}>
        <div className={`${rowColumns} items-end pb-1 text-[10px] tabular-nums text-white/65`} aria-hidden="true">
          <span>Local time</span>
          <div className="relative flex pr-0">{HOUR_TICKS.map(h => <span key={h} className="w-[4.166667%]">{hourTickLabel(h)}</span>)}<span className="absolute right-0">12a</span></div>
        </div>
        {WEEKDAYS.map((day, i) => {
          const date = addDays(week, i)
          const parts = lanes(blocksOnDay(shown, date))
          const held = lanes(shifts[i])
          const blockLanes = Math.max(1, ...parts.map(p => p.lane + 1))
          const heldLanes = Math.max(0, ...held.map(p => p.lane + 1))
          const outside = date < from || Boolean(set.until_date && date > set.until_date)
          return <div key={date} className={`${rowColumns} border-t border-white/15`}>
            <div className="flex items-center justify-between gap-1 py-1 pr-2">
              <span><strong className="block text-xs">{day.slice(0, 3)}</strong><small className="text-white/65">{date.slice(5)}</small></span>
              <AtlasTextButton type="button" className="px-1" aria-label={`Block all day ${day}`} disabled={outside || locked} onClick={() => onAllDay(date)}>All day</AtlasTextButton>
            </div>
            <div data-day-track={date} className={`relative touch-none overflow-hidden border-l border-white/15 ${outside ? 'bg-white/[0.025]' : 'cursor-crosshair'}`}
              style={{ minHeight: 8 + blockLanes * 25 + heldLanes * 21 }}>
              <div aria-hidden className="pointer-events-none absolute inset-0 flex">{HOUR_TICKS.map(h => <span key={h} className="h-full flex-1 border-r border-white/10" />)}</div>
              {clockChanges[i].map(c => <span key={c.start} title={c.label} className="absolute inset-y-0 border-x border-dashed border-white/50 bg-white/15" style={position(c)} />)}
              {parts.map(p => {
                const text = blockLabel(shown.blocks[p.index])
                const active = (gesture ? (gesture.index ?? set.blocks.length) : selectedIndex) === p.index
                return <div key={`${p.index}-${p.occurrence}`} data-block={p.index} data-occurrence={p.occurrence}
                  title={`Unavailable · ${text} · first date ${shown.blocks[p.index].local_date}`}
                  className={`absolute h-[23px] cursor-grab truncate border border-white bg-[var(--atlas-signal-white)] px-1 text-xs font-semibold leading-[21px] text-black ${active ? 'ring-2 ring-inset ring-black' : ''}`}
                  style={{ ...position(p), top: 3 + p.lane * 25 }}>
                  {p.first && <span data-edge="start" aria-hidden className="absolute inset-y-0 left-0 z-10 w-1/4 max-w-[8px] cursor-ew-resize border-l-2 border-current" />}
                  {p.first ? '' : '↳ '}{text}
                  {p.last && <span data-edge="end" aria-hidden className="absolute inset-y-0 right-0 z-10 w-1/4 max-w-[8px] cursor-ew-resize border-r-2 border-current" />}
                </div>
              })}
              {held.map((s, j) => <div data-held-shift key={`${s.id}-${j}`} title={`Assigned · ${s.label} · ${s.span}`}
                className="absolute h-[19px] cursor-default truncate border-y border-dashed border-white/55 bg-white/10 px-1 text-[11px] leading-[17px] text-white"
                style={{ ...position(s), top: 4 + blockLanes * 25 + s.lane * 21 }}>Assigned · {s.label}</div>)}
            </div>
          </div>
        })}
      </div>
    </div>
  </div>
}

import React from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { SP_COLORS } from '@/features/atlas2026/shared/theme'
import type { ShiftSlot, UnavailabilityWindow } from '../../data-access/shiftPlannerRepository'
import { coverageDot, dayKey, monthGrid, monthHeading, touchesLocalDay, weekRow, type CalendarView } from '../../domain/shiftPlannerRules'

export interface CalendarNavigation {
  selected: Date
  calendarView: CalendarView
  onCalendarView: (view: CalendarView) => void
  onSelectDay: (date: Date) => void
  onPrevious: () => void
  onNext: () => void
  onToday: () => void
}

interface NavigatorProps extends CalendarNavigation {
  slots: readonly ShiftSlot[]
  blocked?: readonly UnavailabilityWindow[]
  showEvents?: boolean
}

const views: readonly CalendarView[] = ['week', 'month', 'day']
const weekdays = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
const clock = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })

export default function PlannerDateNavigator({
  selected, slots, blocked = [], calendarView, onCalendarView, onSelectDay, onPrevious, onNext, onToday, showEvents = false
}: NavigatorProps) {
  const selectedKey = dayKey(selected)
  const cells = calendarView === 'month' ? monthGrid(selected.getFullYear(), selected.getMonth()) : weekRow(selected)
  const perDay = (date: Date) => slots.filter(slot => touchesLocalDay(slot, date))
  function dot(rows: ShiftSlot[], large = false) {
    const status = coverageDot(rows.map(s => s.status))
    const color = status === 'open' ? SP_COLORS.red : status === 'offered' ? SP_COLORS.yellow : status === 'covered' ? SP_COLORS.green : 'transparent'
    return <span aria-hidden className={`block shrink-0 rounded-full ${large ? 'mt-3 h-3 w-3' : 'mt-1 h-2 w-2'}`} style={{ backgroundColor: color }} />
  }
  return <>
    <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
      <h3 className="text-[32px] font-bold tracking-tight">{monthHeading(selected)}</h3>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex max-w-full flex-wrap items-center gap-1 rounded-2xl border border-white/15 p-1 text-[15px] font-semibold sm:rounded-full">
          {views.map(view => <button key={view} type="button" aria-pressed={calendarView === view} onClick={() => onCalendarView(view)}
            className={`rounded-full px-3 py-1.5 ${calendarView === view ? 'bg-white/25 text-white' : 'text-white/60'}`}>{view}</button>)}
        </div>
        <div className="flex items-center gap-1 rounded-full border border-white/15 px-1 py-1 text-[16px]">
          <button type="button" aria-label={`previous ${calendarView}`} onClick={onPrevious} className="rounded-full p-1.5"><ChevronLeft className="h-5 w-5" /></button>
          <button type="button" onClick={onToday} className="px-2">today</button>
          <button type="button" aria-label={`next ${calendarView}`} onClick={onNext} className="rounded-full p-1.5"><ChevronRight className="h-5 w-5" /></button>
        </div>
      </div>
    </div>
    {calendarView === 'day' ? <div className="mt-5">
      <p className="text-[15px] font-semibold uppercase tracking-wide text-white/50">{selected.toLocaleDateString(undefined, { weekday: 'long' })}</p>
      <p className="text-[72px] font-bold leading-none">{selected.getDate()}</p>
      {dot(perDay(selected), true)}
    </div> : <>
      <div aria-hidden className="mt-5 grid grid-cols-7 text-center text-xs font-semibold uppercase text-white/60">
        {weekdays.map(d => <span key={d}>{d}</span>)}
      </div>
      <div className="mt-2 grid grid-cols-7 gap-y-1 text-center">
        {cells.map(cell => {
          const rows = perDay(cell.date)
          const first = rows[0]
          const unavailable = blocked.some(window => touchesLocalDay(window, cell.date))
          const summary = first ? `${clock.format(new Date(first.startsAt))} ${first.label}${rows.length > 1 ? ` +${rows.length - 1}` : ''}` : ''
          return <button key={cell.key} type="button" onClick={() => onSelectDay(cell.date)} aria-pressed={cell.key === selectedKey}
            aria-label={`${cell.date.toLocaleDateString(undefined, { dateStyle: 'full' })} · ${rows.length} ${rows.length === 1 ? 'shift' : 'shifts'}${unavailable ? ' · Blocked time' : ''}`}
            title={showEvents ? [summary, unavailable && 'Blocked time'].filter(Boolean).join(' · ') : undefined}
            className={`flex min-w-0 flex-col items-center justify-center rounded-2xl font-semibold ${calendarView === 'week' ? 'min-h-[76px] text-xl sm:text-[26px]' : 'min-h-14 text-[18px]'} ${cell.inMonth ? 'text-white' : 'text-white/45'}`}
            style={cell.key === selectedKey ? { boxShadow: 'inset 0 0 0 2px #fff' } : undefined}>
            {cell.date.getDate()}
            {dot(rows)}
            {showEvents && first && <span aria-hidden className="hidden w-full truncate px-1 text-xs font-normal sm:block">{summary}</span>}
            {unavailable && <span aria-hidden className="w-full truncate text-xs font-normal text-white/75">Blocked</span>}
          </button>
        })}
      </div>
    </>}
  </>
}

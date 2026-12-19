import React from 'react'
import { AtlasTextButton } from '@/features/atlas2026/components/AtlasPrimitives'
import type { ShiftBoard } from '../../data-access/shiftPlannerRepository'
import { dayHeading, dayKeyFromIso, shiftTimeLabel, touchesLocalDay } from '../../domain/shiftPlannerRules'
import CalendarConnections from './CalendarConnections'
import PlannerDateNavigator, { type CalendarNavigation } from './PlannerDateNavigator'
import { ShiftRow } from './plannerChrome'
import SchedulerWeek from './SchedulerWeek'

interface WorkCalendarProps extends CalendarNavigation {
  board: ShiftBoard | null
  canSupervise: boolean
  onSelectSlot: (id: string) => void
  onAvailability: () => void
  onReload: () => void
}

function spanLabel(start: string, end: string) {
  if (dayKeyFromIso(start) === dayKeyFromIso(end) && new Date(start).getTimezoneOffset() === new Date(end).getTimezoneOffset()) {
    return shiftTimeLabel(start, end)
  }
  const format = (iso: string) => new Date(iso).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' })
  return `${format(start)} – ${format(end)}`
}

export default function WorkCalendarPage({ board, canSupervise, onSelectSlot, onAvailability, onReload, ...nav }: WorkCalendarProps) {
  const [scope, setScope] = React.useState<'mine' | 'team'>(() => canSupervise ? 'team' : 'mine')
  const slots = (board?.slots ?? []).filter(slot => scope === 'team' || slot.assigneePersonId === board?.personId)
  const daySlots = slots.filter(slot => touchesLocalDay(slot, nav.selected))
  const blocked = (board?.unavailability ?? []).filter(window => touchesLocalDay(window, nav.selected))
  const isDraftView = canSupervise && scope === 'team' && nav.calendarView === 'week'
  return <div>
    <header>
      <h2 className="text-[40px] font-bold leading-none tracking-tight">calendar</h2>
      <p className="mt-2 text-base text-white/65">Your work schedule in {Intl.DateTimeFormat().resolvedOptions().timeZone}.</p>
    </header>
    <div className="mt-4"><CalendarConnections /></div>
    <div className="mt-5 flex flex-wrap items-center gap-2">
      <AtlasTextButton aria-pressed={scope === 'mine'} onClick={() => setScope('mine')}>My schedule</AtlasTextButton>
      <AtlasTextButton aria-pressed={scope === 'team'} onClick={() => setScope('team')}>Team schedule</AtlasTextButton>
      <AtlasTextButton disabled={!board} onClick={onAvailability}>Set availability</AtlasTextButton>
    </div>
    <PlannerDateNavigator {...nav} slots={slots} showEvents />
    {isDraftView && board && <SchedulerWeek selected={nav.selected} onSelectDay={nav.onSelectDay} onPublished={onReload} />}
    {board && <section className="mt-6 space-y-3" aria-label="Published agenda">
      <h3 className="text-xl font-semibold">Published shifts · {dayHeading(nav.selected)}</h3>
      {!daySlots.length && <p className="text-sm text-white/65">{scope === 'mine' ? 'You hold no shifts this day.' : 'No published shifts this day.'}</p>}
      {daySlots.map(slot => <div key={slot.id}>
        <ShiftRow kind={slot.kind} label={slot.label}
          time={[spanLabel(slot.startsAt, slot.endsAt), scope === 'team' && slot.assigneeName].filter(Boolean).join(' · ')}
          status={slot.status} selected={false} onSelect={() => onSelectSlot(slot.id)} />
        {Boolean(slot.conflicts?.length) && <p className="mt-1 text-sm">Coverage conflict: {slot.conflicts?.join(', ')}. This shift is still assigned.</p>}
      </div>)}
      {scope === 'mine' && blocked.length > 0 && <>
        <h4 className="font-semibold">My unavailable times</h4>
        <ul className="space-y-1 text-sm">{blocked.map((window, i) => <li key={`${window.id}-${i}`}>{spanLabel(window.startsAt, window.endsAt)}</li>)}</ul>
      </>}
    </section>}
  </div>
}

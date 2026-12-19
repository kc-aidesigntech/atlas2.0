import React from 'react'
import { Settings } from 'lucide-react'
import { AtlasTextButton } from '@/features/atlas2026/components/AtlasPrimitives'
import type { ShiftBoard, ShiftSlot, UnavailabilityWindow } from '../../data-access/shiftPlannerRepository'
import { dayHeading, dayKeyFromIso, shiftTimeLabel, touchesLocalDay } from '../../domain/shiftPlannerRules'
import PlannerDateNavigator, { type CalendarNavigation } from './PlannerDateNavigator'
import { ShiftRow } from './plannerChrome'

interface WorkCalendarProps extends CalendarNavigation {
  board: ShiftBoard | null
  canSupervise: boolean
  onSelectSlot: (id: string) => void
  onSettings: () => void
}

function spanLabel(start: string, end: string) {
  if (dayKeyFromIso(start) === dayKeyFromIso(end) && new Date(start).getTimezoneOffset() === new Date(end).getTimezoneOffset()) {
    return shiftTimeLabel(start, end)
  }
  const format = (iso: string) => new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' })
  return `${format(start)} – ${format(end)}`
}

export default function WorkCalendarPage({ board, canSupervise, onSelectSlot, onSettings, ...nav }: WorkCalendarProps) {
  const [scope, setScope] = React.useState<'mine' | 'team'>(() => canSupervise ? 'team' : 'mine')
  const slots = (board?.slots ?? []).filter(slot => scope === 'team' || slot.assigneePersonId === board?.personId)
  const agenda: Array<ShiftSlot | UnavailabilityWindow> = [
    ...slots, ...(scope === 'mine' ? board?.unavailability ?? [] : [])
  ].filter(item => touchesLocalDay(item, nav.selected)).sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
  return <div>
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 className="text-[40px] font-bold leading-none tracking-tight">calendar</h2>
        <p className="mt-2 text-base text-white/65">Published schedule · {Intl.DateTimeFormat().resolvedOptions().timeZone}</p>
      </div>
      <AtlasTextButton disabled={!board} className="inline-flex items-center gap-2" onClick={onSettings}><Settings aria-hidden size={16} /> Schedule settings</AtlasTextButton>
    </header>
    <div className="mt-5 flex flex-wrap items-center gap-2">
      <AtlasTextButton className="aria-pressed:underline" aria-pressed={scope === 'mine'} onClick={() => setScope('mine')}>My schedule</AtlasTextButton>
      <AtlasTextButton className="aria-pressed:underline" aria-pressed={scope === 'team'} onClick={() => setScope('team')}>Team schedule</AtlasTextButton>
    </div>
    <PlannerDateNavigator {...nav} slots={slots} blocked={scope === 'mine' ? board?.unavailability : undefined} showEvents />
    {board && <section className="mt-6 space-y-3" aria-label="Published agenda">
      <h3 className="text-xl font-semibold">Agenda · {dayHeading(nav.selected)}</h3>
      {!agenda.length && <p className="text-sm text-white/65">{scope === 'mine' ? 'No shifts or blocked time this day.' : 'No published shifts this day.'}</p>}
      {agenda.map((item, index) => 'kind' in item ? <div key={item.id}>
        <ShiftRow kind={item.kind} label={item.label}
          time={[spanLabel(item.startsAt, item.endsAt), scope === 'team' && item.assigneeName].filter(Boolean).join(' · ')}
          status={item.status} selected={false} onSelect={() => onSelectSlot(item.id)} />
        {Boolean(item.conflicts?.length) && <p className="mt-1 text-sm"><strong>Still assigned · needs coverage</strong> ({item.conflicts?.join(', ')})</p>}
      </div> : <p key={`${item.id}/${index}`} className="border-l-2 border-dashed border-white/40 pl-3 text-sm text-white/75">
        <strong>Unavailable</strong> · {spanLabel(item.startsAt, item.endsAt)}
      </p>)}
    </section>}
  </div>
}

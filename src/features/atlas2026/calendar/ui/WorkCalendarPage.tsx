import React from 'react'
import { Settings } from 'lucide-react'
import { AtlasTextButton } from '@/features/atlas2026/components/AtlasPrimitives'
import { SP_COLORS } from '@/features/atlas2026/shared/theme'
import type { CalendarBlock, ShiftBoard, ShiftSlot, UnavailabilityWindow } from '../data/shiftPlannerRepository'
import { compactStamp, coversLocalDay, dayHeading, dayKeyFromIso, dayOffHoursLabel, dayOpenLabel, shiftTimeLabel, touchesLocalDay } from '../domain/shiftPlannerRules'
import PlannerDateNavigator, { type CalendarNavigation } from './PlannerDateNavigator'
import { ShiftRow } from './plannerChrome'

interface WorkCalendarProps extends CalendarNavigation {
  board: ShiftBoard | null
  canSupervise: boolean
  onSelectSlot: (id: string) => void
  onSelectBlock: (id: string) => void
  onAddEvent: () => void
  onSettings: () => void
}

function spanLabel(start: string, end: string) {
  if (dayKeyFromIso(start) === dayKeyFromIso(end) && new Date(start).getTimezoneOffset() === new Date(end).getTimezoneOffset()) {
    return shiftTimeLabel(start, end)
  }
  return `${compactStamp(start)}-${compactStamp(end)}`
}

function Mark({ color }: { color: string }) {
  return <span aria-hidden className="mt-1.5 inline-block h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: color }} />
}

function mineSlot(slot: ShiftSlot, personId: string | undefined) {
  return slot.assigneePersonId === personId || slot.onCallPersonId === personId
}

function isShift(item: ShiftSlot | UnavailabilityWindow | CalendarBlock): item is ShiftSlot {
  return 'status' in item
}

function isBlock(item: ShiftSlot | UnavailabilityWindow | CalendarBlock): item is CalendarBlock {
  return 'title' in item && (item.kind === 'task' || item.kind === 'meeting')
}

export default function WorkCalendarPage({ board, canSupervise, onSelectSlot, onSelectBlock, onAddEvent, onSettings, ...nav }: WorkCalendarProps) {
  const [scope, setScope] = React.useState<'mine' | 'team'>(() => canSupervise ? 'team' : 'mine')
  const [showUnavailability, setShowUnavailability] = React.useState(true)
  const slots = (board?.slots ?? []).filter(slot => scope === 'team' || mineSlot(slot, board?.personId))
  const blocks = scope === 'mine' ? board?.calendarBlocks ?? [] : []
  const blocked = scope === 'mine' ? board?.unavailability ?? [] : []
  const open = scope === 'mine' ? dayOpenLabel(blocked, nav.selected) : null
  const off = scope === 'mine' && showUnavailability ? dayOffHoursLabel(blocked, nav.selected) : null
  const agenda: Array<ShiftSlot | UnavailabilityWindow | CalendarBlock> = [
    ...slots, ...blocks, ...(scope === 'mine' && showUnavailability ? board?.unavailability ?? [] : [])
  ].filter(item => touchesLocalDay(item, nav.selected)).sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
  return <div>
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 className="text-[40px] font-bold leading-none tracking-tight">calendar</h2>
        <p className="mt-2 text-base text-white/65">Published schedule · {Intl.DateTimeFormat().resolvedOptions().timeZone}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {scope === 'mine' && <AtlasTextButton disabled={!board} onClick={onAddEvent}>Add event</AtlasTextButton>}
        <AtlasTextButton disabled={!board} className="inline-flex items-center gap-2" onClick={onSettings}><Settings aria-hidden size={16} /> Schedule settings</AtlasTextButton>
      </div>
    </header>
    <div className="mt-5 flex flex-wrap items-center gap-2">
      <AtlasTextButton className="aria-pressed:underline" aria-pressed={scope === 'mine'} onClick={() => setScope('mine')}>My schedule</AtlasTextButton>
      <AtlasTextButton className="aria-pressed:underline" aria-pressed={scope === 'team'} onClick={() => setScope('team')}>Team schedule</AtlasTextButton>
      {scope === 'mine' && <AtlasTextButton className="aria-pressed:underline" aria-pressed={showUnavailability}
        onClick={() => setShowUnavailability(visible => !visible)}>Unavailability</AtlasTextButton>}
    </div>
    <PlannerDateNavigator {...nav} slots={slots} blocks={blocks} blocked={scope === 'mine' ? board?.unavailability : undefined} showEvents showTeam={scope === 'team'} showUnavailability={showUnavailability} viewerPersonId={board?.personId} />
    {board && <section className="mt-6 space-y-3" aria-label="Published agenda">
      <h3 className="text-xl font-semibold">Agenda · {dayHeading(nav.selected)}</h3>
      {open && <p className="flex items-start gap-2 text-sm text-white/75"><Mark color={SP_COLORS.yellow} /><span><strong>Available</strong> · {open}</span></p>}
      {off && <p className="flex items-start gap-2 text-sm text-white/75"><Mark color={SP_COLORS.red} /><span>{off === 'Blocked' ? 'Blocked' : off}</span></p>}
      {!agenda.length && !open && !off && <p className="text-sm text-white/65">{scope === 'mine' ? (showUnavailability ? 'No shifts or off time this day.' : 'No shifts this day.') : 'No published shifts this day.'}</p>}
      {agenda.map((item, index) => isShift(item) ? <div key={item.id}>
        <ShiftRow kind={item.kind} label={item.onCallPersonId === board.personId && item.assigneePersonId !== board.personId ? `${item.label} · on call` : item.label}
          time={[spanLabel(item.startsAt, item.endsAt), scope === 'team' && item.assigneeName, item.onCallName && `on call ${item.onCallName}`].filter(Boolean).join(' · ')}
          status={item.status} selected={false} onSelect={() => onSelectSlot(item.id)} />
        {item.onCallPersonId === board.personId && <p className="mt-1 flex items-center gap-2 text-sm text-white/75"><Mark color={SP_COLORS.orange} />on call</p>}
        {Boolean(item.conflicts?.length) && item.assigneePersonId === board.personId && <p className="mt-1 text-sm"><strong>Still assigned · needs coverage</strong> ({item.conflicts?.join(', ')})</p>}
      </div> : isBlock(item) ? <button key={item.id} type="button" onClick={() => onSelectBlock(item.id)}
        className="flex w-full flex-col rounded-2xl border border-white/10 bg-white/[0.03] p-3 text-left sm:p-4">
        <span className="text-[22px] font-semibold leading-tight">{item.title}</span>
        <span className="mt-0.5 text-[16px] text-white/65">{item.kind} · {spanLabel(item.startsAt, item.endsAt)}{item.meetUrl ? ' · Meet' : ''}</span>
      </button> : <p key={`${item.id}/${index}`} className="flex items-start gap-2 border-l-2 border-dashed border-white/40 pl-3 text-sm text-white/75">
        <Mark color={SP_COLORS.red} />
        <span><strong>Unavailable</strong> · {coversLocalDay(item, nav.selected) ? 'all day' : spanLabel(item.startsAt, item.endsAt)}</span>
      </p>)}
    </section>}
  </div>
}

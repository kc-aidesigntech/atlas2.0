import React from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import ZCodeBadge from '@/features/atlas2026/components/ZCodeBadge'
import { getAvatarInitials } from '@/features/atlas2026/components/avatarFallback'
import { SP_COLORS, TIER_BADGE_COLORS } from '@/features/atlas2026/shared/theme'
import type { ShiftSlot, UnavailabilityWindow } from '../../data-access/shiftPlannerRepository'
import {
  compactClock, coverageDot, dayKey, dayOffLabel, monthGrid, monthHeading, touchesLocalDay, weekRow, type CalendarView
} from '../../domain/shiftPlannerRules'

export interface CalendarNavigation {
  selected: Date
  calendarView: CalendarView
  onCalendarView: (view: CalendarView) => void
  onSelectDay: (date: Date) => void
  onPrevious: () => void
  onNext: () => void
  onToday: () => void
}

export interface TeamDayPerson {
  personId: string
  name: string
  tierKey: ShiftSlot['assigneeTierKey']
}

interface NavigatorProps extends CalendarNavigation {
  slots: readonly ShiftSlot[]
  blocked?: readonly UnavailabilityWindow[]
  showEvents?: boolean
  showTeam?: boolean
}

const views: readonly CalendarView[] = ['week', 'month', 'day']
const weekdays = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']

function teamPeople(slots: readonly ShiftSlot[], date: Date): TeamDayPerson[] {
  const seen = new Map<string, TeamDayPerson>()
  for (const slot of slots) {
    if (!slot.assigneePersonId || !touchesLocalDay(slot, date) || seen.has(slot.assigneePersonId)) continue
    seen.set(slot.assigneePersonId, {
      personId: slot.assigneePersonId,
      name: slot.assigneeName || 'Staff member',
      tierKey: slot.assigneeTierKey
    })
  }
  return [...seen.values()]
}

function TeamMarks({ people, limit }: { people: TeamDayPerson[]; limit: number }) {
  if (!people.length) return null
  const shown = people.slice(0, limit)
  const extra = people.length - shown.length
  return <span aria-hidden className="mt-1 flex max-w-full flex-wrap items-center justify-center gap-0.5 px-0.5">
    {shown.map(person => {
      const colors = person.tierKey ? TIER_BADGE_COLORS[person.tierKey] : { fill: '#111111', textColor: SP_COLORS.white, borderColor: '#ffffff40' }
      return <ZCodeBadge key={person.personId} value={getAvatarInitials(person.name)} size="mobile"
        fill={colors.fill} textColor={colors.textColor} borderColor={colors.borderColor} />
    })}
    {extra > 0 && <span className="text-[11px] font-semibold text-white/70">+{extra}</span>}
  </span>
}

export default function PlannerDateNavigator({
  selected, slots, blocked = [], calendarView, onCalendarView, onSelectDay, onPrevious, onNext, onToday, showEvents = false, showTeam = false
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
      {showTeam && <TeamMarks people={teamPeople(slots, selected)} limit={8} />}
      {showEvents && dayOffLabel(blocked, selected) && <p className="mt-2 text-sm text-white/75">{dayOffLabel(blocked, selected)}</p>}
    </div> : <>
      <div aria-hidden className="mt-5 grid grid-cols-7 text-center text-xs font-semibold uppercase text-white/60">
        {weekdays.map(d => <span key={d}>{d}</span>)}
      </div>
      <div className="mt-2 grid grid-cols-7 gap-y-1 text-center">
        {cells.map(cell => {
          const rows = perDay(cell.date)
          const first = rows[0]
          const off = dayOffLabel(blocked, cell.date)
          const people = showTeam ? teamPeople(rows, cell.date) : []
          const summary = first ? `${compactClock(new Date(first.startsAt))} ${first.label}${rows.length > 1 ? ` +${rows.length - 1}` : ''}` : ''
          const teamLimit = calendarView === 'week' ? 3 : 2
          const names = people.map(person => person.name).join(', ')
          const offShort = off === 'Blocked' ? 'Blocked' : off?.replace(/^off /, '')
          return <button key={cell.key} type="button" onClick={() => onSelectDay(cell.date)} aria-pressed={cell.key === selectedKey}
            aria-label={`${cell.date.toLocaleDateString(undefined, { dateStyle: 'full' })} · ${rows.length} ${rows.length === 1 ? 'shift' : 'shifts'}${names ? ` · ${names}` : ''}${off ? ` · ${off}` : ''}`}
            title={showEvents ? [showTeam ? names : summary, off].filter(Boolean).join(' · ') : undefined}
            className={`flex min-w-0 flex-col items-center justify-start overflow-hidden rounded-2xl px-0.5 py-1 font-semibold ${calendarView === 'week' ? 'min-h-[96px] text-xl sm:text-[26px]' : showTeam ? 'min-h-[88px] text-[18px]' : 'min-h-14 text-[18px]'} ${cell.inMonth ? 'text-white' : 'text-white/45'}`}
            style={cell.key === selectedKey ? { boxShadow: 'inset 0 0 0 2px #fff' } : undefined}>
            {cell.date.getDate()}
            {dot(rows)}
            {showTeam && <TeamMarks people={people} limit={teamLimit} />}
            {showEvents && !showTeam && first && <span aria-hidden className="w-full truncate px-0.5 text-[10px] font-normal leading-tight sm:text-xs">{summary}</span>}
            {offShort && <span aria-hidden className="w-full truncate px-0.5 text-[10px] font-normal leading-tight text-white/75 sm:text-xs">{offShort}</span>}
          </button>
        })}
      </div>
    </>}
  </>
}

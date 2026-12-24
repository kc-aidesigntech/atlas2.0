/**
 * The shift planner notebook, mounted under the existing My Wallet columns.
 * End of the day (EOTD) is the report due near the end of a scheduled shift.
 */
import React from 'react'
import { ArrowLeftRight, Calendar, CheckSquare, Clock, Layers, Pencil, UserX, Users } from 'lucide-react'
import { AtlasTextButton } from '@/features/atlas2026/components/AtlasPrimitives'
import { SP_COLORS } from '@/features/atlas2026/shared/theme'
import {
  activeAssignment,
  canTakeShift,
  dayHeading,
  dayKey,
  dayKeyFromIso,
  eotdGlow,
  huddleGlow,
  touchesLocalDay,
  type CalendarView,
  rangesOverlap,
  shiftTimeLabel,
  type ShiftKind
} from '@/features/atlas2026/calendar/domain/shiftPlannerRules'
import {
  offerShift,
  respondNotice,
  respondSwap,
  deleteDayNote,
  saveDayNote,
  updateDayNote,
  type ShiftBoard,
  type ShiftSlot,
  type StaffNotice
} from '@/features/atlas2026/calendar/data/shiftPlannerRepository'
import { useShiftPlanner } from '@/features/atlas2026/calendar/hooks/useShiftPlanner'
import PlannerDialogs, { type PlannerDialog } from './ShiftPlannerForms'
import PlannerDateNavigator, { type CalendarNavigation } from './PlannerDateNavigator'
import WorkCalendarPage from './WorkCalendarPage'
import { CalendarAddEventForm, CalendarBlockDetail } from './CalendarEventForm'
import ScheduleSettings, { type SettingsSection } from './ScheduleSettings'
import {
  ActionCard,
  GlowPill,
  PLANNER_PAGE,
  PlannerTabList,
  ShiftRow,
  SpiralBinding,
  plannerInputClass,
  plannerKeyframes,
  statusColor,
  type PlannerTabKey
} from './plannerChrome'

interface ShiftPlannerNotebookProps {
  onRosterWrite?: () => void
  canTakeRespite: boolean
  canTakeWarmline: boolean
  canSupervise: boolean
  /** Coordinators keep the board and do not get a my-shifts tab. */
  hideMyShifts?: boolean
  /** The shift the viewer is in, when a huddle or end of the day (EOTD) form is still open. */
  onDueReports?: (hold: { slotId: string; huddleOpen: boolean; eotdOpen: boolean } | null) => void
  /** Set from the task pad. The notebook opens that form and then clears the request. */
  reportRequest?: 'huddle' | 'eotd' | null
  onReportRequestHandled?: () => void
  /** Set from the task pad. The notebook opens the priorities tab on that day and then clears the request. */
  priorityRequest?: { noteId: string; onDate: string } | null
  onPriorityRequestHandled?: () => void
  /** Opens a scheduled pad task from a calendar block. */
  onOpenScheduledTask?: (taskId: string) => void
  /** Called after a priority line is filed, changed or removed, so the task pad can reload. */
  onPrioritiesChanged?: () => void
  /** Incremented after the pad writes a priority line, so this notebook reloads the board. */
  reloadToken?: number
}

function kindAllowed(kind: ShiftKind, canTakeRespite: boolean, canTakeWarmline: boolean): boolean {
  if (kind === 'respite') return canTakeRespite
  return canTakeWarmline
}

function viewerIsUnavailable(slot: ShiftSlot, board: ShiftBoard): boolean {
  const overlaps = (window: { startsAt: string; endsAt: string }) => rangesOverlap(slot.startsAt, slot.endsAt, window.startsAt, window.endsAt)
  return board.unavailability.some(overlaps) || board.slots.some(held => held.assigneePersonId === board.personId && held.id !== slot.id && overlaps(held))
}

export default function ShiftPlannerNotebook({
  onRosterWrite,
  canTakeRespite,
  canTakeWarmline,
  canSupervise,
  hideMyShifts = false,
  onDueReports,
  reportRequest = null,
  onReportRequestHandled,
  priorityRequest = null,
  onPriorityRequestHandled,
  onOpenScheduledTask,
  onPrioritiesChanged,
  reloadToken = 0
}: ShiftPlannerNotebookProps) {
  const planner = useShiftPlanner()
  const bookId = React.useId()
  const hasCalendar = canTakeRespite || canTakeWarmline || canSupervise
  const [tab, setTab] = React.useState<PlannerTabKey>('planner')
  const [calendarView, setCalendarView] = React.useState<CalendarView>('week')
  const [selected, setSelected] = React.useState(() => new Date())
  const [selectedSlotId, setSelectedSlotId] = React.useState<string | null>(null)
  const [dialog, setDialog] = React.useState<PlannerDialog | null>(null)
  const [addingEvent, setAddingEvent] = React.useState(false)
  const [selectedBlockId, setSelectedBlockId] = React.useState<string | null>(null)
  const [settings, setSettings] = React.useState<SettingsSection | null>(null)
  const settingsOpener = React.useRef<HTMLElement | null>(null)
  const [hint, setHint] = React.useState<string | null>(null)
  const [noteDraft, setNoteDraft] = React.useState('')
  const board = planner.board
  const selectedKey = dayKey(selected)

  function selectDay(date: Date) {
    setSelected(date)
    setHint(null)
    if (date.getMonth() !== planner.visibleMonth.getMonth() || date.getFullYear() !== planner.visibleMonth.getFullYear()) {
      planner.showMonth(date)
    }
  }

  function stepCalendar(direction: -1 | 1) {
    switch (calendarView) {
      case 'month': {
        const nextMonth = new Date(planner.visibleMonth.getFullYear(), planner.visibleMonth.getMonth() + direction, 1)
        const lastDay = new Date(nextMonth.getFullYear(), nextMonth.getMonth() + 1, 0).getDate()
        selectDay(new Date(nextMonth.getFullYear(), nextMonth.getMonth(), Math.min(selected.getDate(), lastDay)))
        return
      }
      case 'week': {
        const next = new Date(selected)
        next.setDate(next.getDate() + direction * 7)
        selectDay(next)
        return
      }
      case 'day': {
        const next = new Date(selected)
        next.setDate(next.getDate() + direction)
        selectDay(next)
        return
      }
      default: {
        const unhandled: never = calendarView
        return unhandled
      }
    }
  }

  function allowTake(slot: ShiftSlot): boolean {
    if (!board) return false
    return canTakeShift({
      status: slot.status,
      assigneePersonId: slot.assigneePersonId,
      sourcedByPersonId: slot.sourcedByPersonId,
      viewerId: board.personId,
      standing: board.standing,
      unavailable: viewerIsUnavailable(slot, board),
      kindAllowed: kindAllowed(slot.kind, canTakeRespite, canTakeWarmline)
    })
  }

  function allowClaimOnCall(slot: ShiftSlot): boolean {
    if (!board) return false
    // Covered shift, open seat, viewer is not the primary holder, and the kind is allowed.
    return slot.status === 'covered' && Boolean(slot.assigneePersonId) && slot.assigneePersonId !== board.personId
      && !slot.onCallPersonId && kindAllowed(slot.kind, canTakeRespite, canTakeWarmline)
  }

  function offerSelected() {
    if (!board) return
    const slot = board.slots.find((entry) => entry.id === selectedSlotId && entry.assigneePersonId === board.personId && entry.status === 'covered')
      ?? board.slots.find((entry) => touchesLocalDay(entry, selected) && entry.assigneePersonId === board.personId && entry.status === 'covered')
    if (!slot) {
      setHint('select a shift you are scheduled for')
      return
    }
    setHint(null)
    void planner.run(() => offerShift(slot.id))
  }

  const active = board ? activeAssignment(board.slots, board.personId, planner.now.getTime()) : null
  const huddleDone = Boolean(active && board?.reports.some((report) => report.slotId === active.id && report.kind === 'huddle' && report.personId === board.personId))
  const eotdDone = Boolean(active && board?.reports.some((report) => report.slotId === active.id && report.kind === 'eotd' && report.personId === board.personId))
  const nowMs = planner.now.getTime()
  const huddleState = active ? huddleGlow(nowMs, new Date(active.startsAt).getTime(), new Date(active.endsAt).getTime(), huddleDone) : 'idle'
  const eotdState = active ? eotdGlow(nowMs, new Date(active.startsAt).getTime(), new Date(active.endsAt).getTime(), eotdDone) : 'idle'

  function openReport(kind: 'huddle' | 'eotd') {
    if (!active) {
      setHint('huddle and eotd open during a shift you are scheduled for')
      return
    }
    const startsMs = new Date(active.startsAt).getTime()
    const endsMs = new Date(active.endsAt).getTime()
    if (nowMs < startsMs || nowMs > endsMs) {
      setHint('huddle and eotd open during a shift you are scheduled for')
      return
    }
    setHint(null)
    setDialog({ type: kind, slotId: active.id })
  }

  React.useEffect(() => {
    if ((hideMyShifts && tab === 'myShifts') || (!hasCalendar && tab === 'calendar')) setTab('planner')
  }, [hasCalendar, hideMyShifts, tab])

  React.useEffect(() => {
    if (!onDueReports) return
    if (!active) {
      onDueReports(null)
      return
    }
    const startsMs = new Date(active.startsAt).getTime()
    const endsMs = new Date(active.endsAt).getTime()
    const inside = nowMs >= startsMs && nowMs <= endsMs
    onDueReports({
      slotId: active.id,
      huddleOpen: inside && !huddleDone,
      eotdOpen: inside && !eotdDone
    })
  }, [active, eotdDone, huddleDone, nowMs, onDueReports])

  React.useEffect(() => {
    if (!reportRequest) return
    openReport(reportRequest)
    onReportRequestHandled?.()
  }, [reportRequest])

  React.useEffect(() => {
    if (!priorityRequest) return
    const [year, month, day] = priorityRequest.onDate.split('-').map(Number)
    if (year && month && day) selectDay(new Date(year, month - 1, day))
    setTab('priorities')
    onPriorityRequestHandled?.()
  }, [priorityRequest])

  React.useEffect(() => {
    if (!reloadToken) return
    void planner.reload()
  }, [reloadToken])

  const pageRef = React.useRef<HTMLDivElement>(null)
  const [binderHeight, setBinderHeight] = React.useState<number | null>(null)
  const noteSave = React.useRef(false)

  React.useLayoutEffect(() => {
    const page = pageRef.current
    if (!page || tab !== 'planner') return
    const measure = () => setBinderHeight(page.offsetHeight)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(page)
    return () => observer.disconnect()
  }, [tab, board, calendarView, selectedKey, noteDraft, hint])

  async function submitNote() {
    if (!board || noteSave.current) return
    const body = noteDraft.trim()
    if (!body) return
    noteSave.current = true
    const saved = await planner.run(() => saveDayNote(selectedKey, body))
    noteSave.current = false
    if (saved) {
      setNoteDraft('')
      onPrioritiesChanged?.()
    }
  }

  const navigation: CalendarNavigation = {
    selected, calendarView, onCalendarView: setCalendarView, onSelectDay: selectDay,
    onPrevious: () => stepCalendar(-1), onNext: () => stepCalendar(1), onToday: () => selectDay(new Date())
  }
  const hiddenTabs: PlannerTabKey[] = []
  if (hideMyShifts) hiddenTabs.push('myShifts')
  if (!hasCalendar) hiddenTabs.push('calendar')
  function openSlot(slotId: string) {
    setSelectedSlotId(slotId)
    setDialog({ type: 'detail', slotId })
  }
  function openSettings(section: SettingsSection) {
    settingsOpener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setSettings(section)
  }
  function refreshCalendar() {
    void planner.reload()
    onRosterWrite?.()
  }
  async function runAndRefreshWallet(action: () => Promise<unknown>) {
    const saved = await planner.run(action)
    if (saved) onRosterWrite?.()
    return saved
  }
  return (
    <section className="mx-auto mt-8 w-full max-w-[980px]" aria-label="shift planner">
      <style>{plannerKeyframes()}</style>
      <div className="flex items-stretch">
        <PlannerTabList bookId={bookId} active={tab} offerCount={board?.notices.length ?? 0}
          onSelect={setTab} hiddenKeys={hiddenTabs} />
        <div className="relative min-w-0 flex-1">
          <SpiralBinding />
          <div
            ref={pageRef}
            id={`${bookId}-page`}
            role="tabpanel"
            aria-labelledby={`${bookId}-tab-${tab}`}
            tabIndex={0}
            className="relative overflow-hidden rounded-[32px] border border-white/15 py-7 pl-[var(--spiral-gutter,3rem)] pr-3 text-white shadow-[0_24px_60px_rgba(0,0,0,0.45)] sm:pr-6"
            style={{ backgroundColor: PLANNER_PAGE, minHeight: tab === 'planner' ? undefined : binderHeight ?? undefined }}
          >
            {planner.error ? <p className="mb-3 text-xs text-[#ffb4b4]">{planner.error}</p> : null}
            {planner.phase === 'loading' && !board ? <p className="text-sm text-white/60">loading the board</p> : null}
            {tab === 'planner' ? (
              <PlannerPage
                {...navigation}
                board={board}
                selectedSlotId={selectedSlotId}
                noteDraft={noteDraft}
                hint={hint}
                huddleState={huddleState}
                eotdState={eotdState}
                canSupervise={canSupervise}
                standing={board?.standing ?? 'clear'}
                onNote={setNoteDraft}
                onSubmitNote={() => void submitNote()}
                noteBusy={planner.busy}
                onSelectSlot={openSlot}
                onHuddle={() => openReport('huddle')}
                onEotd={() => openReport('eotd')}
                onOffer={offerSelected}
                onSwap={() => setDialog({ type: 'swap' })}
                onUnavailable={() => openSettings('availability')}
                onManage={() => openSettings('team')}
              />
            ) : null}
            {tab === 'calendar' && hasCalendar && <WorkCalendarPage {...navigation} board={board} canSupervise={canSupervise}
              onSettings={() => openSettings('availability')} onSelectSlot={openSlot}
              onSelectBlock={setSelectedBlockId} onAddEvent={() => setAddingEvent(true)} />}
            {tab === 'myShifts' && !hideMyShifts ? (
              <MyShiftsPage
                board={board}
                onSelectSlot={(slotId) => setDialog({ type: 'detail', slotId })}
                onSource={() => setDialog({ type: 'source' })}
              />
            ) : null}
            {tab === 'offers' ? (
              <OffersPage
                board={board}
                busy={planner.busy}
                canSupervise={canSupervise}
                onRespond={(notice, accept) => void runAndRefreshWallet(() => respondNotice(notice.id, accept))}
                onCancelSwap={(swapId) => void runAndRefreshWallet(() => respondSwap(swapId, false))}
                onTimeOff={() => openSettings('attention')}
                onDesignation={() => setDialog({ type: 'designation' })}
                onSecondment={() => setDialog({ type: 'secondment' })}
              />
            ) : null}
            {tab === 'priorities' ? (
              <PrioritiesPage
                board={board}
                selectedKey={selectedKey}
                busy={planner.busy}
                onSave={async (id, body) => {
                  const saved = await planner.run(() => updateDayNote(id, body))
                  if (saved) onPrioritiesChanged?.()
                  return saved
                }}
                onDelete={async (id) => {
                  const saved = await planner.run(() => deleteDayNote(id))
                  if (saved) onPrioritiesChanged?.()
                  return saved
                }}
              />
            ) : null}
            {addingEvent && board ? (
              <CalendarAddEventForm day={selected} busy={planner.busy} canSupervise={canSupervise}
                onClose={() => setAddingEvent(false)}
                onShift={() => { setAddingEvent(false); setDialog(canSupervise ? { type: 'manage', day: selected } : { type: 'source' }) }}
                onSaved={async () => { await planner.reload(); onPrioritiesChanged?.() }} />
            ) : null}
            {selectedBlockId && board?.calendarBlocks.find(block => block.id === selectedBlockId) ? (
              <CalendarBlockDetail
                block={board.calendarBlocks.find(block => block.id === selectedBlockId)!}
                busy={planner.busy}
                onClose={() => setSelectedBlockId(null)}
                onOpenTask={onOpenScheduledTask}
                onSaved={() => planner.reload()} />
            ) : null}
            {dialog && board ? (
              <PlannerDialogs
                key={`${dialog.type}-${'slotId' in dialog ? dialog.slotId : ''}`}
                dialog={dialog}
                board={board}
                busy={planner.busy}
                canSupervise={canSupervise}
                canTake={allowTake}
                canClaimOnCall={allowClaimOnCall}
                onClose={() => setDialog(null)}
                onSwap={slotId => setDialog({ type: 'swap', slotId })}
                run={runAndRefreshWallet}
              />
            ) : null}
          </div>
        </div>
      </div>
      {settings && board && <ScheduleSettings initial={settings} key={board.personId} board={board} selected={selected}
        canSupervise={canSupervise} busy={planner.busy} error={planner.error} opener={settingsOpener.current}
        onChanged={refreshCalendar} run={runAndRefreshWallet} onClose={() => setSettings(null)}
        onSinglePublish={day => { setSettings(null); selectDay(day); setDialog({ type: 'manage', day }) }}
        onShift={(id, startsAt) => {
          setSettings(null)
          if (startsAt) selectDay(new Date(startsAt))
          openSlot(id)
        }} />}
    </section>
  )
}

function PlannerPage({
  board,
  selected,
  selectedSlotId,
  noteDraft,
  hint,
  huddleState,
  eotdState,
  canSupervise,
  standing,
  calendarView,
  onCalendarView,
  onNote,
  onSubmitNote,
  noteBusy,
  onSelectDay,
  onSelectSlot,
  onHuddle,
  onEotd,
  onOffer,
  onSwap,
  onUnavailable,
  onManage,
  onPrevious,
  onNext,
  onToday
}: {
  board: ShiftBoard | null
  selected: Date
  selectedSlotId: string | null
  noteDraft: string
  hint: string | null
  huddleState: ReturnType<typeof huddleGlow>
  eotdState: ReturnType<typeof eotdGlow>
  canSupervise: boolean
  standing: ShiftBoard['standing']
  calendarView: CalendarView
  onCalendarView: (view: CalendarView) => void
  onNote: (value: string) => void
  onSubmitNote: () => void
  noteBusy: boolean
  onSelectDay: (date: Date) => void
  onSelectSlot: (slotId: string) => void
  onHuddle: () => void
  onEotd: () => void
  onOffer: () => void
  onSwap: () => void
  onUnavailable: () => void
  onManage: () => void
  onPrevious: () => void
  onNext: () => void
  onToday: () => void
}) {
  const daySlots = (board?.slots ?? []).filter((slot) => touchesLocalDay(slot, selected))

  return (
    <div>
      <header className="flex items-center gap-4">
        <span className="flex h-16 w-16 items-center justify-center rounded-[18px] border border-white/30">
          <Calendar className="h-8 w-8" aria-hidden />
        </span>
        <span>
          <h2 className="text-[40px] font-bold leading-none tracking-tight">planner</h2>
          <p className="mt-1.5 text-[17px] text-white/65">shifts, huddles, eotds, and priorities.</p>
        </span>
      </header>
      {standing === 'clear' ? null : (
        <p className="mt-4 text-base text-white/75">
          {standing === 'schedule_removed'
            ? 'you are off the open schedule. you can still work a stay you source.'
            : 'an admin still has to separate this account. new shifts stay closed.'}
        </p>
      )}
      <div className="mt-7 flex flex-wrap items-center justify-between gap-4">
        <h3 className="flex items-center gap-3 text-[28px] font-bold tracking-tight">
          <Layers className="h-7 w-7" aria-hidden /> priorities · {dayHeading(selected)}
        </h3>
        <div className="flex gap-3">
          <GlowPill glow={huddleState} idleColor={SP_COLORS.green} onClick={onHuddle}>
            <Users className="h-5 w-5" aria-hidden /> huddle
          </GlowPill>
          <GlowPill glow={eotdState} idleColor={SP_COLORS.purple} onClick={onEotd}>
            <CheckSquare className="h-5 w-5" aria-hidden /> eotd
          </GlowPill>
        </div>
      </div>
      {hint ? <p className="mt-3 text-base text-white/70">{hint}</p> : null}
      <div className="mt-4 flex items-center gap-3 rounded-2xl border border-white/15 px-4 py-3 text-[17px] text-white/50">
        <Pencil className="h-5 w-5 shrink-0" aria-hidden />
        <input
          className="w-full bg-transparent text-[17px] text-white outline-none placeholder:text-white/45"
          placeholder="Add priorities for your shift..."
          value={noteDraft}
          onChange={(event) => onNote(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return
            event.preventDefault()
            onSubmitNote()
          }}
        />
        <button type="button" onClick={onSubmitNote} disabled={noteBusy} className="shrink-0 rounded-full border border-white/25 px-4 py-2 text-[16px] font-semibold text-white disabled:opacity-50">
          enter
        </button>
      </div>
      <p className="mt-2 text-[15px] text-white/45">each enter adds a line on the priorities tab.</p>
      <PlannerDateNavigator {...{ selected, calendarView, onCalendarView, onSelectDay, onPrevious, onNext, onToday }} slots={board?.slots ?? []} />
      <div className="mt-8 flex items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-[26px] font-bold tracking-tight">
          <Clock className="h-6 w-6" aria-hidden /> shifts · {dayHeading(selected)}
        </h3>
        {canSupervise ? (
          <button type="button" onClick={onManage} className="rounded-full border border-white/20 px-4 py-2 text-[16px] text-white/85">
            manage shifts →
          </button>
        ) : null}
      </div>
      <div className="mt-4 flex flex-col gap-3">
        {daySlots.length === 0 ? <p className="text-[17px] text-white/55">no shifts this day</p> : null}
        {daySlots.map((slot) => (
          <ShiftRow
            key={slot.id}
            kind={slot.kind}
            label={slot.label}
            time={shiftTimeLabel(slot.startsAt, slot.endsAt)}
            status={slot.status}
            selected={slot.id === selectedSlotId}
            onSelect={() => onSelectSlot(slot.id)}
          />
        ))}
      </div>
      <div className="mt-5 grid grid-cols-3 gap-4">
        <ActionCard icon={<Users className="h-8 w-8" aria-hidden />} label="offer up shift" onClick={onOffer} />
        <ActionCard icon={<ArrowLeftRight className="h-8 w-8" aria-hidden />} label="propose shift swap" onClick={onSwap} />
        <ActionCard icon={<UserX className="h-8 w-8" aria-hidden />} label="set unavailability" onClick={onUnavailable} />
      </div>
    </div>
  )
}

function MyShiftsPage({
  board,
  onSelectSlot,
  onSource
}: {
  board: ShiftBoard | null
  onSelectSlot: (slotId: string) => void
  onSource: () => void
}) {
  const mine = (board?.slots ?? [])
    .filter((slot) => slot.assigneePersonId && slot.assigneePersonId === board?.personId)
    .slice()
    .sort((left, right) => new Date(left.startsAt).getTime() - new Date(right.startsAt).getTime())
  return (
    <div>
      <h2 className="text-[40px] font-bold tracking-tight">my shifts</h2>
      <p className="mt-1.5 text-[17px] text-white/65">shifts you hold, including one you offered that nobody has taken.</p>
      {board?.standing === 'schedule_removed' ? (
        <button type="button" onClick={onSource} className="mt-4 rounded-full border border-white/20 px-4 py-2 text-sm">source a stay</button>
      ) : null}
      <div className="mt-4 flex flex-col gap-2">
        {mine.length === 0 ? <p className="text-sm text-white/50">you are not on a shift in this window</p> : null}
        {mine.map((slot) => (
          <ShiftRow
            key={slot.id}
            kind={slot.kind}
            label={slot.label}
            time={`${dayKeyFromIso(slot.startsAt)} · ${shiftTimeLabel(slot.startsAt, slot.endsAt)}`}
            status={slot.status}
            selected={false}
            onSelect={() => onSelectSlot(slot.id)}
          />
        ))}
      </div>
    </div>
  )
}

function OffersPage({
  board,
  busy,
  canSupervise,
  onRespond,
  onCancelSwap,
  onTimeOff,
  onDesignation,
  onSecondment
}: {
  board: ShiftBoard | null
  busy: boolean
  canSupervise: boolean
  onRespond: (notice: StaffNotice, accept: boolean) => void
  onCancelSwap: (swapId: string) => void
  onTimeOff: () => void
  onDesignation: () => void
  onSecondment: () => void
}) {
  const notices = board?.notices ?? []
  const outgoing = (board?.swaps ?? []).filter((swap) => swap.proposerPersonId === board?.personId)
  return (
    <div>
      <h2 className="text-[40px] font-bold tracking-tight">offers</h2>
      <p className="mt-1.5 text-[17px] text-white/65">shifts offered up, swaps, designations, and secondments.</p>
      {canSupervise ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={onDesignation} className="rounded-full border border-white/20 px-3 py-1 text-sm">offer a designation</button>
          <button type="button" onClick={onSecondment} className="rounded-full border border-white/20 px-3 py-1 text-sm">offer a secondment</button>
        </div>
      ) : null}
      <div className="mt-4 flex flex-col gap-2">
        {notices.length === 0 && outgoing.length === 0 ? <p className="text-sm text-white/50">nothing offered right now</p> : null}
        {notices.map((notice) => (
          <article key={notice.id} className="rounded-2xl border border-white/10 px-3 py-3" style={{ borderLeftWidth: 6, borderLeftColor: notice.kind === 'shift_available' ? statusColor('open') : SP_COLORS.yellow }}>
            <h3 className="text-sm font-semibold">{notice.title}</h3>
            {notice.body ? <p className="whitespace-pre-line text-xs text-white/60">{notice.body}</p> : null}
            <div className="mt-2 flex gap-2">
              {notice.kind === 'time_off_decision' ? <AtlasTextButton onClick={onTimeOff}>View time-off decision</AtlasTextButton>
                : notice.kind !== 'shift_changed' && <button type="button" disabled={busy} className="rounded-full border border-white/20 px-3 py-1 text-xs" onClick={() => onRespond(notice, true)}>{notice.kind === 'shift_available' ? 'take' : 'accept'}</button>}
              <button type="button" disabled={busy} className="rounded-full border border-white/20 px-3 py-1 text-xs text-white/60" onClick={() => onRespond(notice, false)}>{notice.kind === 'shift_changed' || notice.kind === 'time_off_decision' ? 'dismiss' : 'decline'}</button>
            </div>
          </article>
        ))}
        {outgoing.map((swap) => (
          <article key={swap.id} className="rounded-2xl border border-white/10 px-3 py-3 text-sm">
            <p>you proposed {swap.slotLabel} for {swap.counterpartyName}&apos;s {swap.counterLabel}</p>
            <button type="button" disabled={busy} className="mt-2 text-xs text-white/60" onClick={() => onCancelSwap(swap.id)}>cancel</button>
          </article>
        ))}
      </div>
    </div>
  )
}

function PrioritiesPage({
  board,
  selectedKey,
  busy,
  onSave,
  onDelete
}: {
  board: ShiftBoard | null
  selectedKey: string
  busy: boolean
  onSave: (id: string, body: string) => Promise<boolean>
  onDelete: (id: string) => Promise<boolean>
}) {
  const notes = board?.dayNotes ?? []
  const reports = (board?.reports ?? []).filter((report) => report.personId === board?.personId)
  const days = new Set<string>([selectedKey, ...notes.map((note) => note.onDate), ...reports.map((report) => dayKeyFromIso(report.startsAt))])
  const ordered = Array.from(days).filter((day) => day <= selectedKey).sort((left, right) => right.localeCompare(left))
  const [editingId, setEditingId] = React.useState<string | null>(null)
  const [editDraft, setEditDraft] = React.useState('')
  return (
    <div>
      <h2 className="text-[40px] font-bold tracking-tight">priorities</h2>
      <p className="mt-1.5 text-[17px] text-white/65">priority lines, huddle reports, and eotds through {selectedKey}.</p>
      <div className="mt-4 flex flex-col gap-4">
        {ordered.map((day) => {
          const dayNotes = notes.filter((entry) => entry.onDate === day).slice().sort((left, right) => left.createdAt.localeCompare(right.createdAt))
          const dayReports = reports.filter((report) => dayKeyFromIso(report.startsAt) === day)
          if (dayNotes.length === 0 && dayReports.length === 0 && day !== selectedKey) return null
          return (
            <section key={day} className="rounded-2xl border border-white/10 px-4 py-3">
              <h3 className="text-[17px] font-semibold">{day}</h3>
              {dayNotes.length === 0 ? <p className="mt-2 text-[15px] text-white/40">no priorities yet</p> : (
                <ol className="mt-2 flex list-decimal flex-col gap-2 pl-5 text-[17px] text-white/85">
                  {dayNotes.map((note) => (
                    <li key={note.id}>
                      {editingId === note.id ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            className={`${plannerInputClass} min-w-0 flex-1 py-1.5 text-[16px]`}
                            value={editDraft}
                            onChange={(event) => setEditDraft(event.target.value)}
                            onKeyDown={(event) => {
                              if (event.key !== 'Enter') return
                              event.preventDefault()
                              const body = editDraft.trim()
                              if (!body) return
                              void onSave(note.id, body).then((saved) => {
                                if (saved) setEditingId(null)
                              })
                            }}
                          />
                          <button
                            type="button"
                            disabled={busy}
                            className="rounded-full border border-white/20 px-3 py-1 text-xs"
                            onClick={() => {
                              const body = editDraft.trim()
                              if (!body) return
                              void onSave(note.id, body).then((saved) => {
                                if (saved) setEditingId(null)
                              })
                            }}
                          >
                            save
                          </button>
                          <button type="button" className="text-xs text-white/60" onClick={() => setEditingId(null)}>cancel</button>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span>{note.body}</span>
                          <span className="flex gap-2">
                            <button
                              type="button"
                              disabled={busy}
                              className="text-xs text-white/60"
                              onClick={() => {
                                setEditingId(note.id)
                                setEditDraft(note.body)
                              }}
                            >
                              edit
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              className="text-xs text-white/60"
                              onClick={() => { void onDelete(note.id) }}
                            >
                              delete
                            </button>
                          </span>
                        </div>
                      )}
                    </li>
                  ))}
                </ol>
              )}
              {dayReports.map((report) => (
                <div key={report.id} className="mt-3 border-t border-white/10 pt-2 text-sm">
                  <p className="text-xs uppercase tracking-wide text-white/50">{report.kind === 'huddle' ? 'huddle' : 'eotd'} · {report.slotLabel}</p>
                  {report.kind === 'huddle' ? (
                    <>
                      <p className="mt-1">{report.willDo}</p>
                      <p className="text-white/70">{report.successMeasure}</p>
                    </>
                  ) : (
                    <>
                      <p className="mt-1">{report.didDo}</p>
                      <p className="text-white/70">{report.metMeasures}</p>
                      <p className="text-white/70">{report.dayMark?.replace(/_/g, ' ')}{report.supervisionFlag ? ' · flagged for supervision' : ''}</p>
                    </>
                  )}
                  <p className="text-white/70">stucks: {report.stucks}</p>
                </div>
              ))}
            </section>
          )
        })}
      </div>
    </div>
  )
}

/**
 * The shift planner notebook, mounted under the existing My Wallet columns.
 * End of the day (EOTD) is the report due near the end of a scheduled shift.
 */
import React from 'react'
import { ArrowLeftRight, Calendar, CheckSquare, ChevronLeft, ChevronRight, Clock, Pencil, UserX, Users } from 'lucide-react'
import { SP_COLORS } from '@/features/atlas2026/shared/theme'
import {
  activeAssignment,
  canTakeShift,
  coverageDot,
  dayHeading,
  dayKey,
  dayKeyFromIso,
  eotdGlow,
  huddleGlow,
  monthGrid,
  monthHeading,
  rangesOverlap,
  shiftTimeLabel,
  type CoverageDot,
  type ShiftKind
} from '@/features/atlas2026/singlepane/domain/shiftPlannerRules'
import {
  offerShift,
  respondNotice,
  respondSwap,
  saveDayNote,
  type ShiftBoard,
  type ShiftSlot,
  type StaffNotice
} from '@/features/atlas2026/singlepane/data-access/shiftPlannerRepository'
import { useShiftPlanner } from '@/features/atlas2026/singlepane/hooks/useShiftPlanner'
import PlannerDialogs, { type PlannerDialog } from './ShiftPlannerForms'
import {
  ActionCard,
  GlowPill,
  PLANNER_PAGE,
  PlannerTabList,
  ShiftRow,
  SpiralBinding,
  plannerKeyframes,
  statusColor,
  type PlannerTabKey
} from './plannerChrome'

interface ShiftPlannerNotebookProps {
  canTakeRespite: boolean
  canTakeWarmline: boolean
  canSupervise: boolean
}

const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']

function slotTouchesDay(slot: ShiftSlot, key: string): boolean {
  const start = new Date(slot.startsAt)
  const end = new Date(slot.endsAt)
  const cursor = new Date(start.getFullYear(), start.getMonth(), start.getDate())
  const last = new Date(end.getFullYear(), end.getMonth(), end.getDate())
  while (cursor.getTime() <= last.getTime()) {
    if (dayKey(cursor) === key) return true
    cursor.setDate(cursor.getDate() + 1)
  }
  return false
}

function kindAllowed(kind: ShiftKind, canTakeRespite: boolean, canTakeWarmline: boolean): boolean {
  if (kind === 'respite') return canTakeRespite
  return canTakeWarmline
}

function viewerIsUnavailable(slot: ShiftSlot, board: ShiftBoard): boolean {
  return board.unavailability.some((window) => rangesOverlap(slot.startsAt, slot.endsAt, window.startsAt, window.endsAt))
}

export default function ShiftPlannerNotebook({ canTakeRespite, canTakeWarmline, canSupervise }: ShiftPlannerNotebookProps) {
  const planner = useShiftPlanner()
  const [tab, setTab] = React.useState<PlannerTabKey>('planner')
  const [selected, setSelected] = React.useState(() => new Date())
  const [selectedSlotId, setSelectedSlotId] = React.useState<string | null>(null)
  const [dialog, setDialog] = React.useState<PlannerDialog | null>(null)
  const [hint, setHint] = React.useState<string | null>(null)
  const [noteDraft, setNoteDraft] = React.useState('')
  const board = planner.board
  const selectedKey = dayKey(selected)
  const savedNote = board?.dayNotes.find((note) => note.onDate === selectedKey)?.body ?? ''

  React.useEffect(() => {
    setNoteDraft(savedNote)
  }, [savedNote, selectedKey])

  function selectDay(date: Date) {
    setSelected(date)
    setHint(null)
    if (date.getMonth() !== planner.visibleMonth.getMonth() || date.getFullYear() !== planner.visibleMonth.getFullYear()) {
      planner.showMonth(date)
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

  function offerSelected() {
    if (!board) return
    const slot = board.slots.find((entry) => entry.id === selectedSlotId && entry.assigneePersonId === board.personId && entry.status === 'covered')
      ?? board.slots.find((entry) => slotTouchesDay(entry, selectedKey) && entry.assigneePersonId === board.personId && entry.status === 'covered')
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

  async function blurNote() {
    if (!board || noteDraft === savedNote) return
    await planner.run(() => saveDayNote(selectedKey, noteDraft))
  }

  return (
    <section className="mx-auto mt-8 w-full max-w-[980px]" aria-label="shift planner">
      <style>{plannerKeyframes()}</style>
      <div className="flex items-stretch">
        <div className="relative min-w-0 flex-1">
          <SpiralBinding />
          <div className="relative min-h-[760px] overflow-hidden rounded-[28px] border border-white/10 py-5 pl-10 pr-4 text-white shadow-[0_24px_60px_rgba(0,0,0,0.45)]" style={{ backgroundColor: PLANNER_PAGE }}>
            {planner.error ? <p className="mb-3 text-xs text-[#ffb4b4]">{planner.error}</p> : null}
            {planner.phase === 'loading' && !board ? <p className="text-sm text-white/60">loading the board</p> : null}
            {tab === 'planner' ? (
              <PlannerPage
                board={board}
                visibleMonth={planner.visibleMonth}
                selected={selected}
                selectedSlotId={selectedSlotId}
                noteDraft={noteDraft}
                hint={hint}
                huddleState={huddleState}
                eotdState={eotdState}
                canSupervise={canSupervise}
                standing={board?.standing ?? 'clear'}
                onNote={setNoteDraft}
                onBlurNote={() => void blurNote()}
                onSelectDay={selectDay}
                onSelectSlot={(slotId) => {
                  setSelectedSlotId(slotId)
                  setDialog({ type: 'detail', slotId })
                }}
                onHuddle={() => openReport('huddle')}
                onEotd={() => openReport('eotd')}
                onOffer={offerSelected}
                onSwap={() => setDialog({ type: 'swap' })}
                onUnavailable={() => setDialog({ type: 'unavailability' })}
                onManage={() => setDialog({ type: 'manage' })}
                onPrevious={planner.showPreviousMonth}
                onNext={planner.showNextMonth}
                onToday={() => {
                  planner.showToday()
                  setSelected(new Date())
                }}
              />
            ) : null}
            {tab === 'myShifts' ? (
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
                onRespond={(notice, accept) => void planner.run(() => respondNotice(notice.id, accept))}
                onCancelSwap={(swapId) => void planner.run(() => respondSwap(swapId, false))}
                onDesignation={() => setDialog({ type: 'designation' })}
                onSecondment={() => setDialog({ type: 'secondment' })}
              />
            ) : null}
            {tab === 'priorities' ? <PrioritiesPage board={board} selectedKey={selectedKey} /> : null}
            {dialog && board ? (
              <PlannerDialogs
                key={`${dialog.type}-${'slotId' in dialog ? dialog.slotId : ''}`}
                dialog={dialog}
                board={board}
                busy={planner.busy}
                canSupervise={canSupervise}
                canTake={allowTake}
                onClose={() => setDialog(null)}
                run={planner.run}
              />
            ) : null}
          </div>
        </div>
        <PlannerTabList active={tab} offerCount={board?.notices.length ?? 0} onSelect={setTab} />
      </div>
    </section>
  )
}

function PlannerPage({
  board,
  visibleMonth,
  selected,
  selectedSlotId,
  noteDraft,
  hint,
  huddleState,
  eotdState,
  canSupervise,
  standing,
  onNote,
  onBlurNote,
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
  visibleMonth: Date
  selected: Date
  selectedSlotId: string | null
  noteDraft: string
  hint: string | null
  huddleState: ReturnType<typeof huddleGlow>
  eotdState: ReturnType<typeof eotdGlow>
  canSupervise: boolean
  standing: ShiftBoard['standing']
  onNote: (value: string) => void
  onBlurNote: () => void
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
  const selectedKey = dayKey(selected)
  const cells = monthGrid(visibleMonth.getFullYear(), visibleMonth.getMonth())
  const daySlots = (board?.slots ?? []).filter((slot) => slotTouchesDay(slot, selectedKey))
  const dots = new Map<string, CoverageDot>()
  for (const cell of cells) {
    const statuses = (board?.slots ?? []).filter((slot) => slotTouchesDay(slot, cell.key)).map((slot) => slot.status)
    dots.set(cell.key, coverageDot(statuses))
  }

  return (
    <div role="tabpanel" aria-label="planner">
      <header className="flex items-center gap-3">
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/25">
          <Calendar className="h-6 w-6" aria-hidden />
        </span>
        <span>
          <h2 className="text-[28px] font-semibold leading-none">planner</h2>
          <p className="mt-1 text-xs text-white/55">shifts, huddles, eotds, and priorities.</p>
        </span>
      </header>
      {standing === 'clear' ? null : (
        <p className="mt-3 text-xs text-white/70">
          {standing === 'schedule_removed'
            ? 'you are off the open schedule. you can still work a stay you source.'
            : 'an admin still has to separate this account. new shifts stay closed.'}
        </p>
      )}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-lg font-semibold">priorities · {dayHeading(selected)}</h3>
        <div className="flex gap-2">
          <GlowPill glow={huddleState} idleColor={SP_COLORS.green} onClick={onHuddle}>
            <Users className="h-4 w-4" aria-hidden /> huddle
          </GlowPill>
          <GlowPill glow={eotdState} idleColor={SP_COLORS.purple} onClick={onEotd}>
            <CheckSquare className="h-4 w-4" aria-hidden /> eotd
          </GlowPill>
        </div>
      </div>
      {hint ? <p className="mt-2 text-xs text-white/60">{hint}</p> : null}
      <label className="mt-3 flex items-center gap-2 rounded-2xl border border-white/10 px-3 py-3 text-sm text-white/45">
        <Pencil className="h-4 w-4" aria-hidden />
        <input
          className="w-full bg-transparent text-white outline-none placeholder:text-white/40"
          placeholder="Add priorities for your shift..."
          value={noteDraft}
          onChange={(event) => onNote(event.target.value)}
          onBlur={onBlurNote}
        />
      </label>
      <div className="mt-6 flex items-center justify-between">
        <h3 className="text-lg font-semibold">{monthHeading(visibleMonth)}</h3>
        <div className="flex items-center gap-1 rounded-full border border-white/15 px-1 py-1 text-sm">
          <button type="button" aria-label="previous month" onClick={onPrevious} className="rounded-full p-1"><ChevronLeft className="h-4 w-4" /></button>
          <button type="button" onClick={onToday} className="px-2">today</button>
          <button type="button" aria-label="next month" onClick={onNext} className="rounded-full p-1"><ChevronRight className="h-4 w-4" /></button>
        </div>
      </div>
      <div className="mt-4 grid grid-cols-7 gap-y-2 text-center text-[11px] uppercase tracking-wide text-white/45">
        {WEEKDAYS.map((day) => <div key={day}>{day}</div>)}
      </div>
      <div className="mt-2 grid grid-cols-7 gap-y-1 text-center">
        {cells.map((cell) => {
          const dot = dots.get(cell.key) ?? null
          const isSelected = cell.key === selectedKey
          const dotFill = dot === 'open' ? SP_COLORS.red : dot === 'offered' ? SP_COLORS.yellow : dot === 'covered' ? SP_COLORS.green : 'transparent'
          return (
            <button
              key={cell.key}
              type="button"
              onClick={() => onSelectDay(cell.date)}
              className={`mx-auto flex h-12 w-10 flex-col items-center justify-center rounded-xl text-sm ${cell.inMonth ? 'text-white' : 'text-white/30'}`}
              style={isSelected ? { boxShadow: 'inset 0 0 0 1.5px #fff' } : undefined}
            >
              {cell.date.getDate()}
              <span className="mt-1 h-1.5 w-1.5 rounded-full" style={{ backgroundColor: dotFill }} />
            </button>
          )
        })}
      </div>
      <div className="mt-6 flex items-center justify-between">
        <h3 className="flex items-center gap-2 text-lg font-semibold">
          <Clock className="h-4 w-4" aria-hidden /> shifts · {dayHeading(selected)}
        </h3>
        {canSupervise ? (
          <button type="button" onClick={onManage} className="rounded-full border border-white/15 px-3 py-1 text-sm text-white/80">
            manage shifts →
          </button>
        ) : null}
      </div>
      <div className="mt-3 flex flex-col gap-2">
        {daySlots.length === 0 ? <p className="text-sm text-white/50">no shifts this day</p> : null}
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
      <div className="mt-4 grid grid-cols-3 gap-3">
        <ActionCard icon={<Users className="h-6 w-6" aria-hidden />} label="offer up shift" onClick={onOffer} />
        <ActionCard icon={<ArrowLeftRight className="h-6 w-6" aria-hidden />} label="propose shift swap" onClick={onSwap} />
        <ActionCard icon={<UserX className="h-6 w-6" aria-hidden />} label="set unavailability" onClick={onUnavailable} />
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
    <div role="tabpanel" aria-label="my shifts">
      <h2 className="text-[28px] font-semibold">my shifts</h2>
      <p className="mt-1 text-xs text-white/55">shifts you hold, including one you offered that nobody has taken.</p>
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
  onDesignation,
  onSecondment
}: {
  board: ShiftBoard | null
  busy: boolean
  canSupervise: boolean
  onRespond: (notice: StaffNotice, accept: boolean) => void
  onCancelSwap: (swapId: string) => void
  onDesignation: () => void
  onSecondment: () => void
}) {
  const notices = board?.notices ?? []
  const outgoing = (board?.swaps ?? []).filter((swap) => swap.proposerPersonId === board?.personId)
  return (
    <div role="tabpanel" aria-label="offers">
      <h2 className="text-[28px] font-semibold">offers</h2>
      <p className="mt-1 text-xs text-white/55">shifts offered up, swaps, designations, and secondments.</p>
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
            {notice.body ? <p className="text-xs text-white/60">{notice.body}</p> : null}
            <div className="mt-2 flex gap-2">
              <button type="button" disabled={busy} className="rounded-full border border-white/20 px-3 py-1 text-xs" onClick={() => onRespond(notice, true)}>{notice.kind === 'shift_available' ? 'take' : 'accept'}</button>
              <button type="button" disabled={busy} className="rounded-full border border-white/20 px-3 py-1 text-xs text-white/60" onClick={() => onRespond(notice, false)}>decline</button>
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

function PrioritiesPage({ board, selectedKey }: { board: ShiftBoard | null; selectedKey: string }) {
  const notes = board?.dayNotes ?? []
  const reports = (board?.reports ?? []).filter((report) => report.personId === board?.personId)
  const days = new Set<string>([selectedKey, ...notes.map((note) => note.onDate), ...reports.map((report) => dayKeyFromIso(report.startsAt))])
  const ordered = Array.from(days).filter((day) => day <= selectedKey).sort((left, right) => right.localeCompare(left))
  return (
    <div role="tabpanel" aria-label="priorities">
      <h2 className="text-[28px] font-semibold">priorities</h2>
      <p className="mt-1 text-xs text-white/55">huddle reports, eotds, and notes through {selectedKey}.</p>
      <div className="mt-4 flex flex-col gap-4">
        {ordered.map((day) => {
          const note = notes.find((entry) => entry.onDate === day)
          const dayReports = reports.filter((report) => dayKeyFromIso(report.startsAt) === day)
          if (!note && dayReports.length === 0 && day !== selectedKey) return null
          return (
            <section key={day} className="rounded-2xl border border-white/10 px-3 py-3">
              <h3 className="text-sm font-semibold">{day}</h3>
              {note?.body ? <p className="mt-2 text-sm text-white/80">{note.body}</p> : <p className="mt-2 text-xs text-white/40">no priorities note</p>}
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

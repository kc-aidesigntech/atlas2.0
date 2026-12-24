/**
 * Forms drawn inside the shift planner notebook. End of the day (EOTD) is the
 * report due near the end of a shift.
 */
import React from 'react'
import { AtlasTextButton } from '@/features/atlas2026/components/AtlasPrimitives'
import { DAY_MARKS, fromLocalInput, toLocalInput, type ShiftKind } from '@/features/atlas2026/calendar/domain/shiftPlannerRules'
import {
  loadEligibleStaff,
  logAttendance,
  offerDesignation,
  offerSecondment,
  offerShift,
  reclaimShift,
  proposeSwap,
  publishShift,
  saveShiftReport,
  blockHeldShifts,
  updateOneOff,
  takeShift,
  assignOnCall,
  claimOnCall,
  releaseOnCall,
  type EligiblePerson,
  type ShiftBoard,
  type ShiftSlot
} from '@/features/atlas2026/calendar/data/shiftPlannerRepository'
import { PlannerField, PlannerOverlay, plannerInputClass, statusColor } from './plannerChrome'
import { statusLabel } from '@/features/atlas2026/calendar/domain/shiftPlannerRules'

export type PlannerDialog =
  | { type: 'manage'; day: Date }
  | { type: 'source' }
  | { type: 'swap'; slotId?: string }
  | { type: 'huddle'; slotId: string }
  | { type: 'eotd'; slotId: string }
  | { type: 'detail'; slotId: string }
  | { type: 'designation' }
  | { type: 'secondment' }

interface PlannerDialogsProps {
  dialog: PlannerDialog
  board: ShiftBoard
  busy: boolean
  canSupervise: boolean
  canTake: (slot: ShiftSlot) => boolean
  canClaimOnCall: (slot: ShiftSlot) => boolean
  onClose: () => void
  onSwap: (slotId: string) => void
  run: (action: () => Promise<unknown>) => Promise<boolean>
}

function slotById(board: ShiftBoard, slotId: string): ShiftSlot | null {
  return board.slots.find((slot) => slot.id === slotId) ?? null
}

export default function PlannerDialogs({ dialog, board, busy, canSupervise, canTake, canClaimOnCall, onClose, onSwap, run }: PlannerDialogsProps) {
  async function commit(action: () => Promise<unknown>) {
    const saved = await run(action)
    if (saved) onClose()
  }

  switch (dialog.type) {
    case 'manage':
      return <PublishForm busy={busy} day={dialog.day} onClose={onClose} onSubmit={(input) => commit(() => publishShift(input))} />
    case 'source':
      return (
        <PublishForm
          busy={busy}
          sourced
          personId={board.personId}
          onClose={onClose}
          onSubmit={(input) => commit(() => publishShift(input))}
        />
      )
    case 'swap':
      return <SwapForm board={board} initialSlotId={dialog.slotId} busy={busy} onClose={onClose} onSubmit={(slotId, counterSlotId) => commit(() => proposeSwap(slotId, counterSlotId))} />
    case 'huddle':
      return <ReportForm dialog={dialog} board={board} busy={busy} onClose={onClose} onSubmit={(payload) => commit(() => saveShiftReport(dialog.slotId, 'huddle', payload))} />
    case 'eotd':
      return <ReportForm dialog={dialog} board={board} busy={busy} onClose={onClose} onSubmit={(payload) => commit(() => saveShiftReport(dialog.slotId, 'eotd', payload))} />
    case 'detail':
      return (
        <DetailForm
          slot={slotById(board, dialog.slotId)}
          board={board}
          busy={busy}
          canSupervise={canSupervise}
          canTake={canTake}
          canClaimOnCall={canClaimOnCall}
          onClose={onClose}
          onTake={(slotId) => commit(() => takeShift(slotId))}
          onOffer={(slotId) => commit(() => offerShift(slotId))}
          onReclaim={(slotId) => commit(() => reclaimShift(slotId))}
          onSwap={onSwap}
          onAttendance={(slotId, personId, kind) => commit(() => logAttendance(slotId, personId, kind, ''))}
          onAssignOnCall={(slotId, personId) => commit(() => assignOnCall(slotId, personId))}
          onClaimOnCall={(slotId) => commit(() => claimOnCall(slotId))}
          onReleaseOnCall={(slotId) => commit(() => releaseOnCall(slotId))}
        />
      )
    case 'designation':
      return <DesignationForm busy={busy} onClose={onClose} onSubmit={(personId, designation) => commit(() => offerDesignation(personId, designation))} />
    case 'secondment':
      return <SecondmentForm busy={busy} onClose={onClose} onSubmit={(personId, host, startsOn, endsOn) => commit(() => offerSecondment(personId, host, startsOn, endsOn))} />
    default: {
      const unreachable: never = dialog
      return unreachable
    }
  }
}

function PublishForm({
  busy,
  day,
  sourced = false,
  personId = null,
  onClose,
  onSubmit
}: {
  busy: boolean
  day?: Date
  sourced?: boolean
  personId?: string | null
  onClose: () => void
  onSubmit: (input: {
    slotId: null
    kind: ShiftKind
    label: string
    startsAt: string
    endsAt: string
    note: string
    assigneePersonId: string | null
    sourcedByPersonId: string | null
  }) => void
}) {
  const [kind, setKind] = React.useState<ShiftKind>('respite')
  const [label, setLabel] = React.useState('respite')
  const [starts, setStarts] = React.useState(() => toLocalInput(day ? new Date(day.getFullYear(), day.getMonth(), day.getDate(), 9) : new Date()))
  const [ends, setEnds] = React.useState(() => toLocalInput(day ? new Date(day.getFullYear(), day.getMonth(), day.getDate(), 13) : new Date(Date.now() + 4 * 60 * 60 * 1000)))
  const [note, setNote] = React.useState('')
  const [assignee, setAssignee] = React.useState('')
  const [people, setPeople] = React.useState<EligiblePerson[]>([])

  React.useEffect(() => {
    if (sourced) return
    let cancelled = false
    void loadEligibleStaff(kind).then((rows) => {
      if (!cancelled) setPeople(rows)
    }).catch(() => {
      if (!cancelled) setPeople([])
    })
    return () => {
      cancelled = true
    }
  }, [kind, sourced])

  function submit(event: React.FormEvent) {
    event.preventDefault()
    const startsAt = fromLocalInput(starts)
    const endsAt = fromLocalInput(ends)
    if (!startsAt || !endsAt) return
    const assigneePersonId = sourced ? personId : assignee || null
    onSubmit({
      slotId: null,
      kind,
      label: label.trim() || kind,
      startsAt,
      endsAt,
      note,
      assigneePersonId,
      sourcedByPersonId: sourced ? personId : null
    })
  }

  return (
    <PlannerOverlay title={sourced ? 'source a stay' : 'manage shifts'} onClose={onClose}>
      <form className="flex flex-col gap-3" onSubmit={submit}>
        <PlannerField label="kind">
          <select className={plannerInputClass} value={kind} onChange={(event) => {
            const next = event.target.value === 'warmline' ? 'warmline' : 'respite'
            setKind(next)
            setLabel(next)
          }}>
            <option value="respite">respite</option>
            <option value="warmline">warmline</option>
          </select>
        </PlannerField>
        <PlannerField label="label">
          <input className={plannerInputClass} value={label} onChange={(event) => setLabel(event.target.value)} />
        </PlannerField>
        <PlannerField label="starts">
          <input className={plannerInputClass} type="datetime-local" value={starts} onChange={(event) => setStarts(event.target.value)} />
        </PlannerField>
        <PlannerField label="ends">
          <input className={plannerInputClass} type="datetime-local" value={ends} onChange={(event) => setEnds(event.target.value)} />
        </PlannerField>
        {sourced ? null : (
          <PlannerField label="assign (leave empty to open the shift)">
            <select className={plannerInputClass} value={assignee} onChange={(event) => setAssignee(event.target.value)}>
              <option value="">open</option>
              {people.map((person) => (
                <option key={person.personId} value={person.personId}>
                  {person.displayName}{person.standing === 'clear' ? '' : ` · ${person.standing.replace(/_/g, ' ')}`}
                </option>
              ))}
            </select>
          </PlannerField>
        )}
        <PlannerField label="note">
          <input className={plannerInputClass} value={note} onChange={(event) => setNote(event.target.value)} />
        </PlannerField>
        <button type="submit" disabled={busy || (sourced && !personId)} className="rounded-full border border-white/20 px-4 py-2 text-sm disabled:opacity-40">
          {sourced ? 'source this stay' : 'publish'}
        </button>
      </form>
    </PlannerOverlay>
  )
}

export function LegacyUnavailability({
  board,
  busy,
  onSave,
  onClear
}: {
  board: ShiftBoard
  busy: boolean
  onSave: (action: () => Promise<unknown>) => Promise<boolean>
  onClear: (id: string) => void
}) {
  const [starts, setStarts] = React.useState(() => toLocalInput(new Date()))
  const [ends, setEnds] = React.useState(() => toLocalInput(new Date(Date.now() + 8 * 60 * 60 * 1000)))
  const [note, setNote] = React.useState('')
  const [editingId, setEditingId] = React.useState<string | null>(null)
  const [editError, setEditError] = React.useState('')
  const upcoming = board.slots.filter((slot) => slot.assigneePersonId === board.personId && new Date(slot.endsAt).getTime() > Date.now())
  const [toBlock, setToBlock] = React.useState<string[]>([])
  const oneOffs = board.unavailability.filter((item) => !item.projected)

  function editWindow(window: ShiftBoard['unavailability'][number]) {
    setEditingId(window.id)
    setEditError('')
    setStarts(toLocalInput(new Date(window.startsAt)))
    setEnds(toLocalInput(new Date(window.endsAt)))
    setNote(window.note || '')
  }

  return (
    <details className="mt-5 border-t border-white/15 pt-3">
      <summary className="cursor-pointer font-semibold">One-off windows and held shifts</summary>
      {editingId && <form className="mt-4 flex flex-col gap-3" onSubmit={(event) => {
        event.preventDefault()
        const original = oneOffs.find((w) => w.id === editingId)
        const startsAt = original && starts === toLocalInput(new Date(original.startsAt)) ? original.startsAt : fromLocalInput(starts)
        const endsAt = original && ends === toLocalInput(new Date(original.endsAt)) ? original.endsAt : fromLocalInput(ends)
        if (!startsAt || !endsAt || Date.parse(endsAt) <= Date.parse(startsAt)) { setEditError('Choose an end after the start.'); return }
        void onSave(() => updateOneOff(editingId, startsAt, endsAt, note)).then((saved) => {
          if (saved) setEditingId(null)
          else setEditError('This window could not be updated. Reload the planner and try again.')
        })
      }}>
        <h4>Edit one-off window</h4>
        <PlannerField label="from">
          <input className={plannerInputClass} type="datetime-local" value={starts} onChange={(event) => setStarts(event.target.value)} />
        </PlannerField>
        <PlannerField label="until">
          <input className={plannerInputClass} type="datetime-local" value={ends} onChange={(event) => setEnds(event.target.value)} />
        </PlannerField>
        <PlannerField label="note">
          <input className={plannerInputClass} value={note} onChange={(event) => setNote(event.target.value)} />
        </PlannerField>
        <AtlasTextButton type="submit" disabled={busy}>Save window</AtlasTextButton>
        {editError && <p role="alert">{editError}</p>}
        <AtlasTextButton type="button" onClick={() => setEditingId(null)}>Cancel edit</AtlasTextButton>
      </form>}
      <fieldset className="mt-4 flex flex-col gap-2 text-sm">
        <legend className="text-white/70">Block an upcoming shift without giving up coverage</legend>
        {upcoming.length ? upcoming.map((slot) => (
          <label key={slot.id} className="flex items-center gap-2">
            <input type="checkbox" checked={slot.conflicts?.includes('unavailable') || toBlock.includes(slot.id)}
              disabled={busy || slot.conflicts?.includes('unavailable')}
              onChange={() => setToBlock((ids) => ids.includes(slot.id) ? ids.filter((id) => id !== slot.id) : [...ids, slot.id])} />
            <span>{slot.label} · {new Date(slot.startsAt).toLocaleString()}</span>
          </label>
        )) : <p className="text-white/50">no upcoming shifts on your hook</p>}
        <AtlasTextButton
          type="button"
          disabled={busy || !toBlock.length}
          onClick={() => void onSave(() => blockHeldShifts(toBlock)).then((saved) => { if (saved) setToBlock([]) })}
        >
          Block selected shifts
        </AtlasTextButton>
      </fieldset>
      <ul className="mt-4 flex flex-col gap-2 text-sm">
        {oneOffs.map((window) => (
          <li key={window.id} className="flex items-center justify-between gap-2">
            <span>{new Date(window.startsAt).toLocaleString()} – {new Date(window.endsAt).toLocaleString()}{window.note ? ` · ${window.note}` : ''}</span>
            <span className="flex gap-2">
              <AtlasTextButton type="button" disabled={busy} onClick={() => editWindow(window)}>Edit</AtlasTextButton>
              <AtlasTextButton type="button" disabled={busy} onClick={() => { if (editingId === window.id) setEditingId(null); onClear(window.id) }}>Clear</AtlasTextButton>
            </span>
          </li>
        ))}
      </ul>
    </details>
  )
}

function SwapForm({
  board,
  initialSlotId,
  busy,
  onClose,
  onSubmit
}: {
  board: ShiftBoard
  initialSlotId?: string
  busy: boolean
  onClose: () => void
  onSubmit: (slotId: string, counterSlotId: string) => void
}) {
  const mine = board.slots.filter((slot) => slot.status === 'covered' && slot.assigneePersonId === board.personId)
  const theirs = board.slots.filter((slot) => slot.status === 'covered' && slot.assigneePersonId && slot.assigneePersonId !== board.personId)
  const [slotId, setSlotId] = React.useState(mine.find(slot => slot.id === initialSlotId)?.id ?? mine[0]?.id ?? '')
  const [counterSlotId, setCounterSlotId] = React.useState(theirs[0]?.id ?? '')

  return (
    <PlannerOverlay title="propose a shift swap" onClose={onClose}>
      <form className="flex flex-col gap-3" onSubmit={(event) => {
        event.preventDefault()
        if (slotId && counterSlotId) onSubmit(slotId, counterSlotId)
      }}>
        <PlannerField label="your scheduled shift">
          <select className={plannerInputClass} value={slotId} onChange={(event) => setSlotId(event.target.value)}>
            {mine.map((slot) => <option key={slot.id} value={slot.id}>{slot.label} · {new Date(slot.startsAt).toLocaleString()}</option>)}
          </select>
        </PlannerField>
        <PlannerField label="their scheduled shift">
          <select className={plannerInputClass} value={counterSlotId} onChange={(event) => setCounterSlotId(event.target.value)}>
            {theirs.map((slot) => <option key={slot.id} value={slot.id}>{slot.assigneeName || 'someone'} · {slot.label} · {new Date(slot.startsAt).toLocaleString()}</option>)}
          </select>
        </PlannerField>
        <button type="submit" disabled={busy || !slotId || !counterSlotId} className="rounded-full border border-white/20 px-4 py-2 text-sm disabled:opacity-40">propose</button>
      </form>
    </PlannerOverlay>
  )
}

function ReportForm({
  dialog,
  board,
  busy,
  onClose,
  onSubmit
}: {
  dialog: { type: 'huddle' | 'eotd'; slotId: string }
  board: ShiftBoard
  busy: boolean
  onClose: () => void
  onSubmit: (payload: Record<string, string>) => void
}) {
  const existing = board.reports.find((report) => report.slotId === dialog.slotId && report.kind === dialog.type && report.personId === board.personId)
  const [first, setFirst] = React.useState(dialog.type === 'huddle' ? existing?.willDo || '' : existing?.didDo || '')
  const [second, setSecond] = React.useState(dialog.type === 'huddle' ? existing?.successMeasure || '' : existing?.metMeasures || '')
  const [stucks, setStucks] = React.useState(existing?.stucks || '')
  const [dayMark, setDayMark] = React.useState(existing?.dayMark || '')
  const huddle = dialog.type === 'huddle'

  return (
    <PlannerOverlay title={huddle ? 'huddle' : 'eotd'} onClose={onClose}>
      <form className="flex flex-col gap-3" onSubmit={(event) => {
        event.preventDefault()
        if (huddle) {
          onSubmit({ will_do: first, success_measure: second, stucks })
          return
        }
        onSubmit({ did_do: first, met_measures: second, stucks, day_mark: dayMark })
      }}>
        <PlannerField label={huddle ? 'what will you do during this shift?' : 'what did you do during your shift?'}>
          <textarea className={plannerInputClass} rows={3} value={first} onChange={(event) => setFirst(event.target.value)} />
        </PlannerField>
        <PlannerField label={huddle ? 'how are you measuring your success?' : 'how well did you meet or exceed your measures?'}>
          <textarea className={plannerInputClass} rows={3} value={second} onChange={(event) => setSecond(event.target.value)} />
        </PlannerField>
        <PlannerField label="what are your stucks?">
          <textarea className={plannerInputClass} rows={3} value={stucks} onChange={(event) => setStucks(event.target.value)} />
        </PlannerField>
        {huddle ? null : (
          <fieldset className="flex flex-col gap-2 text-sm">
            <legend className="text-xs text-white/70">how did your day go</legend>
            {DAY_MARKS.map((mark) => (
              <label key={mark.value} className="flex items-center gap-2">
                <input type="radio" name="day-mark" checked={dayMark === mark.value} onChange={() => setDayMark(mark.value)} />
                {mark.label}
              </label>
            ))}
          </fieldset>
        )}
        <button type="submit" disabled={busy || !first.trim() || !second.trim() || !stucks.trim() || (!huddle && !dayMark)} className="rounded-full border border-white/20 px-4 py-2 text-sm disabled:opacity-40">
          submit
        </button>
      </form>
    </PlannerOverlay>
  )
}

function DetailForm({
  slot,
  board,
  busy,
  canSupervise,
  canTake,
  canClaimOnCall,
  onClose,
  onTake,
  onOffer,
  onReclaim,
  onSwap,
  onAttendance,
  onAssignOnCall,
  onClaimOnCall,
  onReleaseOnCall
}: {
  slot: ShiftSlot | null
  board: ShiftBoard
  busy: boolean
  canSupervise: boolean
  canTake: (slot: ShiftSlot) => boolean
  canClaimOnCall: (slot: ShiftSlot) => boolean
  onClose: () => void
  onTake: (slotId: string) => void
  onOffer: (slotId: string) => void
  onReclaim: (slotId: string) => void
  onSwap: (slotId: string) => void
  onAttendance: (slotId: string, personId: string, kind: 'callout' | 'no_call_no_show') => void
  onAssignOnCall: (slotId: string, personId: string | null) => void
  onClaimOnCall: (slotId: string) => void
  onReleaseOnCall: (slotId: string) => void
}) {
  const [people, setPeople] = React.useState<EligiblePerson[]>([])
  const [backupId, setBackupId] = React.useState(slot?.onCallPersonId ?? '')
  React.useEffect(() => {
    setBackupId(slot?.onCallPersonId ?? '')
    if (!canSupervise || !slot?.assigneePersonId) {
      setPeople([])
      return
    }
    let cancelled = false
    void loadEligibleStaff(slot.kind).then((rows) => {
      if (!cancelled) setPeople(rows.filter((person) => person.personId !== slot.assigneePersonId))
    }).catch(() => {
      if (!cancelled) setPeople([])
    })
    return () => {
      cancelled = true
    }
  }, [canSupervise, slot])
  if (!slot) return <PlannerOverlay title="shift" onClose={onClose}><p className="text-sm text-white/70">that shift is outside this month.</p></PlannerOverlay>
  const color = statusColor(slot.status)
  const mine = slot.assigneePersonId === board.personId
  const backup = slot.onCallPersonId === board.personId
  const logged = board.attendance.filter((row) => row.slotId === slot.id)
  return (
    <PlannerOverlay title={slot.label} onClose={onClose}>
      <p className="text-sm text-white/70">{slot.kind} · {statusLabel(slot.status)} · {new Date(slot.startsAt).toLocaleString()}</p>
      {slot.assigneeName ? <p className="mt-1 text-sm">on the hook: {slot.assigneeName}</p> : <p className="mt-1 text-sm" style={{ color }}>open</p>}
      <p className="mt-1 text-sm">{slot.onCallName ? `on call: ${slot.onCallName}` : 'on-call seat open'}</p>
      {slot.conflicts?.length ? <p role="status" className="mt-2 text-sm">Coverage conflict: {slot.conflicts.join(', ')}. The shift is still assigned.</p> : null}
      <div className="mt-4 flex flex-wrap gap-2">
        {canTake(slot) ? <button type="button" disabled={busy} className="rounded-full border border-white/20 px-4 py-2 text-sm" onClick={() => onTake(slot.id)}>take shift</button> : null}
        {mine && slot.status === 'covered' ? <button type="button" disabled={busy} className="rounded-full border border-white/20 px-4 py-2 text-sm" onClick={() => onOffer(slot.id)}>offer up</button> : null}
        {mine && slot.status === 'covered' && <AtlasTextButton disabled={busy} onClick={() => onSwap(slot.id)}>Propose swap</AtlasTextButton>}
        {mine && slot.status === 'offered' ? <button type="button" disabled={busy} className="rounded-full border border-white/20 px-4 py-2 text-sm" onClick={() => onReclaim(slot.id)}>take it back</button> : null}
        {canClaimOnCall(slot) ? <button type="button" disabled={busy} className="rounded-full border border-white/20 px-4 py-2 text-sm" onClick={() => onClaimOnCall(slot.id)}>Claim on-call</button> : null}
        {backup ? <button type="button" disabled={busy} className="rounded-full border border-white/20 px-4 py-2 text-sm" onClick={() => onReleaseOnCall(slot.id)}>Release on-call</button> : null}
        {canSupervise && slot.assigneePersonId ? (
          <>
            <button type="button" disabled={busy} className="rounded-full border border-white/20 px-4 py-2 text-sm" onClick={() => onAttendance(slot.id, slot.assigneePersonId!, 'callout')}>log callout</button>
            <button type="button" disabled={busy} className="rounded-full border border-white/20 px-4 py-2 text-sm" onClick={() => onAttendance(slot.id, slot.assigneePersonId!, 'no_call_no_show')}>log no-call no-show</button>
          </>
        ) : null}
      </div>
      {canSupervise && slot.assigneePersonId ? (
        <form className="mt-4 flex flex-col gap-3" onSubmit={(event) => {
          event.preventDefault()
          onAssignOnCall(slot.id, backupId || null)
        }}>
          <PlannerField label="On-call backup">
            <select className={plannerInputClass} value={backupId} onChange={(event) => setBackupId(event.target.value)}>
              <option value="">Open on-call seat</option>
              {backupId && !people.some((person) => person.personId === backupId) &&
                <option value={backupId}>{slot.onCallName || 'Current backup'}</option>}
              {people.map((person) => <option key={person.personId} value={person.personId}>{person.displayName}</option>)}
            </select>
          </PlannerField>
          <button type="submit" disabled={busy} className="rounded-full border border-white/20 px-4 py-2 text-sm disabled:opacity-40">Save on-call</button>
        </form>
      ) : null}
      {logged.length ? (
        <ul className="mt-4 text-xs text-white/60">
          {logged.map((row) => <li key={row.id}>{row.kind === 'callout' ? 'callout' : 'no-call no-show'} · {row.personName}</li>)}
        </ul>
      ) : null}
    </PlannerOverlay>
  )
}

function DesignationForm({
  busy,
  onClose,
  onSubmit
}: {
  busy: boolean
  onClose: () => void
  onSubmit: (personId: string, designation: string) => void
}) {
  const [people, setPeople] = React.useState<EligiblePerson[]>([])
  const [personId, setPersonId] = React.useState('')
  const [designation, setDesignation] = React.useState('warmline_operator')
  React.useEffect(() => {
    let cancelled = false
    void loadEligibleStaff('warmline').then((rows) => {
      if (cancelled) return
      setPeople(rows)
      setPersonId(rows[0]?.personId ?? '')
    }).catch(() => {
      if (!cancelled) setPeople([])
    })
    return () => {
      cancelled = true
    }
  }, [])
  return (
    <PlannerOverlay title="offer a designation" onClose={onClose}>
      <form className="flex flex-col gap-3" onSubmit={(event) => {
        event.preventDefault()
        if (personId) onSubmit(personId, designation)
      }}>
        <PlannerField label="person">
          <select className={plannerInputClass} value={personId} onChange={(event) => setPersonId(event.target.value)}>
            {people.map((person) => <option key={person.personId} value={person.personId}>{person.displayName}</option>)}
          </select>
        </PlannerField>
        <PlannerField label="designation">
          <select className={plannerInputClass} value={designation} onChange={(event) => setDesignation(event.target.value)}>
            <option value="warmline_operator">warmline operator</option>
            <option value="mentor">mentor</option>
            <option value="group_facilitator">group facilitator</option>
          </select>
        </PlannerField>
        <button type="submit" disabled={busy || !personId} className="rounded-full border border-white/20 px-4 py-2 text-sm disabled:opacity-40">send offer</button>
      </form>
    </PlannerOverlay>
  )
}

function SecondmentForm({
  busy,
  onClose,
  onSubmit
}: {
  busy: boolean
  onClose: () => void
  onSubmit: (personId: string, host: string, startsOn: string, endsOn: string) => void
}) {
  const [people, setPeople] = React.useState<EligiblePerson[]>([])
  const [personId, setPersonId] = React.useState('')
  const [host, setHost] = React.useState('')
  const [startsOn, setStartsOn] = React.useState('')
  const [endsOn, setEndsOn] = React.useState('')
  React.useEffect(() => {
    let cancelled = false
    void loadEligibleStaff('travel').then((rows) => {
      if (cancelled) return
      setPeople(rows)
      setPersonId(rows[0]?.personId ?? '')
    }).catch(() => {
      if (!cancelled) setPeople([])
    })
    return () => {
      cancelled = true
    }
  }, [])
  return (
    <PlannerOverlay title="offer a secondment" onClose={onClose}>
      <form className="flex flex-col gap-3" onSubmit={(event) => {
        event.preventDefault()
        if (personId && host.trim() && startsOn) onSubmit(personId, host.trim(), startsOn, endsOn)
      }}>
        <PlannerField label="travel peer">
          <select className={plannerInputClass} value={personId} onChange={(event) => setPersonId(event.target.value)}>
            {people.map((person) => <option key={person.personId} value={person.personId}>{person.displayName}</option>)}
          </select>
        </PlannerField>
        <PlannerField label="host">
          <input className={plannerInputClass} value={host} onChange={(event) => setHost(event.target.value)} />
        </PlannerField>
        <PlannerField label="starts">
          <input className={plannerInputClass} type="date" value={startsOn} onChange={(event) => setStartsOn(event.target.value)} />
        </PlannerField>
        <PlannerField label="ends">
          <input className={plannerInputClass} type="date" value={endsOn} onChange={(event) => setEndsOn(event.target.value)} />
        </PlannerField>
        <button type="submit" disabled={busy || !personId || !host.trim() || !startsOn} className="rounded-full border border-white/20 px-4 py-2 text-sm disabled:opacity-40">send offer</button>
      </form>
    </PlannerOverlay>
  )
}

import React from 'react'
import { useSupabaseAuth } from '@/auth/SupabaseAuthProvider'
import { AtlasTextButton } from '@/features/atlas2026/components/AtlasPrimitives'
import {
  decideTimeOff, loadMyTimeOff, loadTeamAttention, markAvailabilityReviewed, markTimeOffDecisionRead, requestTimeOff,
  type ImpactShift, type MyTimeOff, type TeamAttention
} from '../../data-access/calendarImpactRepository'
import { dayKey, weekRow } from '../../domain/shiftPlannerRules'
import { PlannerField, plannerInputClass } from './plannerChrome'

interface CalendarAttentionProps {
  canSupervise: boolean
  selected: Date
  onOpenShifts: (ids: string[], day: Date) => void
  onChanged: () => void
}

const shiftDate = new Intl.DateTimeFormat(undefined, {
  month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short'
})
const span = (request: { from: string; through: string; zone: string }) =>
  `${request.from}${request.from === request.through ? '' : ` through ${request.through}`} · ${request.zone}`

function AffectedShifts({ shifts, onOpen, disabled }: {
  shifts: ImpactShift[]; onOpen?: CalendarAttentionProps['onOpenShifts']; disabled: boolean
}) {
  if (!shifts.length) return <p>No upcoming published shifts overlap.</p>
  const weeks = new Map<string, ImpactShift[]>()
  for (const shift of shifts) {
    const week = weekRow(new Date(shift.startsAt))[0].key
    const group = weeks.get(week)
    if (group) group.push(shift)
    else weeks.set(week, [shift])
  }
  return <div className="space-y-2">{[...weeks].map(([week, group]) => <div key={week}>
    <ul className="list-inside list-disc">{group.map(s => <li key={s.id}>
      {s.label} · {shiftDate.format(new Date(s.startsAt))} – {shiftDate.format(new Date(s.endsAt))}
    </li>)}</ul>
    {onOpen && <AtlasTextButton type="button" disabled={disabled}
      onClick={() => onOpen(group.map(s => s.id), new Date(group[0].startsAt))}>
      Open {group.length} {group.length === 1 ? 'shift' : 'shifts'} in week of {week}
    </AtlasTextButton>}
  </div>)}</div>
}

type Write = (action: () => Promise<unknown>, success: string) => Promise<void>

function TeamQueue({ queue, busy, onOpenShifts, write }: {
  queue: TeamAttention; busy: boolean; onOpenShifts: CalendarAttentionProps['onOpenShifts']; write: Write
}) {
  return <section aria-label="Scheduler attention" className="space-y-4">
    <h3 className="text-xl font-semibold">Scheduler attention</h3>
    <div className="space-y-2">
      <h4 className="font-semibold">Availability changes</h4>
      <p>These changes are already in effect. Reviewing one does not release a shift.</p>
      {!queue.availability.length && <p>No availability changes need attention.</p>}
      {queue.availability.map(c => <article key={c.personId} className="space-y-2 border-t border-white/15 pt-2">
        <h5 className="font-semibold">{c.personName || 'Staff member'} · {c.reviewed ? 'Reviewed' : 'New change'}</h5>
        <p>Updated {shiftDate.format(new Date(c.changedAt))}{c.shifts.length > 0 && ' · Still assigned · needs coverage'}</p>
        <AffectedShifts shifts={c.shifts} onOpen={onOpenShifts} disabled={busy} />
        {!c.reviewed && <AtlasTextButton type="button" disabled={busy} onClick={() => void write(
          () => markAvailabilityReviewed(c), 'Availability change reviewed. Unresolved shifts stay on the list.'
        )}>Mark reviewed</AtlasTextButton>}
      </article>)}
    </div>
    <div className="space-y-2">
      <h4 className="font-semibold">Time-off decisions and coverage</h4>
      {!queue.timeOff.length && <p>No time-off requests need a decision or coverage.</p>}
      {queue.timeOff.map(t => <article key={t.id} className="space-y-2 border-t border-white/15 pt-2">
        <h5 className="font-semibold">{t.personName || 'Staff member'} · {span(t)}</h5>
        <p>{t.status === 'pending' ? 'Pending decision · these dates are not blocked by this request yet.'
          : 'Approved · Still assigned · needs coverage'}</p>
        <AffectedShifts shifts={t.shifts} onOpen={onOpenShifts} disabled={busy} />
        {t.status === 'pending' && <div className="flex flex-wrap gap-2">
          <AtlasTextButton type="button" disabled={busy} onClick={() => void write(() => decideTimeOff(t.id, true),
            'Time off approved. The requester was notified. Existing shifts remain assigned.')}>Approve time off</AtlasTextButton>
          <AtlasTextButton type="button" disabled={busy} onClick={() => void write(() => decideTimeOff(t.id, false),
            'Time off denied. The requester was notified. Their schedule is unchanged.')}>Deny time off</AtlasTextButton>
        </div>}
      </article>)}
    </div>
  </section>
}

function RequestForm({ selected, busy, write }: { selected: Date; busy: boolean; write: Write }) {
  const [from, setFrom] = React.useState(dayKey(selected))
  const [through, setThrough] = React.useState(from)
  const [note, setNote] = React.useState('')
  const attempt = React.useRef<{ key: string; id: string } | null>(null)
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  function submit(e: React.FormEvent) {
    e.preventDefault()
    const key = JSON.stringify([from, through, zone, note])
    if (attempt.current?.key !== key) attempt.current = { key, id: crypto.randomUUID() }
    const id = attempt.current.id
    void write(async () => {
      await requestTimeOff(id, from, through, zone, note)
      setNote('')
      attempt.current = null
    }, 'Time-off request sent. Your dates are not blocked until approved.')
  }
  return <form onSubmit={submit}>
    <fieldset disabled={busy} className="min-w-0 space-y-3">
      <legend className="text-xl font-semibold">Request time off</legend>
      <p>Request whole days in {zone}. For recurring or immediate unavailability, use My unavailability instead.</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <PlannerField label="From"><input type="date" required className={plannerInputClass} value={from}
          onChange={e => { setFrom(e.target.value); if (e.target.value > through) setThrough(e.target.value) }} /></PlannerField>
        <PlannerField label="Through (included)"><input type="date" required className={plannerInputClass}
          min={from} value={through} onChange={e => setThrough(e.target.value)} /></PlannerField>
      </div>
      <PlannerField label="Private note (optional; only you can see this)">
        <input className={plannerInputClass} value={note} onChange={e => setNote(e.target.value)} />
      </PlannerField>
      <AtlasTextButton type="submit">Request time off</AtlasTextButton>
    </fieldset>
  </form>
}

function RequestHistory({ mine, busy, write }: { mine: MyTimeOff[]; busy: boolean; write: Write }) {
  return <section aria-label="My time-off requests" className="space-y-2">
    <h3 className="font-semibold">My time-off requests</h3>
    {!mine.length && <p>You have no dated requests.</p>}
    {mine.map(t => <article key={t.id} className="space-y-2 border-t border-white/15 pt-2">
      <h4 className="font-semibold">{span(t)}</h4>
      <p>{t.unreadNoticeId && <strong>New decision · </strong>}
        {t.status === 'approved' ? 'Approved · these dates are blocked.' : t.status === 'denied'
          ? 'Denied · your schedule is unchanged.' : 'Pending · waiting for a scheduling decision.'}
        {t.decidedAt && ` Decided ${shiftDate.format(new Date(t.decidedAt))}.`}</p>
      {t.privateNote && <p className="break-words">Private note: {t.privateNote}</p>}
      {t.status !== 'denied' && t.shifts.length > 0 && <>
        <p>{t.status === 'approved' ? 'Still assigned · needs coverage' : 'Still assigned during the requested dates'}</p>
        <AffectedShifts shifts={t.shifts} disabled={busy} />
      </>}
      {t.unreadNoticeId && <AtlasTextButton type="button" disabled={busy} onClick={() => void write(
        () => markTimeOffDecisionRead(t.unreadNoticeId), 'Decision marked as read.'
      )}>Mark as read</AtlasTextButton>}
    </article>)}
  </section>
}

function AttentionWorkspace({ canSupervise, selected, onOpenShifts, onChanged }: CalendarAttentionProps) {
  const [mine, setMine] = React.useState<MyTimeOff[] | null>(null)
  const [queue, setQueue] = React.useState<TeamAttention | null>(null)
  const [busy, setBusy] = React.useState(true)
  const [error, setError] = React.useState('')
  const [message, setMessage] = React.useState('')
  const active = React.useRef(false)
  const inFlight = React.useRef(false)
  const generation = React.useRef(0)
  const reload = React.useCallback(async () => {
    const token = ++generation.current
    setBusy(true); setError('')
    try {
      const [personal, team] = await Promise.all([loadMyTimeOff(), canSupervise ? loadTeamAttention() : null])
      if (token === generation.current) { setMine(personal); setQueue(team) }
    } catch (e) {
      if (token === generation.current) {
        setQueue(null); setMine(null); setError(e instanceof Error ? e.message : 'Schedule settings could not be loaded.')
      }
    } finally { if (token === generation.current) setBusy(false) }
  }, [canSupervise])
  React.useEffect(() => {
    active.current = true
    void reload()
    return () => { active.current = false; generation.current++ }
  }, [reload])

  const write: Write = async (action, success) => {
    if (busy || inFlight.current) return
    inFlight.current = true
    setBusy(true); setError(''); setMessage('')
    try {
      await action()
      if (!active.current) return
      setMessage(success)
      onChanged()
      await reload()
    } catch (e) {
      if (active.current) setError(e instanceof Error ? e.message : 'Change failed. Reload and try again.')
    } finally { inFlight.current = false; if (active.current) setBusy(false) }
  }
  return <section className="min-w-0 space-y-5 text-sm" aria-label="Time off and scheduler attention">
    {busy && <p role="status">Loading schedule settings…</p>}
    {message && <p role="status">{message}</p>}
    {error && <p role="alert">{error}</p>}
    {canSupervise && queue && <TeamQueue queue={queue} busy={busy} onOpenShifts={onOpenShifts} write={write} />}
    <RequestForm selected={selected} busy={busy} write={write} />
    {mine && <RequestHistory mine={mine} busy={busy} write={write} />}
    <AtlasTextButton type="button" disabled={busy} onClick={() => void reload()}>Refresh requests and changes</AtlasTextButton>
  </section>
}

export default function CalendarAttention(props: CalendarAttentionProps) {
  const { session, isLoading } = useSupabaseAuth()
  if (isLoading) return <p role="status">Loading your account…</p>
  if (!session) return <p>Sign in to manage time off.</p>
  return <AttentionWorkspace key={`${session.user.id}/${props.canSupervise}`} {...props} />
}

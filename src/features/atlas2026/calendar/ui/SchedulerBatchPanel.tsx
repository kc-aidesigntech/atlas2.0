import React from 'react'
import { AtlasInsetCard, AtlasTextButton } from '@/features/atlas2026/components/AtlasPrimitives'
import { previewBatch, type BatchCommand, type BatchOperation } from '../../data-access/calendarBatchRepository'
import type { DraftShift, WeekDraft, WeekStaff } from '../../data-access/calendarWeekRepository'
import { dayKey, weekRow } from '../../domain/shiftPlannerRules'
import { eligibleForBatch, reviewTime, targetWeekOffset } from './SchedulerBoardModel'
import { PlannerField, plannerInputClass } from './plannerChrome'

interface Props {
  draft: WeekDraft
  sunday: string
  staff: WeekStaff
  names: Map<string, string>
  selected: DraftShift[]
  busy: boolean
  onStage: (command: BatchCommand) => void
}

type Review = { command: BatchCommand; key: string; rows: Awaited<ReturnType<typeof previewBatch>>['rows'] }

export default function SchedulerBatchPanel({ draft, sunday, staff, names, selected, busy, onStage }: Props) {
  const [operation, setOperation] = React.useState<BatchOperation>('move')
  const [targetDate, setTargetDate] = React.useState(() => {
    const next = new Date(draft.range_start)
    next.setDate(next.getDate() + 7)
    return dayKey(next)
  })
  const [days, setDays] = React.useState('0'), [minutes, setMinutes] = React.useState('0')
  const [person, setPerson] = React.useState('')
  const [review, setReview] = React.useState<Review | null>(null)
  const [error, setError] = React.useState('')
  const [checking, setChecking] = React.useState(false)
  const sequence = React.useRef(0)
  const reviewTitle = React.useRef<HTMLHeadingElement>(null)
  const sourceWeeks = new Set(selected.map(s => weekRow(new Date(s.starts_at))[0].key))
  const copyDays = sourceWeeks.size === 1 ? targetWeekOffset([...sourceWeeks][0] ?? sunday, targetDate) : null
  const dayOffset = operation === 'copy' ? copyDays : operation === 'move' && days.trim() ? Number(days) : 0
  const minuteOffset = operation === 'move' && minutes.trim() ? Number(minutes) : 0
  const eligible = eligibleForBatch(selected, staff)
  const slotIds = selected.map(s => s.id).sort()
  const assigneePersonId = operation === 'assign' ? person : null
  const fingerprint = JSON.stringify([draft.id, draft.version, operation, slotIds, dayOffset, minuteOffset, assigneePersonId])
  const ready = review?.key === fingerprint ? review : null
  const valid = selected.length > 0 && dayOffset != null && Number.isSafeInteger(dayOffset) && Number.isSafeInteger(minuteOffset) &&
    (operation !== 'copy' || dayOffset !== 0) && (operation !== 'move' || dayOffset !== 0 || minuteOffset !== 0) &&
    (operation !== 'assign' || eligible.some(p => p.personId === person))
  const changesAnything = operation === 'copy' || ready?.rows.some(s => s.beforePerson !== s.afterPerson ||
    Date.parse(s.beforeStart) !== Date.parse(s.afterStart) || Date.parse(s.beforeEnd) !== Date.parse(s.afterEnd))

  React.useEffect(() => {
    setReview(null); setError(''); setChecking(false)
    return () => { sequence.current++ }
  }, [fingerprint])
  React.useEffect(() => { if (ready) reviewTitle.current?.focus() }, [ready])

  async function preview() {
    if (busy || checking || !valid || dayOffset == null) return
    const token = ++sequence.current
    const command: BatchCommand = { operation, slotIds, dayOffset, minuteOffset, assigneePersonId, requestId: crypto.randomUUID() }
    setChecking(true); setError(''); setReview(null)
    try {
      const { rows } = await previewBatch(draft, command)
      if (token !== sequence.current) return
      if (rows.length !== slotIds.length || new Set(rows.map(s => s.id)).size !== rows.length) {
        throw new Error('Review did not include every selected shift. Reload the draft before trying again.')
      }
      setReview({ command, rows, key: fingerprint })
    } catch (e) {
      if (token === sequence.current) setError(e instanceof Error ? e.message : 'Batch preview failed.')
    } finally { if (token === sequence.current) setChecking(false) }
  }
  const personLabel = (id: string | null) => id ? names.get(id) ?? id : 'Open coverage'
  return <AtlasInsetCard><section aria-label="Batch change" className="space-y-3">
    <h4 className="font-semibold">Change selected shifts</h4>
    <fieldset disabled={busy} className="grid min-w-0 gap-3 sm:grid-cols-2">
      <PlannerField label="Batch action"><select aria-label="Batch action" className={plannerInputClass} value={operation}
        onChange={e => setOperation(e.target.value as BatchOperation)}>
        <option value="move">Move dates or times</option><option value="copy">Copy to another week</option>
        <option value="assign">Reassign staff</option><option value="open">Return to open coverage</option>
      </select></PlannerField>
      {operation === 'copy' && <PlannerField label="Copy to week containing"><input type="date" className={plannerInputClass}
        value={targetDate} onChange={e => setTargetDate(e.target.value)} /></PlannerField>}
      {operation === 'move' && <>
        <PlannerField label="Move by days"><input type="number" step="1" className={plannerInputClass}
          value={days} onChange={e => setDays(e.target.value)} /></PlannerField>
        <PlannerField label="Move by minutes"><input type="number" step="1" className={plannerInputClass}
          value={minutes} onChange={e => setMinutes(e.target.value)} /></PlannerField>
      </>}
      {operation === 'assign' && <PlannerField label="Eligible for every selected shift">
        <select aria-label="Eligible for every selected shift" className={plannerInputClass}
          value={eligible.some(p => p.personId === person) ? person : ''} onChange={e => setPerson(e.target.value)}>
          <option value="">{eligible.length ? 'Choose staff member' : 'No eligible staff for this selection'}</option>
          {eligible.map(p => <option key={p.personId} value={p.personId}>{p.displayName}</option>)}
        </select></PlannerField>}
    </fieldset>
    <p className="text-sm">{operation === 'copy' ? (sourceWeeks.size > 1 ? 'Select shifts from one source week to copy them into another week.'
      : 'Copies keep the weekday and assignment. Choose a different week.')
      : operation === 'move' ? 'Use negative numbers to move shifts earlier. Moving keeps each shift’s identity.'
      : operation === 'open' ? 'The selected shifts will have no assignee when published.'
      : 'Availability and overlapping assignments are checked in the preview.'}</p>
    <AtlasTextButton disabled={busy || checking || !valid} onClick={() => void preview()}>Preview batch</AtlasTextButton>
    {checking && <p role="status">Checking all selected shifts…</p>}
    {error && <p role="alert">{error}</p>}
    {ready && <section className="space-y-2" aria-label="Before and after">
      <h5 ref={reviewTitle} tabIndex={-1} className="font-semibold">Review {ready.rows.length} {ready.rows.length === 1 ? 'shift' : 'shifts'} before staging</h5>
      <ul className="space-y-2 text-sm">{ready.rows.map(s => <li key={s.id} className="break-words">
        <strong>{s.label}</strong>
        <p>Before: {reviewTime(s.beforeStart, s.beforeEnd)} · {personLabel(s.beforePerson)}</p>
        <p>After: {reviewTime(s.afterStart, s.afterEnd)} · {personLabel(s.afterPerson)}</p>
        <p>{s.conflicts.length ? `Conflict: ${s.conflicts.join(' · ')}` : 'No conflicts found'}</p>
      </li>)}</ul>
      <AtlasTextButton disabled={busy || !valid || !changesAnything}
        onClick={() => onStage(ready.command)}>Stage reviewed batch</AtlasTextButton>
      {!changesAnything ? <p>This action would not change the selected shifts.</p>
        : ready.rows.some(s => s.conflicts.length > 0) && <p>You can stage these changes privately, but must resolve conflicts before publishing.</p>}
    </section>}
  </section></AtlasInsetCard>
}

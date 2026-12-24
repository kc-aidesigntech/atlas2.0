import React from 'react'
import { AtlasTextButton } from '@/features/atlas2026/components/AtlasPrimitives'
import {
  deleteCalendarBlock,
  saveCalendarBlock,
  saveDayNote,
  type CalendarBlock,
  type CalendarBlockKind
} from '@/features/atlas2026/calendar/data/shiftPlannerRepository'
import { dayKey, fromLocalInput, toLocalInput } from '@/features/atlas2026/calendar/domain/shiftPlannerRules'
import { PlannerField, PlannerOverlay, plannerInputClass } from './plannerChrome'

export type CalendarEventKind = CalendarBlockKind | 'shift'

interface AddProps {
  day: Date
  busy: boolean
  canSupervise: boolean
  onClose: () => void
  onShift: () => void
  onSaved: () => Promise<unknown> | unknown
}

interface DetailProps {
  block: CalendarBlock
  busy: boolean
  onClose: () => void
  onOpenTask?: (taskId: string) => void
  onSaved: () => Promise<unknown> | unknown
}

function defaultWindow(day: Date) {
  const start = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 9)
  const end = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 10)
  return { start: toLocalInput(start), end: toLocalInput(end) }
}

export function CalendarAddEventForm({ day, busy, canSupervise, onClose, onShift, onSaved }: AddProps) {
  const window = defaultWindow(day)
  const [kind, setKind] = React.useState<CalendarEventKind>('task')
  const [title, setTitle] = React.useState('')
  const [starts, setStarts] = React.useState(window.start)
  const [ends, setEnds] = React.useState(window.end)
  const [meetUrl, setMeetUrl] = React.useState('')
  const [error, setError] = React.useState('')

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (kind === 'shift') {
      onShift()
      return
    }
    const startsAt = fromLocalInput(starts)
    const endsAt = fromLocalInput(ends)
    const name = title.trim()
    if (!name || !startsAt || !endsAt) {
      setError('A title and a start and end time are required.')
      return
    }
    setError('')
    try {
      let taskId: string | null = null
      if (kind === 'task') {
        // A timed task is also a priority line on that local day, so the pad can list it.
        const noteId = await saveDayNote(dayKey(new Date(startsAt)), name)
        taskId = typeof noteId === 'string' ? `priority:${noteId}` : null
      }
      await saveCalendarBlock({
        id: null, kind, title: name, startsAt, endsAt, taskId,
        meetUrl: kind === 'meeting' ? meetUrl.trim() || null : null
      })
      await onSaved()
      onClose()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'that event did not save')
    }
  }

  return (
    <PlannerOverlay title="add event" onClose={onClose}>
      <form className="flex flex-col gap-3" onSubmit={(event) => void submit(event)}>
        <PlannerField label="kind">
          <select className={plannerInputClass} value={kind} onChange={(event) => {
            const next = event.target.value
            setKind(next === 'meeting' || next === 'shift' ? next : 'task')
          }}>
            <option value="task">task</option>
            <option value="meeting">meeting</option>
            <option value="shift">shift</option>
          </select>
        </PlannerField>
        {kind === 'shift' ? (
          <p className="text-sm text-white/70">{canSupervise
            ? 'A shift is published onto the roster for the selected day.'
            : 'A sourced stay is published for you on the selected day.'}</p>
        ) : <>
          <PlannerField label="title">
            <input required className={plannerInputClass} value={title} onChange={(event) => setTitle(event.target.value)} />
          </PlannerField>
          <PlannerField label="starts">
            <input required type="datetime-local" className={plannerInputClass} value={starts} onChange={(event) => setStarts(event.target.value)} />
          </PlannerField>
          <PlannerField label="ends">
            <input required type="datetime-local" className={plannerInputClass} value={ends} onChange={(event) => setEnds(event.target.value)} />
          </PlannerField>
          {kind === 'meeting' && <PlannerField label="Meet link">
            <input className={plannerInputClass} value={meetUrl} onChange={(event) => setMeetUrl(event.target.value)} placeholder="https://" />
          </PlannerField>}
        </>}
        {error ? <p role="alert" className="text-sm">{error}</p> : null}
        <AtlasTextButton type="submit" disabled={busy}>{kind === 'shift' ? 'Continue' : 'Save event'}</AtlasTextButton>
      </form>
    </PlannerOverlay>
  )
}

export function CalendarBlockDetail({ block, busy, onClose, onOpenTask, onSaved }: DetailProps) {
  const [error, setError] = React.useState('')
  return (
    <PlannerOverlay title={block.title} onClose={onClose}>
      <p className="text-sm text-white/70">{block.kind} · {new Date(block.startsAt).toLocaleString()} – {new Date(block.endsAt).toLocaleString()}</p>
      {block.meetUrl ? <p className="mt-2 text-sm"><a className="underline" href={block.meetUrl} target="_blank" rel="noreferrer">Join Meet</a></p> : null}
      {block.taskId && onOpenTask ? <AtlasTextButton className="mt-3" onClick={() => onOpenTask(block.taskId!)}>Open task</AtlasTextButton> : null}
      {error ? <p role="alert" className="mt-2 text-sm">{error}</p> : null}
      <AtlasTextButton className="mt-3" disabled={busy} onClick={() => {
        void deleteCalendarBlock(block.id).then(() => onSaved()).then(onClose).catch((caught: unknown) => {
          setError(caught instanceof Error ? caught.message : 'that event did not delete')
        })
      }}>Delete event</AtlasTextButton>
    </PlannerOverlay>
  )
}

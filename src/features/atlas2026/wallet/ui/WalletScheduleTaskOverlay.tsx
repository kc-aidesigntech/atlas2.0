/**
 * Gives one task-pad row a date and time so it appears on My schedule.
 */
import React from 'react'
import { AtlasTextButton } from '@/features/atlas2026/components/AtlasPrimitives'
import { fromLocalInput, toLocalInput } from '@/features/atlas2026/calendar/domain/shiftPlannerRules'
import { saveCalendarBlock, type CalendarBlock } from '@/features/atlas2026/calendar/data/shiftPlannerRepository'

export interface WalletScheduleDraft {
  taskId: string
  title: string
  blockId: string | null
  starts: string
  ends: string
}

export function scheduleDraftForTask(taskId: string, title: string, block: CalendarBlock | undefined, day: Date): WalletScheduleDraft {
  if (block) {
    return {
      taskId, title, blockId: block.id,
      starts: toLocalInput(new Date(block.startsAt)),
      ends: toLocalInput(new Date(block.endsAt))
    }
  }
  const start = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 9)
  const end = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 10)
  return { taskId, title, blockId: null, starts: toLocalInput(start), ends: toLocalInput(end) }
}

interface Props {
  draft: WalletScheduleDraft
  busy: boolean
  error: string | null
  onChange: (draft: WalletScheduleDraft) => void
  onSave: () => void
  onClose: () => void
}

export default function WalletScheduleTaskOverlay({ draft, busy, error, onChange, onSave, onClose }: Props) {
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-label="Schedule task">
      <form className="atlas-surface-panel w-full max-w-[480px] space-y-4 p-5 text-white" onSubmit={(event) => {
        event.preventDefault()
        onSave()
      }}>
        <div className="flex items-center justify-between gap-3">
          <div className="text-[18px] font-medium">schedule · {draft.title}</div>
          <AtlasTextButton type="button" onClick={onClose} className="px-3 py-1 text-[12px]">close</AtlasTextButton>
        </div>
        <label className="block text-[13px] text-white/65">starts
          <input required type="datetime-local" className="atlas-select mt-1 h-10 w-full bg-transparent px-3 text-white"
            value={draft.starts} onChange={(event) => onChange({ ...draft, starts: event.target.value })} />
        </label>
        <label className="block text-[13px] text-white/65">ends
          <input required type="datetime-local" className="atlas-select mt-1 h-10 w-full bg-transparent px-3 text-white"
            value={draft.ends} onChange={(event) => onChange({ ...draft, ends: event.target.value })} />
        </label>
        {error ? <p role="alert" className="text-[13px] text-[#ffb4b4]">{error}</p> : null}
        <AtlasTextButton type="submit" disabled={busy || !fromLocalInput(draft.starts) || !fromLocalInput(draft.ends)} className="px-3 py-1 text-[12px]">
          save time
        </AtlasTextButton>
      </form>
    </div>
  )
}

export function saveScheduledTask(draft: WalletScheduleDraft) {
  const startsAt = fromLocalInput(draft.starts)
  const endsAt = fromLocalInput(draft.ends)
  if (!startsAt || !endsAt) return Promise.reject(new Error('Choose a start and end time.'))
  return saveCalendarBlock({
    id: draft.blockId, kind: 'task', title: draft.title, startsAt, endsAt, taskId: draft.taskId, meetUrl: null
  })
}

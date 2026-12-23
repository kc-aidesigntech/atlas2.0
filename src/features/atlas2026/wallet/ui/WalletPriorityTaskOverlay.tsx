/**
 * Create, edit or delete one priority task the signed-in person filed. The
 * overlay writes the same planner line the pad row names.
 */
import React from 'react'
import { AtlasTextButton } from '@/features/atlas2026/components/AtlasPrimitives'

export interface WalletPriorityDraft {
  /** Null when the overlay is filing a new line. */
  noteId: string | null
  onDate: string
  text: string
}

interface WalletPriorityTaskOverlayProps {
  draft: WalletPriorityDraft
  busy: boolean
  error: string | null
  onChange: (text: string) => void
  onSave: () => void
  onDelete?: () => void
  onClose: () => void
}

export default function WalletPriorityTaskOverlay({
  draft,
  busy,
  error,
  onChange,
  onSave,
  onDelete,
  onClose
}: WalletPriorityTaskOverlayProps) {
  const creating = draft.noteId === null
  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={creating ? 'Add a priority task' : 'Edit a priority task'}
    >
      <div className="atlas-surface-panel w-full max-w-[480px] space-y-4 p-5 text-white">
        <div className="flex items-center justify-between gap-3">
          <div className="text-[18px] font-medium">{creating ? 'add a priority' : 'edit this priority'}</div>
          <AtlasTextButton onClick={onClose} className="px-3 py-1 text-[12px]">
            close
          </AtlasTextButton>
        </div>
        <p className="text-[13px] text-white/65">this line is filed for {draft.onDate}.</p>
        <label className="block">
          <span className="sr-only">Priority text</span>
          <input
            className="atlas-select mt-1 h-10 w-full bg-transparent px-3 text-white"
            value={draft.text}
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return
              event.preventDefault()
              onSave()
            }}
            autoFocus
          />
        </label>
        {error ? <p role="alert" className="text-[13px] text-[#ffb4b4]">{error}</p> : null}
        <div className="flex flex-wrap gap-2">
          <AtlasTextButton onClick={onSave} disabled={busy || !draft.text.trim()} className="px-3 py-1 text-[12px]">
            {creating ? 'add' : 'save'}
          </AtlasTextButton>
          {onDelete ? (
            <AtlasTextButton onClick={onDelete} disabled={busy} className="px-3 py-1 text-[12px]">
              delete
            </AtlasTextButton>
          ) : null}
        </div>
      </div>
    </div>
  )
}

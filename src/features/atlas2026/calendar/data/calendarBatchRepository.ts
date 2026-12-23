import { hasSupabaseConfig, supabase } from '@/lib/supabaseClient'
import type { WeekDraft } from './calendarWeekRepository'

export type BatchOperation = 'copy' | 'move' | 'assign' | 'open'

export type BatchCommand = {
  operation: BatchOperation
  slotIds: string[]
  dayOffset: number
  minuteOffset: number
  assigneePersonId: string | null
  requestId: string
}

export type BatchPreview = {
  rows: Array<{
    id: string
    label: string
    beforeStart: string
    beforeEnd: string
    afterStart: string
    afterEnd: string
    beforePerson: string | null
    afterPerson: string | null
    conflicts: string[]
  }>
}

async function batchCall<T>(name: string, draft: WeekDraft, args: Record<string, unknown> = {}): Promise<T> {
  if (!hasSupabaseConfig || !supabase) throw new Error('Supabase is not configured.')
  const { data, error } = await supabase.schema('atlas').rpc(name, {
    draft_id: draft.id, expected_version: draft.version, ...args,
  })
  if (error) throw new Error(error.message)
  if (data == null) throw new Error('No scheduler result returned.')
  return data as T
}

export function previewBatch(draft: WeekDraft, command: BatchCommand): Promise<BatchPreview> {
  return batchCall('fn_calendar_batch', draft, { command, stage: false })
}

export function stageBatch(draft: WeekDraft, command: BatchCommand): Promise<WeekDraft> {
  return batchCall('fn_calendar_batch', draft, { command, stage: true })
}

export function undoBatch(draft: WeekDraft): Promise<WeekDraft> {
  return batchCall('fn_calendar_batch_undo', draft)
}

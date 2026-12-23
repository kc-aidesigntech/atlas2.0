/**
 * Respite shift reads and Remote Procedure Calls (RPCs).
 */
import { hasSupabaseConfig, supabase } from '@/lib/supabaseClient'
import {
  TIER_FEATURE_UNAVAILABLE,
  loadPeopleNames,
  nullableText,
  oneOf,
  personName,
  requireSupabase,
  text,
  throwOnError,
  unavailable,
  type TierFeatureList,
  type TierFeatureRow
} from '@/features/atlas2026/shared/tierFeatureSupport'

export { resolveViewerPersonId } from '@/features/atlas2026/shared/tierFeatureSupport'

export type RespiteShiftStatus = 'open' | 'covered' | 'offered' | 'completed'

export interface RespiteShiftRecord {
  id: string
  personId: string | null
  personName: string
  site: string
  startsAtIso: string
  endsAtIso: string
  status: RespiteShiftStatus
  note: string | null
}

/** Reads published respite slots, including completed shifts, most recent start first. */
export async function listRespiteShifts(): Promise<TierFeatureList<RespiteShiftRecord>> {
  if (!hasSupabaseConfig || !supabase) return TIER_FEATURE_UNAVAILABLE
  const { data, error } = await (supabase as any)
    .schema('atlas')
    .from('shift_slots')
    .select('id, assignee_person_id, label, starts_at, ends_at, status, completed_at, note')
    .eq('kind', 'respite')
    .is('cancelled_at', null)
    .order('starts_at', { ascending: false })
  if (error) return unavailable('shift_slots', error)
  const rows = (data || []) as TierFeatureRow[]
  const names = await loadPeopleNames(rows.map((row) => nullableText(row.assignee_person_id)))
  return {
    source: 'table',
    rows: rows.map((row) => ({
      id: text(row.id),
      personId: nullableText(row.assignee_person_id),
      personName: row.assignee_person_id ? personName(names, text(row.assignee_person_id)) : 'unassigned',
      site: text(row.label),
      startsAtIso: text(row.starts_at),
      endsAtIso: text(row.ends_at),
      status: row.completed_at ? 'completed' : oneOf<RespiteShiftStatus>(row.status, ['open', 'covered', 'offered'], 'covered'),
      note: nullableText(row.note)
    }))
  }
}

/** The database assigns the new covered slot to the signed-in person. */
export async function createRespiteShift(input: {
  site: string
  startsAtIso: string
  endsAtIso: string
  note?: string | null
}): Promise<string> {
  const client = requireSupabase()
  const { data, error } = await client.schema('atlas').rpc('fn_respite_self_schedule', {
    slot_label: input.site,
    slot_starts: input.startsAtIso,
    slot_ends: input.endsAtIso,
    slot_note: input.note || null
  })
  throwOnError(error, 'Unable to create the respite shift.')
  return text(data)
}

export async function finishOrReleaseRespiteShift(shiftId: string, action: 'complete' | 'release'): Promise<void> {
  const client = requireSupabase()
  const { error } = await client.schema('atlas').rpc('fn_respite_finish_or_release', {
    target_slot_id: shiftId,
    complete_shift: action === 'complete'
  })
  throwOnError(error, 'Unable to update the respite shift.')
}

/** Calls `fn_shift_take`; the signed-in person becomes the holder of an open slot. */
export async function claimRespiteShift(shiftId: string): Promise<void> {
  const client = requireSupabase()
  const { error } = await client.schema('atlas').rpc('fn_shift_take', { target_slot_id: shiftId })
  throwOnError(error, 'Unable to take the respite shift.')
}

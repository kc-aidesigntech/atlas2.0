/**
 * Shared helpers for the tier feature Remote Procedure Calls (RPCs).
 * Every read returns a `TierFeatureList` whose `source` is `unavailable` when
 * the table is missing, denied by Row-Level Security (RLS), or Supabase is not
 * configured. Writes throw with the database message.
 */
import { resolveSessionPersonIdFromMetadata } from '@/features/atlas2026/singlepane/data-access/enrollmentAssignmentRepository'
import { toSupabaseErrorMessage } from '@/features/atlas2026/singlepane/data-access/supabaseOptionalData'
import { hasSupabaseConfig, supabase } from '@/lib/supabaseClient'

export type TierFeatureSource = 'table' | 'unavailable'

export interface TierFeatureList<T> {
  source: TierFeatureSource
  rows: T[]
}

export interface PersonDirectoryEntry {
  id: string
  displayName: string
}

export type TierFeatureRow = Record<string, unknown>

export const TIER_FEATURE_UNAVAILABLE: TierFeatureList<never> = { source: 'unavailable', rows: [] }

export function text(value: unknown): string {
  return value == null ? '' : String(value)
}

export function nullableText(value: unknown): string | null {
  const normalized = text(value).trim()
  return normalized ? normalized : null
}

export function integer(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

export function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : fallback
}

/** Logs the failed read and returns the unavailable list. */
export function unavailable<T>(label: string, error: unknown): TierFeatureList<T> {
  console.warn(`${label} read failed`, toSupabaseErrorMessage(error, 'unknown error'))
  return TIER_FEATURE_UNAVAILABLE
}

export function requireSupabase() {
  if (!hasSupabaseConfig || !supabase) throw new Error('Supabase is not configured.')
  return supabase as any
}

export function throwOnError(error: unknown, fallbackMessage: string): void {
  if (error) throw new Error(toSupabaseErrorMessage(error, fallbackMessage))
}

/** The caller's `atlas.people.id`; null when no session or no person row. */
export async function resolveViewerPersonId(): Promise<string | null> {
  if (!hasSupabaseConfig || !supabase) return null
  try {
    return await resolveSessionPersonIdFromMetadata()
  } catch (error) {
    console.warn('viewer person id lookup failed', toSupabaseErrorMessage(error, 'unknown error'))
    return null
  }
}

/** Reads `v_people_directory`, every person ordered by display name. */
export async function listPeopleDirectory(): Promise<TierFeatureList<PersonDirectoryEntry>> {
  if (!hasSupabaseConfig || !supabase) return TIER_FEATURE_UNAVAILABLE
  const { data, error } = await (supabase as any)
    .schema('atlas')
    .from('v_people_directory')
    .select('id, display_name')
    .order('display_name', { ascending: true })
  if (error) return unavailable('v_people_directory', error)
  return {
    source: 'table',
    rows: ((data || []) as TierFeatureRow[])
      .filter((row) => text(row.id))
      .map((row) => ({ id: text(row.id), displayName: text(row.display_name) || 'unnamed person' }))
  }
}

/** Display names for the given person ids from `v_people_directory`; a failed read yields an empty map. */
export async function loadPeopleNames(personIds: Array<string | null | undefined>): Promise<Map<string, string>> {
  const ids = Array.from(new Set(personIds.filter((id): id is string => Boolean(id && id.trim()))))
  const names = new Map<string, string>()
  if (!ids.length || !hasSupabaseConfig || !supabase) return names
  const { data, error } = await (supabase as any).schema('atlas').from('v_people_directory').select('id, display_name').in('id', ids)
  if (error) {
    console.warn('v_people_directory read failed', error.message)
    return names
  }
  for (const row of (data || []) as TierFeatureRow[]) names.set(text(row.id), text(row.display_name))
  return names
}

export function personName(names: Map<string, string>, personId: string | null): string {
  if (!personId) return ''
  return names.get(personId) || 'unknown person'
}

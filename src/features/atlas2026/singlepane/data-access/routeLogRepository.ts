import type { RouteLogEvent } from '@/features/atlas2026/shared/contracts'
import { hasSupabaseConfig, supabase } from '@/lib/supabaseClient'

let loadedLogIds = new Set<string>()

function records() {
  if (!hasSupabaseConfig || !supabase) throw new Error('Sign in to save route logs.')
  return (supabase as any).schema('atlas')
}

function normalizeLog(log: RouteLogEvent): RouteLogEvent {
  return {
    ...log,
    phase: log.phase || 'regulation',
    milestoneType: log.milestoneType || 'intervention',
    domainsRelieved: Array.isArray(log.domainsRelieved) ? log.domainsRelieved : ['social'],
    stationIcon: log.stationIcon || 'check',
    timelinePositionRatio:
      typeof log.timelinePositionRatio === 'number' && Number.isFinite(log.timelinePositionRatio)
        ? Math.max(0, Math.min(1, log.timelinePositionRatio))
        : null
  }
}

export function clearRouteLogMemory() {
  loadedLogIds = new Set()
}

async function persistRouteLogsToSupabase(logs: RouteLogEvent[]) {
  const payload = logs.map(normalizeLog)
  const atlas = records()
  if (payload.length) {
    const { error } = await atlas.from('enrollee_route_log_events').upsert(
      payload.map((log) => ({ id: log.id, enrollee_id: log.enrolleeId, payload: log })),
      { onConflict: 'id' }
    )
    if (error) throw error
  }
  const nextIds = new Set(payload.map((log) => log.id))
  const removed = [...loadedLogIds].filter((id) => !nextIds.has(id))
  if (removed.length) {
    const { error } = await atlas.from('enrollee_route_log_events').delete().in('id', removed)
    if (error) throw error
  }
  // Read-after-write continuity check: each saved identifier must be visible to this caller.
  if (payload.length) {
    const { data, error } = await atlas.from('enrollee_route_log_events').select('id').in('id', payload.map((log) => log.id))
    if (error) throw error
    if ((data || []).length !== payload.length) {
      throw new Error(`Route-log write verification failed: expected ${payload.length} rows, observed ${(data || []).length}.`)
    }
  }
  loadedLogIds = nextIds
}

export async function loadLocalLogs(): Promise<RouteLogEvent[]> {
  if (!hasSupabaseConfig || !supabase) return []
  const { data, error } = await records().from('enrollee_route_log_events').select('id,payload').order('updated_at', { ascending: false })
  if (error) throw error
  const normalized = (data || []).map((row: { payload: RouteLogEvent }) => normalizeLog(row.payload))
  loadedLogIds = new Set(normalized.map((log: RouteLogEvent) => log.id))
  return normalized
}

export async function appendRouteLog(logs: RouteLogEvent[], nextLog: RouteLogEvent) {
  const finalLogs = [...logs, nextLog].map(normalizeLog)
  await persistRouteLogsToSupabase(finalLogs)
  return finalLogs
}

export async function saveRouteLogs(logs: RouteLogEvent[]) {
  const finalLogs = logs.map(normalizeLog)
  await persistRouteLogsToSupabase(finalLogs)
  return finalLogs
}

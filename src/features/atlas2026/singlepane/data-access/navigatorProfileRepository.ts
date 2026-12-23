import type { SupabaseClient } from '@supabase/supabase-js'
import type {
  CreateSessionRecord,
  CreateSessionStatus,
  IpsCompetencySelfAssessmentRecord,
  IpsccCompetencyKey,
  IpsccEncounterSubmissionRecord,
  NavigatorCreateReflectionRecord,
  SupervisorIpsAssessmentRecord
} from '@/features/atlas2026/shared/contracts'
import { LEGACY_COMPETENCY_ALIGNED_INSTRUMENT } from '@/features/atlas2026/singlepane/data/intentionalPeerSupportCatalog'
import { hasSupabaseConfig, supabase } from '@/lib/supabaseClient'
import { toSupabaseErrorMessage } from '@/features/atlas2026/singlepane/data-access/supabaseOptionalData'

function records() {
  if (!hasSupabaseConfig || !supabase) throw new Error('Sign in to save navigator records.')
  return (supabase as SupabaseClient<any, 'atlas'>).schema('atlas')
}

// PostgreSQL assigns a Universally Unique Identifier (UUID) to new records with temporary client ids.
function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value.trim())
}

function normalizeItemScores(value: unknown): number[] {
  if (!Array.isArray(value)) return []
  return value
    .map((item) => Number(item))
    .filter((item) => Number.isFinite(item))
    .map((item) => Math.max(1, Math.min(5, Math.round(item))))
}

function normalizeCompetencyScores(
  value: unknown
): Partial<Record<IpsccCompetencyKey, number>> {
  if (!value || typeof value !== 'object') return {}
  const typed = value as Record<string, unknown>
  return Object.fromEntries(
    Object.entries(typed)
      .filter(([, score]) => Number.isFinite(Number(score)))
      .map(([key, score]) => [key, Math.max(1, Math.min(5, Math.round(Number(score))))])
  ) as Partial<Record<IpsccCompetencyKey, number>>
}

function mapEncounter(row: Record<string, unknown>): IpsccEncounterSubmissionRecord {
  return {
    id: String(row.id),
    navigatorPersonId: String(row.navigator_person_id),
    navigatorName: String(row.navigator_name),
    enrolleeId: String(row.enrollee_id),
    enrolleeName: String(row.enrollee_name),
    enrollmentId: String(row.enrollment_id),
    submittedAtIso: String(row.submitted_at),
    submittedBy: String(row.submitted_by),
    itemScores: normalizeItemScores(row.item_scores),
    instrumentItemMeans: Array.isArray(row.instrument_item_means) ? row.instrument_item_means.map(Number) : null,
    instrument: String(row.instrument),
    note: String(row.note || '')
  }
}

export async function loadNavigatorIpsccEncounterSubmissions(): Promise<IpsccEncounterSubmissionRecord[]> {
  if (!hasSupabaseConfig || !supabase) return []
  const { data, error } = await records().rpc('fn_my_navigator_encounters')
  if (error) throw error
  return (data || []).map(mapEncounter)
}

export async function saveNavigatorIpsccEncounterSubmission(
  record: IpsccEncounterSubmissionRecord
): Promise<IpsccEncounterSubmissionRecord> {
  const { data: id, error } = await records().rpc('fn_submit_navigator_encounter', {
    record_id: isUuid(record.id) ? record.id : crypto.randomUUID(),
    target_enrollee: record.enrolleeId,
    target_enrollment: record.enrollmentId || null,
    scores: record.itemScores,
    instrument_key: record.instrument || LEGACY_COMPETENCY_ALIGNED_INSTRUMENT,
    encounter_note: record.note
  })
  if (error) throw new Error(toSupabaseErrorMessage(error, 'Unable to save this encounter.'))
  const receipt = await records().rpc('fn_my_navigator_encounters').eq('id', id).single()
  if (receipt.error) throw new Error(toSupabaseErrorMessage(receipt.error, 'Unable to load the saved encounter.'))
  return mapEncounter(receipt.data as Record<string, unknown>)
}

const selfFields = 'id,navigator_person_id,navigator_name,week_start_iso,submitted_at,competency_scores,note'
const supervisorFields = `${selfFields},supervisor_person_id,supervisor_name`

function mapSelf(row: Record<string, unknown>): IpsCompetencySelfAssessmentRecord {
  return {
    id: String(row.id), navigatorPersonId: String(row.navigator_person_id), navigatorName: String(row.navigator_name),
    weekStartIso: String(row.week_start_iso), submittedAtIso: String(row.submitted_at),
    competencyScores: normalizeCompetencyScores(row.competency_scores), note: String(row.note || '')
  }
}

function mapSupervisor(row: Record<string, unknown>): SupervisorIpsAssessmentRecord {
  return { ...mapSelf(row), supervisorPersonId: String(row.supervisor_person_id), supervisorName: String(row.supervisor_name) }
}

export async function loadNavigatorIpsSelfAssessments(): Promise<IpsCompetencySelfAssessmentRecord[]> {
  if (!hasSupabaseConfig || !supabase) return []
  const { data, error } = await records().from('navigator_ips_self_assessments').select(selfFields).order('submitted_at', { ascending: false })
  if (error) throw error
  return (data || []).map(mapSelf)
}

export async function loadSupervisorIpsAssessments(): Promise<SupervisorIpsAssessmentRecord[]> {
  if (!hasSupabaseConfig || !supabase) return []
  const { data, error } = await records().from('supervisor_ips_assessments').select(supervisorFields).order('submitted_at', { ascending: false })
  if (error) throw error
  return (data || []).map(mapSupervisor)
}

export async function saveNavigatorIpsSelfAssessment(
  record: IpsCompetencySelfAssessmentRecord
): Promise<IpsCompetencySelfAssessmentRecord> {
  const payload = {
    ...(isUuid(record.id) ? { id: record.id } : {}),
    week_start_iso: record.weekStartIso,
    submitted_at: record.submittedAtIso,
    competency_scores: normalizeCompetencyScores(record.competencyScores),
    note: record.note
  }
  const { data, error } = await records().from('navigator_ips_self_assessments').upsert(payload).select(selfFields).single()
  if (error) throw error
  return mapSelf(data)
}

export async function saveSupervisorIpsAssessment(
  record: SupervisorIpsAssessmentRecord
): Promise<SupervisorIpsAssessmentRecord> {
  if (!record.navigatorPersonId) throw new Error('Select an assigned navigator.')
  const payload = {
    ...(isUuid(record.id) ? { id: record.id } : {}),
    navigator_person_id: record.navigatorPersonId,
    week_start_iso: record.weekStartIso,
    submitted_at: record.submittedAtIso,
    competency_scores: normalizeCompetencyScores(record.competencyScores),
    note: record.note
  }
  const { data, error } = await records().from('supervisor_ips_assessments').upsert(payload).select(supervisorFields).single()
  if (error) throw error
  return mapSupervisor(data)
}

export interface SupervisionEdge {
  callerPersonId: string
  assignedEnrolleeCount: number
  navigatorPersonId: string
  navigatorName: string
  supervisorPersonId: string
  supervisorName: string
}

/** Only active pairs the signed-in person participates in. */
export async function loadSupervisionEdges(): Promise<SupervisionEdge[]> {
  if (!hasSupabaseConfig || !supabase) return []
  const { data, error } = await records().rpc('fn_my_navigator_record_edges')
  if (error) throw error
  return (data || []).map((row: Record<string, unknown>) => ({
    callerPersonId: String(row.caller_person_id),
    assignedEnrolleeCount: Number(row.assigned_enrollee_count || 0),
    navigatorPersonId: String(row.navigator_person_id), navigatorName: String(row.navigator_name),
    supervisorPersonId: String(row.supervisor_person_id), supervisorName: String(row.supervisor_name)
  }))
}

function mapCreateSessionRow(row: Record<string, unknown>): CreateSessionRecord {
  const status: CreateSessionStatus = row.status === 'open' ? 'open' : 'closed'
  const openedByRole = row.opened_by_role === 'supervisor' ? 'supervisor' : 'navigator'
  return {
    id: String(row.id || ''),
    navigatorPersonId: String(row.navigator_person_id),
    supervisorPersonId: String(row.supervisor_person_id),
    createdAtIso: String(row.created_at),
    navigatorName: String(row.navigator_name || '').trim(),
    supervisorName: String(row.supervisor_name || '').trim(),
    sessionAtIso: String(row.session_at || row.submitted_at || new Date().toISOString()),
    submittedAtIso: String(row.submitted_at || row.created_at || new Date().toISOString()),
    // Rows saved before open/close existed were finished forms, so they stay closed.
    status,
    openedByRole,
    openedByName: String(row.opened_by_name || ''),
    closedAtIso: row.closed_at ? String(row.closed_at) : null,
    closedByName: String(row.closed_by_name || ''),
    supervisionMode:
      row.supervision_mode === 'online' || row.supervision_mode === 'phone_call' ? row.supervision_mode : 'in_person',
    sessionDurationMinutes: typeof row.session_duration_minutes === 'number' ? row.session_duration_minutes : null,
    connectFocusedListening: Boolean(row.connect_focused_listening),
    recognizeNotes: String(row.recognize_notes || ''),
    encourageNotes: String(row.encourage_notes || ''),
    acknowledgeNotes: String(row.acknowledge_notes || ''),
    trainNotes: String(row.train_notes || ''),
    empowerNotes: String(row.empower_notes || ''),
    createActionPlan: String(row.create_action_plan || ''),
    supervisorSubmission: String(row.supervisor_submission || ''),
    superviseeSubmission: String(row.supervisee_submission || ''),
    peerSpecialistSignature: String(row.peer_specialist_signature || ''),
    peerSpecialistSignedAtIso: row.peer_specialist_signed_at ? String(row.peer_specialist_signed_at) : null,
    supervisorSignature: String(row.supervisor_signature || ''),
    supervisorSignedAtIso: row.supervisor_signed_at ? String(row.supervisor_signed_at) : null
  }
}

export async function loadNavigatorCreateSessions(): Promise<CreateSessionRecord[]> {
  if (!hasSupabaseConfig || !supabase) return []
  const { data, error } = await records().from('navigator_create_sessions').select('*')
    .not('navigator_person_id', 'is', null).order('session_at', { ascending: false })
  if (error) throw error
  return (data || []).map(mapCreateSessionRow)
}

export async function saveNavigatorCreateSession(record: CreateSessionRecord): Promise<CreateSessionRecord> {
  if (!record.navigatorPersonId || !record.supervisorPersonId) throw new Error('Select an active supervision assignment.')
  const payload = {
    ...(isUuid(record.id) ? { id: record.id } : {}),
    navigator_person_id: record.navigatorPersonId,
    supervisor_person_id: record.supervisorPersonId,
    session_at: record.sessionAtIso,
    submitted_at: record.submittedAtIso,
    supervision_mode: record.supervisionMode,
    session_duration_minutes: record.sessionDurationMinutes,
    connect_focused_listening: record.connectFocusedListening,
    recognize_notes: record.recognizeNotes,
    encourage_notes: record.encourageNotes,
    acknowledge_notes: record.acknowledgeNotes,
    train_notes: record.trainNotes,
    empower_notes: record.empowerNotes,
    create_action_plan: record.createActionPlan,
    supervisor_submission: record.supervisorSubmission,
    supervisee_submission: record.superviseeSubmission,
    peer_specialist_signature: record.peerSpecialistSignature,
    peer_specialist_signed_at: record.peerSpecialistSignedAtIso,
    supervisor_signature: record.supervisorSignature,
    supervisor_signed_at: record.supervisorSignedAtIso,
    status: record.status === 'open' ? 'open' : 'closed',
    opened_by_role: record.openedByRole === 'supervisor' ? 'supervisor' : 'navigator',
    opened_by_name: record.openedByName || '',
    closed_at: record.closedAtIso,
    closed_by_name: record.closedByName || ''
  }
  const table = records().from('navigator_create_sessions')
  const writer = record.createdAtIso ? table.update(payload).eq('id', record.id) : table.insert(payload)
  const { data, error } = await writer.select('*').single()
  if (error) throw error
  return mapCreateSessionRow(data as Record<string, unknown>)
}

function mapCreateReflectionRow(row: Record<string, unknown>): NavigatorCreateReflectionRecord {
  const sourceIds = Array.isArray(row.source_session_ids)
    ? row.source_session_ids.map((value) => String(value || '').trim()).filter(Boolean)
    : []
  const reflectionText = String(row.reflection_text || '').trim()
  const generatedReflectionText =
    String(row.generated_reflection_text || '').trim() || reflectionText
  const model = String(row.model || '').trim()
  const supervisorOverriddenAtIso = row.supervisor_overridden_at
    ? String(row.supervisor_overridden_at)
    : null
  return {
    id: String(row.id || ''),
    navigatorPersonId: String(row.navigator_person_id),
    supervisorPersonId: String(row.supervisor_person_id),
    navigatorName: String(row.navigator_name || '').trim(),
    reflectionText,
    generatedReflectionText,
    sourceSessionIds: sourceIds,
    sourceLatestSessionId: String(row.source_latest_session_id || '').trim(),
    model,
    generatedAtIso: String(row.generated_at || row.updated_at || row.created_at || new Date().toISOString()),
    usedFallback: model.toLowerCase().includes('fallback'),
    supervisorOverriddenAtIso,
    supervisorOverriddenBy: String(row.supervisor_overridden_by || '').trim()
  }
}

export async function loadNavigatorCreateReflection(
  navigatorPersonId: string,
  supervisorPersonId?: string
): Promise<NavigatorCreateReflectionRecord | null> {
  if (!hasSupabaseConfig || !supabase || !isUuid(navigatorPersonId)) return null
  let query = records().from('navigator_create_reflections').select('*').eq('navigator_person_id', navigatorPersonId)
  if (supervisorPersonId) query = query.eq('supervisor_person_id', supervisorPersonId)
  const { data, error } = await query.order('generated_at', { ascending: false }).limit(1).maybeSingle()
  if (error) throw error
  return data ? mapCreateReflectionRow(data) : null
}

/** Load current reflections for a set of navigators (supervisor review surface). */
export async function loadNavigatorCreateReflections(
  supervisorPersonId: string, navigatorPersonIds: string[]
): Promise<NavigatorCreateReflectionRecord[]> {
  if (!hasSupabaseConfig || !supabase || !isUuid(supervisorPersonId) || !navigatorPersonIds.length) return []
  const { data, error } = await records().from('navigator_create_reflections').select('*')
    .eq('supervisor_person_id', supervisorPersonId).in('navigator_person_id', navigatorPersonIds)
    .order('generated_at', { ascending: false })
  if (error) throw error
  return (data || []).map(mapCreateReflectionRow)
}

export async function saveNavigatorCreateReflection(
  record: Omit<NavigatorCreateReflectionRecord, 'id'> & { id?: string }
): Promise<NavigatorCreateReflectionRecord> {
  if (!record.navigatorPersonId || !record.supervisorPersonId) throw new Error('Select an active supervision assignment.')
  const payload = {
    navigator_person_id: record.navigatorPersonId,
    supervisor_person_id: record.supervisorPersonId,
    reflection_text: record.reflectionText,
    generated_reflection_text: record.generatedReflectionText,
    source_session_ids: record.sourceSessionIds,
    source_latest_session_id: record.sourceLatestSessionId,
    model: record.model,
    generated_at: record.generatedAtIso,
    supervisor_overridden_at: record.supervisorOverriddenAtIso,
    supervisor_overridden_by: record.supervisorOverriddenBy,
    updated_at: new Date().toISOString()
  }
  const { data, error } = await records().from('navigator_create_reflections')
    .upsert(payload, { onConflict: 'navigator_person_id,supervisor_person_id' })
    .select('*')
    .single()
  if (error) throw error
  return mapCreateReflectionRow(data as Record<string, unknown>)
}

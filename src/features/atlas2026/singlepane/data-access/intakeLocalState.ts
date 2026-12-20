import type { EnrolleeIntakeRecord, EnrolleeProfile, RouteAssignmentRecord } from '@/features/atlas2026/shared/contracts'
import { hasSupabaseConfig, supabase } from '@/lib/supabaseClient'

function records() {
  if (!hasSupabaseConfig || !supabase) throw new Error('Sign in to load enrollee case records.')
  return (supabase as any).schema('atlas')
}

export function applyIntakeOverrides(enrollees: EnrolleeProfile[], intakeOverrides: Record<string, EnrolleeIntakeRecord>) {
  return enrollees.map((enrollee) => {
    const intake = intakeOverrides[enrollee.id]
    if (!intake) return enrollee
    return {
      ...enrollee,
      fullName: intake.fullName,
      dob: intake.dob,
      caseId: intake.caseId,
      email: intake.email,
      assignedNavigator: intake.assignedNavigator,
      zCodeTags: intake.zCodeTags
    }
  })
}

export async function loadEnrolleeIntakes(): Promise<Record<string, EnrolleeIntakeRecord>> {
  if (!hasSupabaseConfig || !supabase) return {}
  const { data, error } = await records().from('enrollee_case_intakes').select('enrollee_id,payload')
  if (error) throw error
  return Object.fromEntries((data || []).flatMap((row: { enrollee_id?: string; payload?: EnrolleeIntakeRecord }) => {
    const payload = row.payload
    return row.enrollee_id && payload ? [[row.enrollee_id, { ...payload, enrolleeId: row.enrollee_id }]] : []
  }))
}

export async function saveEnrolleeIntake(intake: EnrolleeIntakeRecord): Promise<EnrolleeIntakeRecord> {
  const payload = { ...intake, enrolleeId: intake.enrolleeId }
  const { error } = await records().from('enrollee_case_intakes').upsert(
    { enrollee_id: intake.enrolleeId, payload },
    { onConflict: 'enrollee_id' }
  )
  if (error) throw error
  const verify = await records().from('enrollee_case_intakes').select('payload').eq('enrollee_id', intake.enrolleeId).maybeSingle()
  if (verify.error) throw verify.error
  if (!verify.data?.payload || verify.data.payload.caseId !== intake.caseId) {
    throw new Error(`Intake verification failed for enrollee ${intake.enrolleeId}.`)
  }
  return payload
}

export async function loadRouteAssignments(): Promise<Record<string, RouteAssignmentRecord>> {
  if (!hasSupabaseConfig || !supabase) return {}
  const { data, error } = await records().from('enrollee_route_assignments').select('enrollee_id,payload')
  if (error) throw error
  return Object.fromEntries((data || []).flatMap((row: { enrollee_id?: string; payload?: RouteAssignmentRecord }) => {
    const payload = row.payload
    return row.enrollee_id && payload ? [[row.enrollee_id, { ...payload, enrolleeId: row.enrollee_id }]] : []
  }))
}

export async function saveRouteAssignment(assignment: RouteAssignmentRecord): Promise<RouteAssignmentRecord> {
  const payload = { ...assignment, enrolleeId: assignment.enrolleeId }
  const { error } = await records().from('enrollee_route_assignments').upsert(
    { enrollee_id: assignment.enrolleeId, payload },
    { onConflict: 'enrollee_id' }
  )
  if (error) throw error
  // Read-after-write verification keeps route assignment deterministic across tabs.
  const verify = await records().from('enrollee_route_assignments').select('payload').eq('enrollee_id', assignment.enrolleeId).maybeSingle()
  if (verify.error) throw verify.error
  if (!verify.data?.payload || verify.data.payload.stationId !== assignment.stationId) {
    throw new Error(`Route assignment verification failed for enrollee ${assignment.enrolleeId}.`)
  }
  return payload
}

import type { SupabaseClient } from '@supabase/supabase-js'
import type { NavigatorProgramState } from '@/features/atlas2026/shared/contracts'
import { createNavigatorProgramState } from '@/features/atlas2026/singlepane/domain/ipsccSeeds'
import { hasSupabaseConfig, supabase } from '@/lib/supabaseClient'

export async function loadNavigatorProgramState(): Promise<NavigatorProgramState> {
  // An old browser may still hold the cross-account snapshot. Never deserialize it.
  if (typeof window !== 'undefined') window.localStorage.removeItem('atlas2026.singlepane.navigator-program-state.v1')
  const state = createNavigatorProgramState()
  if (!hasSupabaseConfig || !supabase) return state
  const atlas = (supabase as SupabaseClient<any, 'atlas'>).schema('atlas')
  const [actor, personal, schedule] = await Promise.all([
    atlas.rpc('fn_current_person_id'),
    atlas.from('navigator_personal_program_state').select('self_assessments,supervision_sessions').maybeSingle(),
    atlas.from('navigator_interval_schedule').select('rules').maybeSingle()
  ])
  for (const result of [actor, personal, schedule]) if (result.error) throw result.error
  return {
    ...state,
    recordPersonId: typeof actor.data === 'string' ? actor.data : undefined,
    selfAssessments: personal.data?.self_assessments || [],
    supervisionSessions: personal.data?.supervision_sessions || [],
    intervalAssessmentRules: schedule.data?.rules || []
  }
}

export async function saveNavigatorProgramState(state: NavigatorProgramState, saveSchedule = false): Promise<NavigatorProgramState> {
  if (!hasSupabaseConfig || !supabase) throw new Error('Sign in to save navigator records.')
  const atlas = (supabase as SupabaseClient<any, 'atlas'>).schema('atlas')
  const { error } = saveSchedule
    ? await atlas.from('navigator_interval_schedule').upsert({ singleton: true, rules: state.intervalAssessmentRules })
    : await atlas.from('navigator_personal_program_state').upsert({
        ...(state.recordPersonId ? { person_id: state.recordPersonId } : {}),
        self_assessments: state.selfAssessments,
        supervision_sessions: state.supervisionSessions
      }, { onConflict: 'person_id' })
  if (error) throw error
  return { ...state, updatedAtIso: new Date().toISOString() }
}

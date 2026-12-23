/**
 * Reads and writes for `atlas.form_schedules` (migration
 * `20261124060000_form_schedules.sql`): one row per scheduled form, holding
 * its repeat rule. Every signed-in person reads the rows; Row-Level Security
 * (RLS) accepts an update from a system administrator only.
 */
import {
  DEFAULT_FORM_SCHEDULES,
  formScheduleProblem,
  parseFormSchedule,
  type FormSchedule,
  type FormSchedules
} from '@/features/atlas2026/singlepane/domain/formSchedule'
import { hasSupabaseConfig, isSinglePaneSupabaseBootstrapEnabled, supabase } from '@/lib/supabaseClient'

type Row = Record<string, unknown>

const SCHEDULE_COLUMNS =
  'form_key, label, is_active, frequency, interval_count, weekdays, monthly_mode, month_days, nth_week, nth_weekday, anchor_date'

/** The table handle, or null when the app runs with no database session (no config, or the dev server without sign-in). */
function schedulesTable() {
  if (!hasSupabaseConfig || !supabase || !isSinglePaneSupabaseBootstrapEnabled) return null
  return (supabase as any).schema('atlas').from('form_schedules')
}

function errorMessage(error: unknown, fallback: string): string {
  const message = (error as { message?: unknown } | null)?.message
  return typeof message === 'string' && message.trim() ? message : fallback
}

export type FormScheduleLoad = { source: 'table'; schedules: FormSchedules } | { source: 'unavailable'; reason: string | null }

/**
 * Reads every row. A form with no row, or with a row this version cannot
 * read, keeps its default rule. `unavailable` with a null reason means there
 * is no database session; with a reason it means the read failed.
 */
export async function loadFormSchedules(): Promise<FormScheduleLoad> {
  const table = schedulesTable()
  if (!table) return { source: 'unavailable', reason: null }
  const { data, error } = await table.select(SCHEDULE_COLUMNS)
  if (error) return { source: 'unavailable', reason: errorMessage(error, 'The form schedules could not be read.') }
  const schedules: FormSchedules = { ...DEFAULT_FORM_SCHEDULES }
  for (const row of (data || []) as Row[]) {
    const schedule = parseFormSchedule(row)
    if (schedule) schedules[schedule.formKey] = schedule
  }
  return { source: 'table', schedules }
}

/**
 * Updates one form's rule and returns the stored row. The columns a rule does
 * not use are written empty: a weekly rule stores no month days, and a rule
 * that is not monthly stores no monthly mode.
 */
export async function saveFormSchedule(schedule: FormSchedule): Promise<FormSchedule> {
  const problem = formScheduleProblem(schedule)
  if (problem) throw new Error(problem)
  const table = schedulesTable()
  if (!table) throw new Error('Supabase is not configured.')
  const isMonthly = schedule.frequency === 'monthly'
  const { data, error } = await table
    .update({
      is_active: schedule.isActive,
      frequency: schedule.frequency,
      interval_count: schedule.intervalCount,
      weekdays: schedule.frequency === 'weekly' ? schedule.weekdays : [],
      monthly_mode: isMonthly ? schedule.monthlyMode : null,
      month_days: isMonthly && schedule.monthlyMode === 'day_of_month' ? schedule.monthDays : [],
      nth_week: isMonthly && schedule.monthlyMode === 'nth_weekday' ? schedule.nthWeek : null,
      nth_weekday: isMonthly && schedule.monthlyMode === 'nth_weekday' ? schedule.nthWeekday : null,
      anchor_date: schedule.anchorDate
    })
    .eq('form_key', schedule.formKey)
    .select(SCHEDULE_COLUMNS)
  if (error) throw new Error(errorMessage(error, 'The form schedule could not be saved.'))
  // RLS returns no row to a caller who is not a system administrator.
  const stored = ((data || []) as Row[]).map(parseFormSchedule).find((row): row is FormSchedule => row !== null)
  if (!stored) throw new Error('The form schedule was not saved. Only a system administrator can change form timing.')
  return stored
}

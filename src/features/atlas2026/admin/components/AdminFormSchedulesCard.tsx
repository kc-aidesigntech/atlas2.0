import React from 'react'
import { Field } from '@/features/atlas2026/admin/components/AdminControlPanelPrimitives'
import { AtlasInsetCard, AtlasStatusPill, AtlasTextButton } from '@/features/atlas2026/components/AtlasPrimitives'
import { SP_COLORS } from '@/features/atlas2026/shared/theme'
import {
  describeFormSchedule,
  FORM_KEYS,
  FORM_SCHEDULE_FREQUENCIES,
  formScheduleProblem,
  isDayKey,
  latestOccurrence,
  MAX_INTERVAL_COUNT,
  NTH_WEEK_VALUES,
  nthWeekName,
  WEEKDAY_NAMES,
  type FormKey,
  type FormSchedule,
  type FormScheduleFrequency,
  type FormScheduleMonthlyMode
} from '@/features/atlas2026/singlepane/domain/formSchedule'
import { useFormSchedules } from '@/features/atlas2026/singlepane/hooks/useFormSchedules'

const UNIT_LABEL: Record<FormScheduleFrequency, string> = { hourly: 'hours', daily: 'days', weekly: 'weeks', monthly: 'months' }
const MONTH_DAYS = Array.from({ length: 31 }, (_, index) => index + 1)
const DUE_SINCE_FORMAT = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

// A pressed toggle takes a green border; an unpressed one takes a faint white border.
function toggleStyle(pressed: boolean): React.CSSProperties {
  return { ['--button-border-color' as const]: pressed ? SP_COLORS.deepGreen : '#ffffff30' } as React.CSSProperties
}

/** The rule as a full sentence: when the form is due, that it is off, or what the rule is missing. */
function dueSentence(schedule: FormSchedule): string {
  if (!schedule.isActive) return 'Not scheduled: this form never falls due.'
  const problem = formScheduleProblem(schedule)
  return problem ? `Not saved yet: ${problem}.` : `Due ${describeFormSchedule(schedule)}.`
}

function toggled(values: number[], value: number): number[] {
  return values.includes(value) ? values.filter((entry) => entry !== value) : [...values, value].sort((left, right) => left - right)
}

/**
 * Returns `schedule` with `frequency` set and the fields that frequency reads
 * filled when they are empty: Monday for a weekly rule, the 1st for a monthly
 * rule.
 */
function withFrequency(schedule: FormSchedule, frequency: FormScheduleFrequency): FormSchedule {
  switch (frequency) {
    case 'hourly':
    case 'daily':
      return { ...schedule, frequency }
    case 'weekly':
      return { ...schedule, frequency, weekdays: schedule.weekdays.length ? schedule.weekdays : [1] }
    case 'monthly':
      return withMonthlyMode({ ...schedule, frequency }, schedule.monthlyMode ?? 'day_of_month')
    default: {
      const exhaustive: never = frequency
      return exhaustive
    }
  }
}

/** Returns `schedule` with `monthlyMode` set and that mode's fields filled when they are empty: the 1st, or the first Monday. */
function withMonthlyMode(schedule: FormSchedule, monthlyMode: FormScheduleMonthlyMode): FormSchedule {
  switch (monthlyMode) {
    case 'day_of_month':
      return { ...schedule, monthlyMode, monthDays: schedule.monthDays.length ? schedule.monthDays : [1] }
    case 'nth_weekday':
      return { ...schedule, monthlyMode, nthWeek: schedule.nthWeek ?? 1, nthWeekday: schedule.nthWeekday ?? 1 }
    default: {
      const exhaustive: never = monthlyMode
      return exhaustive
    }
  }
}

/**
 * The administrator's editor for `atlas.form_schedules`: the scheduled forms
 * on the left, and the chosen form's repeat rule on the right. The card reads
 * and saves through `useFormSchedules`; a save writes one row.
 */
export default function AdminFormSchedulesCard() {
  const { schedules, source, reason, save } = useFormSchedules()
  const [selectedKey, setSelectedKey] = React.useState<FormKey>(FORM_KEYS[0])
  // The unsaved edit of the chosen form; null while the editor shows the stored rule.
  const [draft, setDraft] = React.useState<FormSchedule | null>(null)
  const [isSaving, setIsSaving] = React.useState(false)
  const [message, setMessage] = React.useState<{ kind: 'saved' | 'error'; text: string } | null>(null)

  const shown = draft && draft.formKey === selectedKey ? draft : schedules[selectedKey]
  const problem = formScheduleProblem(shown)
  const canSave = source === 'table' && draft !== null && !problem && !isSaving
  const occurrence = latestOccurrence(shown, new Date())

  function edit(next: FormSchedule) {
    setDraft(next)
    setMessage(null)
  }

  function selectForm(formKey: FormKey) {
    // Choosing another form drops an edit that was not saved.
    setSelectedKey(formKey)
    setDraft(null)
    setMessage(null)
  }

  async function saveDraft() {
    if (!draft || !canSave) return
    setIsSaving(true)
    try {
      const stored = await save(draft)
      setDraft(null)
      setMessage({ kind: 'saved', text: `Saved ${stored.label}. ${dueSentence(stored)}` })
    } catch (error) {
      setMessage({ kind: 'error', text: error instanceof Error ? error.message : 'The form schedule could not be saved.' })
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <AtlasInsetCard className="rounded-[22px] px-5 py-5">
      <div data-form-schedules>
        <div className="mb-4">
          <div className="text-[22px] font-medium text-white">Form timing</div>
          <small className="block text-[13px] text-[var(--foreground-secondary)]">
            When each My Wallet form falls due. A form is due from the start of its latest occurrence until a record is saved. Times are
            read in each person&apos;s local time; weeks run Monday through Sunday.
          </small>
        </div>
        {source === 'defaults' ? (
          <small className="mb-4 block text-[13px]" style={{ color: SP_COLORS.yellow }}>
            The schedule table was not read{reason ? `: ${reason}` : ''}. The built-in rules are shown and cannot be changed here.
          </small>
        ) : null}
        <div className="grid gap-4 xl:grid-cols-[0.9fr_1.1fr]">
          <div className="space-y-3">
            {FORM_KEYS.map((formKey) => {
              const schedule = schedules[formKey]
              return (
                <button
                  key={formKey}
                  type="button"
                  aria-pressed={formKey === selectedKey}
                  data-form-schedule={formKey}
                  className="w-full rounded-[18px] border bg-white/5 px-4 py-3 text-left transition hover:bg-white/10"
                  style={{ borderColor: formKey === selectedKey ? SP_COLORS.deepGreen : '#ffffff1a' }}
                  onClick={() => selectForm(formKey)}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[15px] font-medium text-white">{schedule.label}</span>
                    <AtlasStatusPill color={schedule.isActive ? SP_COLORS.deepGreen : SP_COLORS.red}>
                      {schedule.isActive ? 'scheduled' : 'off'}
                    </AtlasStatusPill>
                  </div>
                  <small className="mt-1 block text-[13px] text-[var(--foreground-secondary)]">{describeFormSchedule(schedule)}</small>
                </button>
              )
            })}
          </div>

          <div className="space-y-3">
            <div className="text-[18px] font-medium text-white">{shown.label}</div>
            <label className="flex items-center gap-2 text-[13px] text-white">
              <input type="checkbox" checked={shown.isActive} onChange={(event) => edit({ ...shown, isActive: event.target.checked })} />
              scheduled (unchecked: this form never falls due)
            </label>
            <div className="grid gap-3 md:grid-cols-3">
              <Field label="repeats every">
                <input
                  type="number"
                  min={1}
                  max={MAX_INTERVAL_COUNT}
                  value={Number.isFinite(shown.intervalCount) ? shown.intervalCount : ''}
                  onChange={(event) => edit({ ...shown, intervalCount: event.target.value === '' ? Number.NaN : Number(event.target.value) })}
                  className="atlas-admin-input"
                />
              </Field>
              <Field label="unit">
                <select
                  value={shown.frequency}
                  onChange={(event) => {
                    const frequency = FORM_SCHEDULE_FREQUENCIES.find((value) => value === event.target.value)
                    if (frequency) edit(withFrequency(shown, frequency))
                  }}
                  className="atlas-admin-input"
                >
                  {FORM_SCHEDULE_FREQUENCIES.map((frequency) => (
                    <option key={frequency} value={frequency}>
                      {UNIT_LABEL[frequency]}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="starting">
                <input
                  type="date"
                  value={isDayKey(shown.anchorDate) ? shown.anchorDate : ''}
                  onChange={(event) => edit({ ...shown, anchorDate: event.target.value })}
                  className="atlas-admin-input"
                />
              </Field>
            </div>

            {shown.frequency === 'weekly' ? (
              <div role="group" aria-label="Days of the week">
                <span className="mb-1.5 block text-[12px] uppercase tracking-[0.12em] text-[var(--foreground-secondary)]">on</span>
                <div className="flex flex-wrap gap-2">
                  {WEEKDAY_NAMES.map((name, weekday) => (
                    <AtlasTextButton
                      key={name}
                      aria-pressed={shown.weekdays.includes(weekday)}
                      aria-label={name}
                      onClick={() => edit({ ...shown, weekdays: toggled(shown.weekdays, weekday) })}
                      className="px-3 py-1 text-[13px] md:text-[13px]"
                      style={toggleStyle(shown.weekdays.includes(weekday))}
                    >
                      {name.slice(0, 3).toLowerCase()}
                    </AtlasTextButton>
                  ))}
                </div>
              </div>
            ) : null}

            {shown.frequency === 'monthly' ? (
              <>
                <Field label="on">
                  <select
                    value={shown.monthlyMode ?? 'day_of_month'}
                    onChange={(event) => edit(withMonthlyMode(shown, event.target.value === 'nth_weekday' ? 'nth_weekday' : 'day_of_month'))}
                    className="atlas-admin-input"
                  >
                    <option value="day_of_month">days of the month</option>
                    <option value="nth_weekday">a weekday of the month</option>
                  </select>
                </Field>
                {shown.monthlyMode === 'nth_weekday' ? (
                  <div className="grid gap-3 md:grid-cols-2">
                    <Field label="which">
                      <select
                        value={shown.nthWeek ?? 1}
                        onChange={(event) => edit({ ...shown, nthWeek: Number(event.target.value) })}
                        className="atlas-admin-input"
                      >
                        {NTH_WEEK_VALUES.map((value) => (
                          <option key={value} value={value}>
                            {nthWeekName(value)}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="weekday">
                      <select
                        value={shown.nthWeekday ?? 1}
                        onChange={(event) => edit({ ...shown, nthWeekday: Number(event.target.value) })}
                        className="atlas-admin-input"
                      >
                        {WEEKDAY_NAMES.map((name, weekday) => (
                          <option key={name} value={weekday}>
                            {name.toLowerCase()}
                          </option>
                        ))}
                      </select>
                    </Field>
                  </div>
                ) : (
                  <div role="group" aria-label="Days of the month">
                    <div className="grid grid-cols-7 gap-1.5">
                      {MONTH_DAYS.map((monthDay) => (
                        <AtlasTextButton
                          key={monthDay}
                          aria-pressed={shown.monthDays.includes(monthDay)}
                          onClick={() => edit({ ...shown, monthDays: toggled(shown.monthDays, monthDay) })}
                          className="px-0 py-1 text-[13px] md:text-[13px]"
                          style={toggleStyle(shown.monthDays.includes(monthDay))}
                        >
                          {monthDay}
                        </AtlasTextButton>
                      ))}
                    </div>
                    <small className="mt-1.5 block text-[12px] text-[var(--foreground-secondary)]">
                      In a month with fewer days, a later day falls on the month&apos;s last day.
                    </small>
                  </div>
                )}
              </>
            ) : null}

            <div className="rounded-[14px] border border-white/10 bg-white/5 px-4 py-3" data-form-schedule-summary>
              <div className="text-[14px] text-white">{dueSentence(shown)}</div>
              {shown.isActive && !problem ? (
                <small className="mt-1 block text-[12px] text-[var(--foreground-secondary)]">
                  {occurrence
                    ? `The current occurrence began ${DUE_SINCE_FORMAT.format(occurrence.startsAt)}.`
                    : 'No occurrence has begun yet under this rule.'}
                </small>
              ) : null}
            </div>

            {message ? (
              <small
                role={message.kind === 'error' ? 'alert' : 'status'}
                className="block text-[13px]"
                style={{ color: message.kind === 'error' ? SP_COLORS.red : SP_COLORS.deepGreen }}
              >
                {message.text}
              </small>
            ) : null}
            <div className="flex justify-end">
              <AtlasTextButton
                onClick={() => void saveDraft()}
                disabled={!canSave}
                className="px-4 py-2 text-[13px] font-medium"
                style={{ ['--button-border-color' as const]: SP_COLORS.yellow, color: SP_COLORS.yellow } as React.CSSProperties}
              >
                {isSaving ? 'saving...' : draft ? 'save timing' : 'saved'}
              </AtlasTextButton>
            </div>
          </div>
        </div>
      </div>
    </AtlasInsetCard>
  )
}

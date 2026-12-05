import { useCallback, useEffect, useState } from 'react'
import { loadFormSchedules, saveFormSchedule } from '@/features/atlas2026/singlepane/data-access/formScheduleRepository'
import { DEFAULT_FORM_SCHEDULES, type FormSchedule, type FormSchedules } from '@/features/atlas2026/singlepane/domain/formSchedule'

/** `table`: the rules were read from `atlas.form_schedules`. `defaults`: the table was not read and the built-in rules are in use. */
type FormScheduleSource = 'loading' | 'table' | 'defaults'

/**
 * The repeat rule of every scheduled form. The built-in rules are returned
 * until the table answers and when it cannot be read. `save` writes one rule
 * to the table and replaces it in state with the stored row.
 */
export function useFormSchedules() {
  const [schedules, setSchedules] = useState<FormSchedules>(DEFAULT_FORM_SCHEDULES)
  const [source, setSource] = useState<FormScheduleSource>('loading')
  /** Why the table was not read; null when it was read and when there is no database session. */
  const [reason, setReason] = useState<string | null>(null)

  useEffect(() => {
    let isMounted = true
    void loadFormSchedules().then((result) => {
      if (!isMounted) return
      if (result.source === 'table') {
        setSchedules(result.schedules)
        setSource('table')
        return
      }
      setSource('defaults')
      setReason(result.reason)
    })
    return () => {
      isMounted = false
    }
  }, [])

  const save = useCallback(async (schedule: FormSchedule) => {
    const stored = await saveFormSchedule(schedule)
    setSchedules((current) => ({ ...current, [stored.formKey]: stored }))
    return stored
  }, [])

  return { schedules, source, reason, save }
}

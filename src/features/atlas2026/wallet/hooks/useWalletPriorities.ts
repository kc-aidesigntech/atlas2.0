/**
 * The signed-in person's planner priority lines, loaded for the My Wallet
 * task pad. Create, update and delete go through the same Remote Procedure
 * Calls (RPCs) the planner uses, and only the author can change a line.
 */
import { useCallback, useEffect, useState } from 'react'
import {
  deleteDayNote,
  listMyDayNotes,
  saveDayNote,
  updateDayNote,
  type DayNote
} from '@/features/atlas2026/calendar/data/shiftPlannerRepository'

export function useWalletPriorities() {
  const [notes, setNotes] = useState<DayNote[]>([])
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    try {
      const next = await listMyDayNotes()
      setNotes(next)
      setError(null)
    } catch (caught) {
      setNotes([])
      setError(caught instanceof Error ? caught.message : 'The priority lines could not be read.')
    } finally {
      setReady(true)
    }
  }, [])

  useEffect(() => {
    void reload()
    const onFocus = () => { void reload() }
    window.addEventListener('focus', onFocus)
    // The unmount function removes the focus listener.
    return () => window.removeEventListener('focus', onFocus)
  }, [reload])

  const create = useCallback(async (onDate: string, body: string) => {
    await saveDayNote(onDate, body)
    await reload()
  }, [reload])

  const update = useCallback(async (id: string, body: string) => {
    await updateDayNote(id, body)
    await reload()
  }, [reload])

  const remove = useCallback(async (id: string) => {
    await deleteDayNote(id)
    await reload()
  }, [reload])

  return { notes, ready, error, reload, create, update, remove }
}

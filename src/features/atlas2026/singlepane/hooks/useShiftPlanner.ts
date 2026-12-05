/**
 * Loads the shift planner board for the visible month and keeps a one-minute
 * clock so huddle and end of the day (EOTD) glows start without a reload.
 */
import React from 'react'
import {
  loadShiftPlanner,
  type ShiftBoard
} from '@/features/atlas2026/singlepane/data-access/shiftPlannerRepository'
import { plannerRange } from '@/features/atlas2026/singlepane/domain/shiftPlannerRules'

function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1)
}

export function useShiftPlanner() {
  const [visibleMonth, setVisibleMonth] = React.useState(() => startOfMonth(new Date()))
  const [now, setNow] = React.useState(() => new Date())
  const [board, setBoard] = React.useState<ShiftBoard | null>(null)
  const [phase, setPhase] = React.useState<'loading' | 'ready' | 'unavailable'>('loading')
  const [error, setError] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)

  React.useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 60_000)
    return () => window.clearInterval(id)
  }, [])

  const reload = React.useCallback(async () => {
    const range = plannerRange(visibleMonth, new Date())
    try {
      const next = await loadShiftPlanner(range.startIso, range.endIso)
      setBoard(next)
      setPhase('ready')
      setError(null)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'the board did not load')
      setPhase((current) => (current === 'ready' ? 'ready' : 'unavailable'))
    }
  }, [visibleMonth])

  React.useEffect(() => {
    void reload()
  }, [reload])

  async function run(action: () => Promise<unknown>): Promise<boolean> {
    setBusy(true)
    setError(null)
    try {
      await action()
      await reload()
      return true
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'that did not save')
      return false
    } finally {
      setBusy(false)
    }
  }

  function showPreviousMonth() {
    setVisibleMonth((current) => new Date(current.getFullYear(), current.getMonth() - 1, 1))
  }

  function showNextMonth() {
    setVisibleMonth((current) => new Date(current.getFullYear(), current.getMonth() + 1, 1))
  }

  function showToday() {
    const today = new Date()
    setVisibleMonth(startOfMonth(today))
    setNow(today)
  }

  function showMonth(date: Date) {
    setVisibleMonth(startOfMonth(date))
  }

  return {
    visibleMonth,
    now,
    board,
    phase,
    error,
    busy,
    run,
    showPreviousMonth,
    showNextMonth,
    showToday,
    showMonth
  }
}

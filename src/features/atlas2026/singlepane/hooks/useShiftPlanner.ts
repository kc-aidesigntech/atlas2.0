/**
 * Loads the shift planner board for the visible month and keeps a one-minute
 * clock so huddle and end of the day (EOTD) glows start without a reload.
 */
import React from 'react'
import { supabase } from '@/lib/supabaseClient'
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
  const generation = React.useRef(0)
  const currentMonth = React.useRef(visibleMonth)
  const writePending = React.useRef(false)

  const reload = React.useCallback(async () => {
    const request = ++generation.current
    const range = plannerRange(currentMonth.current, new Date())
    try {
      const next = await loadShiftPlanner(range.startIso, range.endIso)
      if (request !== generation.current) return
      setBoard(next)
      setPhase('ready')
      setError(null)
    } catch (caught) {
      if (request !== generation.current) return
      setError(caught instanceof Error ? caught.message : 'the board did not load')
      setPhase((current) => (current === 'ready' ? 'ready' : 'unavailable'))
    }
  }, [])

  React.useEffect(() => {
    currentMonth.current = visibleMonth
    void reload()
    return () => { generation.current++ }
  }, [reload, visibleMonth])

  React.useEffect(() => {
    let account: string | null | undefined
    let timer: number | undefined
    const sub = supabase?.auth.onAuthStateChange((_event, session) => {
      const next = session?.user.id ?? null
      if (account !== undefined && next !== account) {
        generation.current++
        setBoard(null)
        setError(null)
        setPhase(next ? 'loading' : 'unavailable')
        window.clearTimeout(timer)
        if (next) timer = window.setTimeout(() => void reload(), 0)
      }
      account = next
    })
    return () => { sub?.data.subscription.unsubscribe(); window.clearTimeout(timer) }
  }, [reload])

  React.useEffect(() => {
    const refreshVisible = () => {
      if (document.visibilityState !== 'visible') return
      setNow(new Date())
      if (!writePending.current) void reload()
    }
    const id = window.setInterval(refreshVisible, 60_000)
    document.addEventListener('visibilitychange', refreshVisible)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', refreshVisible)
    }
  }, [reload])

  async function run(action: () => Promise<unknown>): Promise<boolean> {
    if (writePending.current) return false
    writePending.current = true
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
      writePending.current = false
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
    reload,
    run,
    showPreviousMonth,
    showNextMonth,
    showToday,
    showMonth
  }
}

/**
 * Timed task and meeting blocks for the My Wallet task pad. The pad uses
 * these windows as trailing times; My schedule reads the same rows.
 */
import { useCallback, useEffect, useState } from 'react'
import { listMyCalendarBlocks, type CalendarBlock } from '@/features/atlas2026/calendar/data/shiftPlannerRepository'

export function useWalletCalendarBlocks() {
  const [blocks, setBlocks] = useState<CalendarBlock[]>([])
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    try {
      setBlocks(await listMyCalendarBlocks())
      setError(null)
    } catch (caught) {
      setBlocks([])
      setError(caught instanceof Error ? caught.message : 'The scheduled times could not be read.')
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

  return { blocks, ready, error, reload }
}

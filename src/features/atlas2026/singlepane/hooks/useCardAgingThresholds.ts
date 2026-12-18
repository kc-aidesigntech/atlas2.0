import { useCallback, useEffect, useState } from 'react'
import { loadCardAgingThresholds, saveCardAgingThreshold } from '@/features/atlas2026/singlepane/data-access/cardAgingRepository'
import { DEFAULT_CARD_AGING_THRESHOLDS, type CardAgingThreshold, type WalletCardNumber } from '@/features/atlas2026/singlepane/domain/cardAging'

type Source = 'loading' | 'table' | 'defaults'

/**
 * The event counts that age each numbered wallet card. Built-in numbers are
 * used until the table answers and when it cannot be read.
 */
export function useCardAgingThresholds() {
  const [thresholds, setThresholds] = useState(DEFAULT_CARD_AGING_THRESHOLDS)
  const [source, setSource] = useState<Source>('loading')
  const [reason, setReason] = useState<string | null>(null)

  useEffect(() => {
    let isMounted = true
    void loadCardAgingThresholds().then((result) => {
      if (!isMounted) return
      if (result.source === 'table') {
        setThresholds(result.thresholds)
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

  const save = useCallback(async (threshold: CardAgingThreshold) => {
    const stored = await saveCardAgingThreshold(threshold)
    setThresholds((current) => ({ ...current, [stored.cardNumber]: stored }))
    return stored
  }, [])

  return { thresholds, source, reason, save }
}

export type { WalletCardNumber }

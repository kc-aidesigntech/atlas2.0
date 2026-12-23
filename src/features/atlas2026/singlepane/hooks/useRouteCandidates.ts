import { useEffect, useState } from 'react'
import type { EnrolleeProfile, RouteCandidateRecord } from '@/features/atlas2026/shared/contracts'
import { loadRouteCandidates } from '@/features/atlas2026/singlepane/data-access/journeyRouteRepository'

/**
 * Fetches route candidates scoped to the selected enrollee enrollment.
 *
 * Side-effect note:
 * - stale async responses are discarded via mount guard on enrollee changes.
 */

export function useRouteCandidates(selectedEnrollee: EnrolleeProfile | null, enabled = true) {
  const [routeCandidates, setRouteCandidates] = useState<RouteCandidateRecord[]>([])

  useEffect(() => {
    let isMounted = true

    async function refreshRouteCandidates() {
      if (!enabled || !selectedEnrollee?.enrollmentId) {
        setRouteCandidates([])
        return
      }
      const candidates = await loadRouteCandidates(selectedEnrollee.enrollmentId)
      if (!isMounted) return
      setRouteCandidates(candidates)
    }

    refreshRouteCandidates()
    return () => {
      isMounted = false
    }
  }, [enabled, selectedEnrollee])

  return routeCandidates
}

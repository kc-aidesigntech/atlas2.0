import { useEffect, useState } from 'react'
import type { EnrolleeProfile, RouteCandidateRecord, RouteLogEvent } from '@/features/atlas2026/shared/contracts'
import type { JourneyStationMarker } from '@/features/atlas2026/enrollee-journey/contracts'
import { loadJourneyStationMarkers } from '@/features/atlas2026/singlepane/data-access/journeyRouteRepository'

/**
 * Resolves timeline station markers for the selected enrollee.
 *
 * Strategy:
 * - prefer persisted station history from repository.
 * - derive fallback markers from local route logs when history is unavailable.
 */

export function useJourneyStationMarkers(
  selectedEnrollee: EnrolleeProfile | null,
  selectedLogs: RouteLogEvent[],
  routeCandidates: RouteCandidateRecord[],
  enabled = true
) {
  const [journeyStationMarkers, setJourneyStationMarkers] = useState<JourneyStationMarker[]>([])

  useEffect(() => {
    let isMounted = true

    async function hydrateStationMarkers() {
      if (!enabled) {
        setJourneyStationMarkers([])
        return
      }
      const markers = await loadJourneyStationMarkers(selectedEnrollee?.enrollmentId, selectedEnrollee?.id)
      if (!isMounted) return

      if (markers.length) {
        setJourneyStationMarkers(markers)
        return
      }

      // Derived markers preserve a usable timeline strip in local/offline sessions.
      const derived = selectedLogs
        .filter((log) => log.phase !== 'regulation' && log.status === 'completed')
        .map((log, index) => {
          const candidate = routeCandidates[index % Math.max(routeCandidates.length, 1)]
          return {
            id: `station-marker-${log.id}`,
            stationName: candidate?.stationName || 'partner station',
            assignedAtIso: log.timestampIso,
            phase: log.phase,
            iconSlug: log.stationIcon,
            markerType: 'history'
          } as JourneyStationMarker
        })
      setJourneyStationMarkers(derived)
    }

    hydrateStationMarkers()
    return () => {
      isMounted = false
    }
  }, [enabled, routeCandidates, selectedEnrollee?.enrollmentId, selectedEnrollee?.id, selectedLogs])

  return {
    journeyStationMarkers,
    setJourneyStationMarkers
  }
}

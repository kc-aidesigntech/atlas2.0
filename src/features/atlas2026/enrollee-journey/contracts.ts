/**
 * Enrollee journey types. `EnrolleeProfile` and strip records stay in shared
 * contracts because wallet, partner station, and team burden also read them.
 * Journey screens import those shared shapes through this module.
 */
export type {
  EnrolleeProfile,
  JourneyStationMarker,
  RouteCandidateRecord,
  RouteLogEvent,
  StabilizationPhase,
  TimelineConfig
} from '@/features/atlas2026/shared/contracts'

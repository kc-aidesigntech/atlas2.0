/**
 * Compatibility re-exports for the split tier feature repositories.
 * New screen code imports the owning feature repository directly.
 */
export {
  resolveViewerPersonId,
  listPeopleDirectory,
  type PersonDirectoryEntry,
  type TierFeatureList,
  type TierFeatureSource
} from '@/features/atlas2026/shared/tierFeatureSupport'
export {
  listCohorts,
  listCohortEnrollments,
  createCohort,
  enrollInCohort,
  type IpsCohortStatus,
  type IpsCohortRecord,
  type IpsCohortEnrollmentStatus,
  type IpsCohortEnrollmentRecord
} from '@/features/atlas2026/cohorts/data/cohortsRepository'
export {
  listSponsorships,
  createSponsorship,
  endSponsorship,
  type SponsorshipStatus,
  type SponsorshipRecord
} from '@/features/atlas2026/sponsorships/data/sponsorshipsRepository'
export {
  listCompetencyCards,
  listPersonCompetencyCards,
  listCompetencyAssessmentsForPerson,
  issueCompetencyCard,
  type CompetencyCardRecord,
  type PersonCompetencyCardRecord,
  type CompetencyAssessmentOption
} from '@/features/atlas2026/competency-cards/data/competencyCardsRepository'
export {
  LEAD_STAGES,
  listLeads,
  upsertLead,
  claimLead,
  admitLead,
  type LeadStage,
  type LeadRecord,
  type LeadUpsertInput
} from '@/features/atlas2026/leads/data/leadsRepository'
export { listMyWalletLeads } from '@/features/atlas2026/wallet/data/walletLeadsRepository'
export {
  listRespiteShifts,
  createRespiteShift,
  finishOrReleaseRespiteShift,
  claimRespiteShift,
  type RespiteShiftStatus,
  type RespiteShiftRecord
} from '@/features/atlas2026/respite/data/respiteRepository'
export {
  listSecondments,
  type SecondmentStatus,
  type SecondmentScheduleRow,
  type SecondmentRecord
} from '@/features/atlas2026/secondment/data/secondmentRepository'
export {
  listPartnerStations,
  updatePartnerStation,
  listRoutePlanStopsForStation,
  setRoutePlanStopStatus,
  ROUTE_PLAN_STOP_STATUSES,
  type PartnerStationRecord,
  type RoutePlanStopStatus,
  type RoutePlanStopRecord
} from '@/features/atlas2026/partner-station/data/partnerStationsRepository'

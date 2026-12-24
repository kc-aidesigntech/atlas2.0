/**
 * Intentional Peer Support Core Competencies (IPSCC) scores folded onto the
 * three radial-load spokes. Strain inverts the 1-5 score so a higher number
 * is worse. The moving average is the mean of the last three strain points.
 */
import type {
  DomainLoadBucket,
  IpsCompetencySelfAssessmentRecord,
  IpsccCompetencyKey,
  IpsccEncounterSubmissionRecord,
  IpsccEnrolleeFeedbackPrivacy
} from '@/features/atlas2026/shared/contracts'
import { IPS_COMPETENCY_SCALE_INSTRUMENT } from '@/features/atlas2026/singlepane/data/intentionalPeerSupportCatalog'
import { mapItemScoresToCompetencyScores } from '@/features/atlas2026/singlepane/domain/ipsccSeeds'

export const IPSCC_STRAIN_MOVING_WINDOW = 3
export const IPSCC_COACHING_GAP = 1
export const IPSCC_STRAIN_RAIL_MIN = 1
export const IPSCC_STRAIN_RAIL_MAX = 5
export const IPSCC_LARGEST_GAP_RAIL_COUNT = 4

export interface IpsccDomainCrosswalkRow {
  competencyKey: IpsccCompetencyKey
  competencyNumber: number
  label: string
  mappedDomain: DomainLoadBucket
  pocItemIndexes: number[]
  sortOrder: number
}

export interface IpsccCompetencyStrainRow {
  competencyKey: IpsccCompetencyKey
  label: string
  mappedDomain: DomainLoadBucket
  selfMovingAverage: number | null
  selfLastThree: number[]
  enrolleeMovingAverage: number | null
  enrolleeLastThree: number[]
  disparity: number | null
  coachingNeeded: boolean
}

export interface IpsccSpokeStrain {
  domain: DomainLoadBucket
  label: string
  selfMovingAverage: number | null
  enrolleeMovingAverage: number | null
  disparity: number | null
  coachingNeeded: boolean
  competencies: IpsccCompetencyStrainRow[]
}

export interface IpsccDomainStrainView {
  spokes: IpsccSpokeStrain[]
  selfLoad: { habitat: number; work: number; socialNetworks: number } | null
  enrolleeLoad: { habitat: number; work: number; socialNetworks: number } | null
  enrolleeAveragesRevealed: boolean
  enrolleeSubmissionCount: number
  privacyFloor: number
}

/** Built-in crosswalk used until `atlas.ipscc_domain_crosswalk` answers. */
export const DEFAULT_IPSCC_DOMAIN_CROSSWALK: IpsccDomainCrosswalkRow[] = [
  { competencyKey: 'competency_1_connection', competencyNumber: 1, label: 'Connection', mappedDomain: 'socialNetworks', pocItemIndexes: [1, 2, 3, 4, 9, 10], sortOrder: 1 },
  { competencyKey: 'competency_2_learning_together', competencyNumber: 2, label: 'Learning together', mappedDomain: 'work', pocItemIndexes: [3], sortOrder: 2 },
  { competencyKey: 'competency_3_worldview_awareness', competencyNumber: 3, label: 'Worldview awareness', mappedDomain: 'habitat', pocItemIndexes: [5], sortOrder: 3 },
  { competencyKey: 'competency_4_relationship_focus', competencyNumber: 4, label: 'Relationship focus', mappedDomain: 'socialNetworks', pocItemIndexes: [2, 4, 9], sortOrder: 4 },
  { competencyKey: 'competency_5_mutuality', competencyNumber: 5, label: 'Mutuality', mappedDomain: 'socialNetworks', pocItemIndexes: [4, 5, 7, 9], sortOrder: 5 },
  { competencyKey: 'competency_6_hope_and_possibility', competencyNumber: 6, label: 'Hope and possibility', mappedDomain: 'work', pocItemIndexes: [4, 10], sortOrder: 6 },
  { competencyKey: 'competency_7_moving_towards', competencyNumber: 7, label: 'Moving towards', mappedDomain: 'work', pocItemIndexes: [6, 8, 10], sortOrder: 7 },
  { competencyKey: 'competency_8_self_reflection', competencyNumber: 8, label: 'Self-reflection', mappedDomain: 'habitat', pocItemIndexes: [1, 2], sortOrder: 8 },
  { competencyKey: 'competency_9_feedback', competencyNumber: 9, label: 'Give and receive feedback', mappedDomain: 'socialNetworks', pocItemIndexes: [3, 7], sortOrder: 9 },
  { competencyKey: 'competency_10_co_reflection', competencyNumber: 10, label: 'Co-reflection', mappedDomain: 'socialNetworks', pocItemIndexes: [9, 10], sortOrder: 10 }
]

const SPOKE_ORDER: Array<{ domain: DomainLoadBucket; label: string }> = [
  { domain: 'habitat', label: 'habitat' },
  { domain: 'work', label: 'work' },
  { domain: 'socialNetworks', label: 'social networks' }
]

export function isDomainLoadBucket(value: unknown): value is DomainLoadBucket {
  return value === 'habitat' || value === 'work' || value === 'socialNetworks'
}

export function isIpsccCompetencyKey(value: unknown): value is IpsccCompetencyKey {
  return DEFAULT_IPSCC_DOMAIN_CROSSWALK.some((row) => row.competencyKey === value)
}

/** Invert a 1-5 Intentional Peer Support Core Competencies (IPSCC) score so 5 is the most strain. */
export function ipsccScoreToStrain(score: number): number {
  const clamped = Math.max(1, Math.min(5, score))
  return Number((6 - clamped).toFixed(2))
}

export function meanStrain(values: number[]): number | null {
  if (!values.length) return null
  return Number((values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(2))
}

export function lastThree(valuesNewestFirst: number[]): number[] {
  return valuesNewestFirst.slice(0, IPSCC_STRAIN_MOVING_WINDOW)
}

export function movingAverage(valuesNewestFirst: number[]): number | null {
  return meanStrain(lastThree(valuesNewestFirst))
}

function disparityOf(selfValue: number | null, enrolleeValue: number | null): number | null {
  if (typeof selfValue !== 'number' || typeof enrolleeValue !== 'number') return null
  return Number(Math.abs(selfValue - enrolleeValue).toFixed(2))
}

/** Place a 1–5 strain value on the dual-marker rail. 1 sits at the left, 5 at the right. */
export function ipsccStrainRailPercent(strain: number): number {
  const clamped = Math.max(IPSCC_STRAIN_RAIL_MIN, Math.min(IPSCC_STRAIN_RAIL_MAX, strain))
  return Number((((clamped - IPSCC_STRAIN_RAIL_MIN) / (IPSCC_STRAIN_RAIL_MAX - IPSCC_STRAIN_RAIL_MIN)) * 100).toFixed(2))
}

/** Name which marker sits farther toward more strain, or that the two markers share a point. */
export function ipsccStrainRailDirection(selfValue: number | null, enrolleeValue: number | null): string {
  if (typeof selfValue !== 'number' || typeof enrolleeValue !== 'number') return ''
  const signed = Number((selfValue - enrolleeValue).toFixed(2))
  if (Math.abs(signed) < 0.1) return 'Tied'
  return signed > 0 ? 'Self higher strain' : 'Enrollee higher strain'
}

/**
 * Competency rows with both moving averages, largest absolute gap first.
 * The overlay uses this list for the short dual-marker rails.
 */
export function largestIpsccDisparityRows(
  view: IpsccDomainStrainView,
  limit = IPSCC_LARGEST_GAP_RAIL_COUNT
): IpsccCompetencyStrainRow[] {
  return view.spokes
    .flatMap((spoke) => spoke.competencies)
    .filter((row) => typeof row.disparity === 'number')
    .slice()
    .sort((left, right) => (right.disparity ?? 0) - (left.disparity ?? 0) || left.label.localeCompare(right.label))
    .slice(0, limit)
}

function encounterCompetencyScore(
  record: IpsccEncounterSubmissionRecord | undefined,
  row: IpsccDomainCrosswalkRow
): number | null {
  if (!record) return null
  if (record.itemScores.length) {
    const mapped = mapItemScoresToCompetencyScores(record.itemScores, record.instrument)[row.competencyKey]
    return typeof mapped === 'number' ? mapped : null
  }
  if (!record.instrumentItemMeans?.length) return null
  const indexes = record.instrument === IPS_COMPETENCY_SCALE_INSTRUMENT
    ? row.pocItemIndexes
    : [row.competencyNumber]
  const values = indexes
    .map((itemIndex) => record.instrumentItemMeans?.[itemIndex - 1])
    .filter((value): value is number => typeof value === 'number' && Number.isFinite(value))
  return meanStrain(values.map((value) => value))
}

function spokeValue(
  rows: IpsccCompetencyStrainRow[],
  field: 'selfMovingAverage' | 'enrolleeMovingAverage'
): number | null {
  return meanStrain(rows.map((row) => row[field]).filter((value): value is number => typeof value === 'number'))
}

function loadFromSpokes(spokes: IpsccSpokeStrain[], field: 'selfMovingAverage' | 'enrolleeMovingAverage') {
  const habitat = spokes.find((spoke) => spoke.domain === 'habitat')?.[field]
  const work = spokes.find((spoke) => spoke.domain === 'work')?.[field]
  const socialNetworks = spokes.find((spoke) => spoke.domain === 'socialNetworks')?.[field]
  if (typeof habitat !== 'number' && typeof work !== 'number' && typeof socialNetworks !== 'number') return null
  return {
    habitat: habitat ?? 0,
    work: work ?? 0,
    socialNetworks: socialNetworks ?? 0
  }
}

/**
 * Build the wallet strain view from the signed-in person's self-assessments
 * and privacy-gated enrollee receipts. Enrollee last-three values stay empty
 * when receipts carry no item scores.
 */
export function buildIpsccDomainStrainView(input: {
  crosswalk?: IpsccDomainCrosswalkRow[]
  selfAssessments: IpsCompetencySelfAssessmentRecord[]
  encounters: IpsccEncounterSubmissionRecord[]
  privacy: IpsccEnrolleeFeedbackPrivacy
  enrolleeLastThreeByKey?: Partial<Record<IpsccCompetencyKey, number[]>>
}): IpsccDomainStrainView {
  const crosswalk = (input.crosswalk?.length ? input.crosswalk : DEFAULT_IPSCC_DOMAIN_CROSSWALK)
    .slice()
    .sort((left, right) => left.sortOrder - right.sortOrder)
  const selfNewestFirst = input.selfAssessments
    .slice()
    .sort((left, right) => new Date(right.submittedAtIso).getTime() - new Date(left.submittedAtIso).getTime())
  const encountersNewestFirst = input.encounters
    .slice()
    .sort((left, right) => new Date(right.submittedAtIso).getTime() - new Date(left.submittedAtIso).getTime())
  const enrolleeAveragesRevealed = input.privacy.averagesRevealed
  const competencyRows: IpsccCompetencyStrainRow[] = crosswalk.map((crosswalkRow) => {
    const selfStrains = selfNewestFirst
      .map((record) => record.competencyScores[crosswalkRow.competencyKey])
      .filter((value): value is number => typeof value === 'number' && Number.isFinite(value))
      .map(ipsccScoreToStrain)
    const enrolleeHasItemScores = encountersNewestFirst.some((record) => record.itemScores.length > 0)
    const enrolleeScoreSeries = enrolleeAveragesRevealed
      ? (enrolleeHasItemScores
          ? encountersNewestFirst
              .map((record) => encounterCompetencyScore(record, crosswalkRow))
              .filter((value): value is number => typeof value === 'number' && Number.isFinite(value))
          : [encounterCompetencyScore(encountersNewestFirst.find((record) => record.instrumentItemMeans?.length) ?? encountersNewestFirst[0], crosswalkRow)]
              .filter((value): value is number => typeof value === 'number' && Number.isFinite(value)))
      : []
    const enrolleeStrains = enrolleeScoreSeries.map(ipsccScoreToStrain)
    const hydratedLastThree = input.enrolleeLastThreeByKey?.[crosswalkRow.competencyKey]
    const enrolleeLastThree = enrolleeHasItemScores
      ? lastThree(enrolleeStrains)
      : lastThree(hydratedLastThree ?? [])
    const enrolleeMovingAverage = enrolleeHasItemScores
      ? movingAverage(enrolleeStrains)
      : (enrolleeLastThree.length ? movingAverage(enrolleeLastThree) : meanStrain(enrolleeStrains))
    const selfMovingAverage = movingAverage(selfStrains)
    const disparity = disparityOf(selfMovingAverage, enrolleeMovingAverage)
    return {
      competencyKey: crosswalkRow.competencyKey,
      label: crosswalkRow.label,
      mappedDomain: crosswalkRow.mappedDomain,
      selfMovingAverage,
      selfLastThree: lastThree(selfStrains),
      enrolleeMovingAverage,
      enrolleeLastThree,
      disparity,
      coachingNeeded: typeof disparity === 'number' && disparity >= IPSCC_COACHING_GAP
    }
  })

  const spokes = SPOKE_ORDER.map((spoke) => {
    const competencies = competencyRows.filter((row) => row.mappedDomain === spoke.domain)
    const selfMovingAverage = spokeValue(competencies, 'selfMovingAverage')
    const enrolleeMovingAverage = spokeValue(competencies, 'enrolleeMovingAverage')
    const disparity = disparityOf(selfMovingAverage, enrolleeMovingAverage)
    return {
      domain: spoke.domain,
      label: spoke.label,
      selfMovingAverage,
      enrolleeMovingAverage,
      disparity,
      coachingNeeded: typeof disparity === 'number' && disparity >= IPSCC_COACHING_GAP,
      competencies
    }
  })

  return {
    spokes,
    selfLoad: loadFromSpokes(spokes, 'selfMovingAverage'),
    enrolleeLoad: loadFromSpokes(spokes, 'enrolleeMovingAverage'),
    enrolleeAveragesRevealed,
    enrolleeSubmissionCount: input.privacy.totalEncounterSubmissions,
    privacyFloor: input.privacy.minEntriesToRevealAverages
  }
}

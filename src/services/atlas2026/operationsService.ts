import { ROUTE_LIFECYCLE } from '@/core/atlas2026/data-model'
import {
  computeReciprocityIndex,
  isCivicContributionEvent,
  isWithinRecentWindow,
  toPhaseReadinessAlert,
  toRoundedNumber,
  type MemoryEventSnapshot,
  type ParticipantSnapshot
} from '@/services/atlas2026/snapshotHelpers'
import { STEP_STATUS, type RouteStep } from '@/services/atlas2026/stepGraph'
import { isStepOverdue, stepAgeHours } from './stepTiming'

interface OperationsRoute {
  participantId?: string
  status?: string
  [key: string]: unknown
}

function averageReadiness(participants: ParticipantSnapshot[]): number {
  return participants.length
    ? participants.reduce((sum, participant) => sum + (participant.phaseReadiness || 0), 0) / participants.length
    : 0
}

function countBy<T>(items: T[], keySelector: (item: T) => string): Record<string, number> {
  return items.reduce<Record<string, number>>((acc, item) => {
    const key = keySelector(item)
    acc[key] = (acc[key] || 0) + 1
    return acc
  }, {})
}

interface OperationsInput {
  participants: ParticipantSnapshot[]
  routes: OperationsRoute[]
  steps: RouteStep[]
  memoryEvents: MemoryEventSnapshot[]
  slaThresholdHours?: number
  phaseReadinessAlertThreshold?: number
  reciprocityActivationThreshold?: number
}

export function buildOperationsSnapshot({
  participants,
  routes,
  steps,
  memoryEvents,
  slaThresholdHours = 48,
  phaseReadinessAlertThreshold = 0.45,
  reciprocityActivationThreshold = 0.6
}: OperationsInput) {
  const participantByPhase = countBy(participants, (item) => item.currentPhase || 'Unknown')
  const routesByStatus = countBy(routes, (item) => item.status || ROUTE_LIFECYCLE.pending)
  const stepsByStatus = countBy(steps, (item) => item.status || STEP_STATUS.pending)

  const blockedRoutes = routes.filter((route) => route.status === ROUTE_LIFECYCLE.blocked).length
  const completedRoutes = routes.filter((route) => route.status === ROUTE_LIFECYCLE.completed).length

  const now = Date.now()
  const weeklyEvents = memoryEvents.filter((event) => isWithinRecentWindow(event?.createdAt, 7, now)).length

  const readinessAvg = averageReadiness(participants)
  const stepAges = steps.map((step) => ({ ...step, ageHours: stepAgeHours(step, now) }))
  const overdueSteps = stepAges.filter((step) => isStepOverdue(step.status, step.ageHours, slaThresholdHours))
  const avgStepAgeHours = stepAges.length
    ? stepAges.reduce((sum, step) => sum + step.ageHours, 0) / stepAges.length
    : 0
  const participantCountyById = new Map(
    participants.map((participant) => [participant.participantId, participant.countyId || 'unknown'])
  )
  const blockerQueue = stepAges
    .filter((step) => step.status === STEP_STATUS.blocked)
    .sort((a, b) => b.ageHours - a.ageHours)
    .slice(0, 10)
    .map((step) => ({
      id: step.id,
      participantId: step.participantId,
      countyId: participantCountyById.get(step.participantId) || 'unknown',
      stepId: step.stepId,
      label: step.label,
      routeId: step.routeId,
      ageHours: toRoundedNumber(step.ageHours, 1),
      recommendedAction:
        (step.dependencies || []).length > 0
          ? 'Resolve prerequisite steps then reset to pending.'
          : 'Reset to pending and assign immediate operator checkpoint.'
    }))
  const readinessAlerts = participants
    .filter((participant) => (participant.phaseReadiness ?? 1) < phaseReadinessAlertThreshold)
    .map(toPhaseReadinessAlert)
  const contributionEvents = memoryEvents.filter(isCivicContributionEvent).length
  const routeCompletionRatio = routes.length ? completedRoutes / routes.length : 0
  const contributionRatio = memoryEvents.length ? contributionEvents / memoryEvents.length : 0
  const reciprocityIndex = computeReciprocityIndex({
    readiness: readinessAvg,
    routeCompletionRatio,
    contributionRatio
  })

  return {
    totals: {
      participants: participants.length,
      routes: routes.length,
      steps: steps.length,
      memoryEvents: memoryEvents.length
    },
    participantByPhase,
    routesByStatus,
    stepsByStatus,
    risk: {
      blockedRoutes,
      completedRoutes,
      blockedRate: routes.length ? toRoundedNumber(blockedRoutes / routes.length, 3) : 0
    },
    activity: {
      weeklyEvents,
      averageReadiness: toRoundedNumber(readinessAvg, 3)
    },
    sla: {
      thresholdHours: slaThresholdHours,
      overdueSteps: overdueSteps.length,
      averageStepAgeHours: toRoundedNumber(avgStepAgeHours, 1)
    },
    reciprocity: {
      reciprocityIndex,
      threshold: reciprocityActivationThreshold,
      active: reciprocityIndex >= reciprocityActivationThreshold
    },
    blockerQueue,
    readinessAlerts
  }
}

export function buildCountyComparisonSnapshot({
  participants,
  routes,
  steps,
  memoryEvents,
  slaThresholdHours = 48
}: OperationsInput) {
  const counties = [...new Set(participants.map((participant) => participant.countyId).filter(Boolean))]

  return counties.map((countyId) => {
    const scopedParticipants = participants.filter((participant) => participant.countyId === countyId)
    const participantIds = new Set(scopedParticipants.map((participant) => participant.participantId))
    const scopedRoutes = routes.filter((route) => participantIds.has(route.participantId))
    const scopedSteps = steps.filter((step) => participantIds.has(step.participantId))
    const scopedEvents = memoryEvents.filter((event) => participantIds.has(event.participantId))

    const blockedRoutes = scopedRoutes.filter((route) => route.status === ROUTE_LIFECYCLE.blocked).length
    const completedRoutes = scopedRoutes.filter((route) => route.status === ROUTE_LIFECYCLE.completed).length
    const completedSteps = scopedSteps.filter((step) => step.status === STEP_STATUS.completed).length
    const overdueSteps = scopedSteps.filter((step) => isStepOverdue(step.status, stepAgeHours(step), slaThresholdHours)).length

    return {
      countyId,
      participants: scopedParticipants.length,
      routes: scopedRoutes.length,
      steps: scopedSteps.length,
      memoryEvents: scopedEvents.length,
      blockedRoutes,
      completedRoutes,
      completedSteps,
      overdueSteps,
      averageReadiness: toRoundedNumber(averageReadiness(scopedParticipants), 3)
    }
  })
}

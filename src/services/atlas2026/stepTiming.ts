import { toMillis } from './snapshotHelpers'
import { STEP_STATUS, type RouteStep, type StepStatus } from './stepGraph'

const OPEN_STATUSES = new Set<StepStatus>([STEP_STATUS.pending, STEP_STATUS.inProgress, STEP_STATUS.blocked])

export function stepAgeHours(step: RouteStep, now?: number): number {
  const updated = toMillis(step?.updatedAt || step?.createdAt)
  return updated ? ((now ?? Date.now()) - updated) / 3_600_000 : 0
}

export function isStepOverdue(status: StepStatus, ageHours: number, thresholdHours: number): boolean {
  return OPEN_STATUSES.has(status) && ageHours >= thresholdHours
}

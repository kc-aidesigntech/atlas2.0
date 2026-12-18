/**
 * Plans a referral or a lead can name as authorized coverage. The insurance
 * number is collected with every plan except uninsured.
 */

export const AUTHORIZED_COVERAGE_PLANS = [
  { value: 'medicaid', label: 'Medicaid' },
  { value: 'medicare', label: 'Medicare' },
  { value: 'private', label: 'Private insurance' },
  { value: 'uninsured', label: 'Uninsured' },
  { value: 'other', label: 'Other authorized plan' }
] as const

export type AuthorizedCoverage = (typeof AUTHORIZED_COVERAGE_PLANS)[number]['value']

export function isAuthorizedCoverage(value: string): value is AuthorizedCoverage {
  return AUTHORIZED_COVERAGE_PLANS.some((plan) => plan.value === value)
}

export function coverageNeedsInsuranceNumber(value: string): boolean {
  return value !== '' && value !== 'uninsured'
}

export function coverageLabel(value: string): string {
  return AUTHORIZED_COVERAGE_PLANS.find((plan) => plan.value === value)?.label ?? value
}

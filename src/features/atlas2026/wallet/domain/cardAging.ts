/**
 * Wallet card aging. A card moves from new to used to tattered as its
 * correlated events pass the thresholds an administrator sets for that card
 * number. Aging is the record of use.
 */

export const CARD_AGE_STAGES = ['new', 'used', 'tattered'] as const

export type CardAgeStage = (typeof CARD_AGE_STAGES)[number]

export const WALLET_CARD_NUMBERS = ['nav-001', 'nav-002', 'nav-003'] as const

export type WalletCardNumber = (typeof WALLET_CARD_NUMBERS)[number]

export interface CardAgingThreshold {
  cardNumber: WalletCardNumber
  label: string
  /** Event count at which the card leaves new and becomes used. */
  usedAfter: number
  /** Event count at which the card becomes tattered. Higher than `usedAfter`. */
  tatteredAfter: number
}

export const DEFAULT_CARD_AGING_THRESHOLDS: Record<WalletCardNumber, CardAgingThreshold> = {
  'nav-001': { cardNumber: 'nav-001', label: 'Enrollee survey', usedAfter: 3, tatteredAfter: 10 },
  'nav-002': { cardNumber: 'nav-002', label: 'Self-reflection survey', usedAfter: 3, tatteredAfter: 10 },
  'nav-003': { cardNumber: 'nav-003', label: 'C.R.E.A.T.E. supervision', usedAfter: 3, tatteredAfter: 10 }
}

const CARD_NUMBER_BY_OVERLAY: Record<string, WalletCardNumber> = {
  section_1_ipscc: 'nav-001',
  section_2_awareness: 'nav-002',
  section_3_create: 'nav-003'
}

export function isWalletCardNumber(value: unknown): value is WalletCardNumber {
  return typeof value === 'string' && (WALLET_CARD_NUMBERS as readonly string[]).includes(value)
}

/** The numbered wallet card an overlay prints, or null for a card with no aging face. */
export function walletCardNumberForOverlay(overlayId: string): WalletCardNumber | null {
  return CARD_NUMBER_BY_OVERLAY[overlayId] ?? null
}

/**
 * New while the count is below `usedAfter`, used until `tatteredAfter`, then
 * tattered. A count of zero stays new.
 */
export function cardAgeStage(eventCount: number, threshold: Pick<CardAgingThreshold, 'usedAfter' | 'tatteredAfter'>): CardAgeStage {
  if (eventCount >= threshold.tatteredAfter) return 'tattered'
  if (eventCount >= threshold.usedAfter) return 'used'
  return 'new'
}

/** A problem sentence, or null when the two thresholds can be stored. */
export function cardAgingThresholdProblem(usedAfter: number, tatteredAfter: number): string | null {
  if (!Number.isInteger(usedAfter) || usedAfter < 1) return 'Used starts at 1 or more events.'
  if (!Number.isInteger(tatteredAfter) || tatteredAfter <= usedAfter) return 'Tattered starts after the used threshold.'
  return null
}

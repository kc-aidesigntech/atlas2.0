/**
 * Reads and writes for `atlas.card_aging_thresholds`. Every signed-in person
 * reads the rows. Row-Level Security (RLS) accepts an update from a system
 * administrator only.
 */
import {
  DEFAULT_CARD_AGING_THRESHOLDS,
  cardAgingThresholdProblem,
  isWalletCardNumber,
  type CardAgingThreshold,
  type WalletCardNumber
} from '@/features/atlas2026/singlepane/domain/cardAging'
import { hasSupabaseConfig, isSinglePaneSupabaseBootstrapEnabled, supabase } from '@/lib/supabaseClient'

type Row = Record<string, unknown>

const COLUMNS = 'card_number, label, used_after, tattered_after'

function thresholdsTable() {
  if (!hasSupabaseConfig || !supabase || !isSinglePaneSupabaseBootstrapEnabled) return null
  return (supabase as any).schema('atlas').from('card_aging_thresholds')
}

function errorMessage(error: unknown, fallback: string): string {
  const message = (error as { message?: unknown } | null)?.message
  return typeof message === 'string' && message.trim() ? message : fallback
}

function wholeNumber(value: unknown): number | null {
  const parsed = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN
  return Number.isInteger(parsed) ? parsed : null
}

function parseThreshold(row: Row): CardAgingThreshold | null {
  if (!isWalletCardNumber(row.card_number)) return null
  const usedAfter = wholeNumber(row.used_after)
  const tatteredAfter = wholeNumber(row.tattered_after)
  if (usedAfter === null || tatteredAfter === null) return null
  if (cardAgingThresholdProblem(usedAfter, tatteredAfter)) return null
  const fallback = DEFAULT_CARD_AGING_THRESHOLDS[row.card_number]
  const label = typeof row.label === 'string' && row.label.trim() ? row.label.trim() : fallback.label
  return { cardNumber: row.card_number, label, usedAfter, tatteredAfter }
}

export type CardAgingLoad =
  | { source: 'table'; thresholds: Record<WalletCardNumber, CardAgingThreshold> }
  | { source: 'unavailable'; reason: string | null }

/** Reads every card's thresholds. A missing row keeps the built-in numbers. */
export async function loadCardAgingThresholds(): Promise<CardAgingLoad> {
  const table = thresholdsTable()
  if (!table) return { source: 'unavailable', reason: null }
  const { data, error } = await table.select(COLUMNS)
  if (error) return { source: 'unavailable', reason: errorMessage(error, 'The card aging thresholds could not be read.') }
  const thresholds = { ...DEFAULT_CARD_AGING_THRESHOLDS }
  for (const row of (data || []) as Row[]) {
    const threshold = parseThreshold(row)
    if (threshold) thresholds[threshold.cardNumber] = threshold
  }
  return { source: 'table', thresholds }
}

/** Writes one card's two thresholds and returns the stored row. */
export async function saveCardAgingThreshold(threshold: CardAgingThreshold): Promise<CardAgingThreshold> {
  const problem = cardAgingThresholdProblem(threshold.usedAfter, threshold.tatteredAfter)
  if (problem) throw new Error(problem)
  const table = thresholdsTable()
  if (!table) throw new Error('Supabase is not configured.')
  const { data, error } = await table
    .update({ used_after: threshold.usedAfter, tattered_after: threshold.tatteredAfter })
    .eq('card_number', threshold.cardNumber)
    .select(COLUMNS)
  if (error) throw new Error(errorMessage(error, 'The card aging threshold could not be saved.'))
  const stored = ((data || []) as Row[]).map(parseThreshold).find((row): row is CardAgingThreshold => row !== null)
  if (!stored) throw new Error('The threshold was not saved. Only a system administrator can change card aging.')
  return stored
}

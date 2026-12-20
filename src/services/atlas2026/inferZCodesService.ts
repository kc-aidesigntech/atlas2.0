/**
 * Z-code inference client for partner referrals via the authorized Model Context Protocol (MCP)
 * relay. Falls back to deterministic category/note rules when processing is unavailable.
 */
import { callProcessor } from './processorRelay'

const CATEGORY_TO_ZCODE: Record<string, string> = {
  Housing: 'Z59.1',
  Employment: 'Z56.0',
  Transportation: 'Z59.9',
  Food: 'Z59.4',
  Healthcare: 'Z60.8',
  Education: 'Z55.9',
  Childcare: 'Z62.9',
  Legal: 'Z65.3'
}

export interface InferZCodesReferralPayload {
  situationCategories?: string[]
  backgroundNotes?: string
  [key: string]: unknown
}

export interface InferZCodesResult {
  zCodes: string[]
  rationale: string
  model: string
  fallback: boolean
}

function distinctZCodes(values: unknown[]): string[] {
  const codes = new Set<string>()
  for (const value of values) {
    const code = String(value || '').trim().toUpperCase()
    if (/^Z\d{2}(\.\d+)?$/.test(code)) codes.add(code)
  }
  return [...codes]
}

function buildFallbackCodes({
  situationCategories = [],
  backgroundNotes = ''
}: InferZCodesReferralPayload): string[] {
  const seeded: string[] = []
  for (const category of situationCategories) {
    const mapped = CATEGORY_TO_ZCODE[String(category || '').trim()]
    if (mapped) seeded.push(mapped)
  }
  const notes = String(backgroundNotes || '').toLowerCase()
  if (notes.includes('housing') || notes.includes('shelter') || notes.includes('rent')) seeded.push('Z59.1')
  if (notes.includes('job') || notes.includes('work') || notes.includes('employment')) seeded.push('Z56.0')
  if (notes.includes('food') || notes.includes('hunger')) seeded.push('Z59.4')
  if (notes.includes('legal') || notes.includes('court') || notes.includes('probation')) seeded.push('Z65.3')

  const unique = distinctZCodes(seeded)
  if (unique.length >= 2) return unique.slice(0, 2)
  if (unique.length === 1) return [unique[0], 'Z60.8']
  return ['Z59.1', 'Z56.0']
}

export async function inferZCodesForReferral(
  payload: InferZCodesReferralPayload
): Promise<InferZCodesResult> {
  try {
    const data = await callProcessor('infer-zcodes', () => ({
      situationCategories: payload.situationCategories,
      backgroundNotes: payload.backgroundNotes,
      referrerMessage: payload.referrerMessage
    }))
    const normalized = distinctZCodes(Array.isArray(data?.zCodes) ? data.zCodes : [])
    if (normalized.length >= 2) {
      return {
        zCodes: normalized.slice(0, 4),
        rationale: typeof data?.rationale === 'string' ? data.rationale : '',
        model: typeof data?.model === 'string' ? data.model : 'qwen2.5:3b-instruct',
        fallback: false
      }
    }
  } catch { /* The same referral is classified by the local rules below. */ }
  return {
    zCodes: buildFallbackCodes(payload),
    rationale: 'Deterministic fallback from referral categories and notes.',
    model: 'fallback-rules',
    fallback: true
  }
}

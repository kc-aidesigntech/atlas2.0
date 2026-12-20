/**
 * Client for Atlas Scribe draft note generation via the authorized Model Context
 * Protocol (MCP) relay. Produces a Subjective, Objective,
 * Assessment, Plan (SOAP) structured note from an encounter transcript.
 */
import { callProcessor } from './processorRelay'

export interface SoapNoteSections {
  subjective: string
  objective: string
  assessment: string
  plan: string
}

export interface GenerateSoapNoteResult extends SoapNoteSections {
  model: string
  usedFallback: boolean
}

/**
 * Deterministic offline note when MCP/Ollama is unreachable from the browser:
 * preserves the transcript in the Subjective section so the encounter is
 * never lost and the clinician can complete the note manually.
 */
export function buildOfflineSoapNote(transcript: string): GenerateSoapNoteResult {
  const excerpt = transcript.replace(/\s+/g, ' ').trim()
  return {
    subjective: excerpt
      ? `Automatic note generation was unavailable. Raw conversation transcript for manual review: ${excerpt}`
      : 'Automatic note generation was unavailable and no transcript text was captured.',
    objective: 'Not generated. Complete from clinician observation.',
    assessment: 'Not generated. Complete after reviewing the transcript above.',
    plan: 'Not generated. Complete after reviewing the transcript above.',
    model: 'fallback-local-transcript',
    usedFallback: true
  }
}

function readSection(data: Record<string, unknown>, key: keyof SoapNoteSections): string {
  const value = data?.[key]
  return typeof value === 'string' ? value.trim() : ''
}

/**
 * Prefer MCP generation; on any network/contract failure, return the offline
 * transcript-preserving note so the recording session always yields output.
 */
export async function generateSoapNote(
  transcript: string,
  encounterContext?: string,
  expectedUserId?: string
): Promise<GenerateSoapNoteResult> {
  if (!transcript.trim()) return buildOfflineSoapNote(transcript)
  try {
    const data = await callProcessor('generate-soap-note', () => ({
      transcript,
      ...(encounterContext?.trim() ? { encounterContext: encounterContext.trim() } : {})
    }), expectedUserId)
    const sections: SoapNoteSections = {
      subjective: readSection(data, 'subjective'),
      objective: readSection(data, 'objective'),
      assessment: readSection(data, 'assessment'),
      plan: readSection(data, 'plan')
    }
    if (Object.values(sections).some(Boolean)) {
      return {
        ...sections,
        model: typeof data?.model === 'string' ? data.model : '',
        usedFallback: Boolean(data?.fallback)
      }
    }
  } catch { /* The transcript stays in the locally editable fallback. */ }

  return buildOfflineSoapNote(transcript)
}

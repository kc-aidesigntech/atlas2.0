import { brokerQuery, type ProcessorOperation } from '../_shared/processorProtocol.ts'

export async function boundedJson(message: Request | Response, maximum: number): Promise<unknown> {
  if (!message.body || Number(message.headers.get('content-length')) > maximum) throw new RangeError()
  const reader = message.body.getReader()
  const decoder = new TextDecoder()
  let size = 0
  let text = ''
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > maximum) {
        await reader.cancel()
        throw new RangeError()
      }
      text += decoder.decode(value, { stream: true })
    }
    return JSON.parse(text + decoder.decode())
  } finally {
    reader.releaseLock()
  }
}

export function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

const isText = (value: unknown) => typeof value === 'string'
const hasText = (value: unknown) => typeof value === 'string' && value.trim().length > 0
const optionalText = (value: unknown) => value === undefined || isText(value)

const SESSION_FIELDS = [
  'id', 'sessionAtIso', 'supervisionMode', 'sessionDurationMinutes', 'connectFocusedListening',
  'recognizeNotes', 'encourageNotes', 'acknowledgeNotes', 'trainNotes', 'empowerNotes',
  'createActionPlan', 'supervisorSubmission', 'superviseeSubmission'
]

export function processorPayload(operation: ProcessorOperation, body: unknown): unknown | null {
  if (!isObject(body)) return null
  switch (operation) {
    case 'infer-zcodes': {
      const { situationCategories = [], backgroundNotes, referrerMessage } = body
      if (!Array.isArray(situationCategories) || !situationCategories.every(isText) ||
        !optionalText(backgroundNotes) || !optionalText(referrerMessage)) return null
      return { situationCategories, backgroundNotes, referrerMessage }
    }
    case 'summarize-create-session': {
      const { navigatorName, supervisorName, sessions } = body
      if (!isText(navigatorName) || !isText(supervisorName) || !Array.isArray(sessions) ||
        !sessions.length || sessions.length > 10 || !sessions.every(isObject)) return null
      return { navigatorName, supervisorName, sessions: sessions.map((session) =>
        Object.fromEntries(Object.entries(session).filter(([key, value]) => SESSION_FIELDS.includes(key) &&
          ['string', 'number', 'boolean'].includes(typeof value)))) }
    }
    case 'transcribe': {
      const { audioBase64, mimeType, language } = body
      if (!hasText(audioBase64) || typeof mimeType !== 'string' ||
        !/^audio\/(?:webm|mp4|ogg)(?:;[\w=".-]+)*$/i.test(mimeType) || !optionalText(language)) return null
      return { audioBase64, mimeType, language }
    }
    case 'generate-soap-note': {
      const { transcript, encounterContext } = body
      return hasText(transcript) && optionalText(encounterContext) ? { transcript, encounterContext } : null
    }
    case 'alayacare': return brokerQuery(body.endpoint)
    default: { const exhaustive: never = operation; return exhaustive }
  }
}

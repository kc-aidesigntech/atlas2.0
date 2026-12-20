// Only these operation names appear in relay paths; payloads never enter the address.
export const PROCESSOR_PERMISSIONS = {
  'infer-zcodes': 'pickup.claim',
  'summarize-create-session': 'supervision.give',
  'transcribe': 'scribe.process',
  'generate-soap-note': 'scribe.process',
  'alayacare': 'alayacare.read'
} as const

export type ProcessorOperation = keyof typeof PROCESSOR_PERMISSIONS

export function isProcessorOperation(value: string): value is ProcessorOperation {
  return Object.prototype.hasOwnProperty.call(PROCESSOR_PERMISSIONS, value)
}

export function enabledOperation(list: string | undefined, operation: ProcessorOperation): boolean {
  return Boolean(list?.split(',').some((value) => value.trim() === operation))
}

/** Only the broker's existing read resources and filter names cross the relay. */
export function brokerQuery(endpoint: unknown) {
  if (typeof endpoint !== 'string' || endpoint.length > 4096 || /[#\\\s]/.test(endpoint)) return null
  const [resource, query = '', extra] = endpoint.split('?')
  if (extra !== undefined || !/^\/(?:clients(?:\/[\w-]+(?:\/(?:assessments|care_plans|clinical_notes))?)?|assessments\/[\w-]+|forms(?:\/[\w-]+\/submissions)?)$/.test(resource)) return null
  const filters = Object.fromEntries(new URLSearchParams(query))
  const allowed = ['search', 'external_id', 'status', 'offset', 'limit', 'page', 'per_page', 'page_size', 'client_id', 'start_date', 'end_date', 'form_id', 'note_type']
  return Object.keys(filters).every((key) => allowed.includes(key)) ? { resource, filters } : null
}

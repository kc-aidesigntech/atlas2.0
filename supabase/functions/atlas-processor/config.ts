import { enabledOperation, type ProcessorOperation } from '../_shared/processorProtocol.ts'

export type ReadSetting = (key: string) => string | undefined

// Each setting names one exact, encrypted origin. Callers cannot supply a destination.
export function httpsOrigin(value: string | undefined): string | null {
  const raw = value?.trim() || ''
  if (!/^https:\/\/[^/@\\?#\s]+\/?$/i.test(raw)) return null
  try {
    const url = new URL(raw)
    if (!/^(?:[a-z0-9-]+\.)+[a-z][a-z0-9-]*$/i.test(url.hostname) ||
        /\.(?:localhost|local|internal)$/i.test(url.hostname)) return null
    return url.origin
  } catch {
    return null
  }
}

function headerValue(value: string | undefined): string {
  const trimmed = value?.trim() || ''
  return /^[\x21-\x7e]+$/.test(trimmed) ? trimmed : ''
}

// Platform checks may send only a publishable key or a legacy anonymous token.
function publicProjectKey(value: string): string {
  if (/^sb_publishable_[A-Za-z0-9_-]+$/.test(value)) return value
  const parts = value.split('.')
  if (parts.length !== 3 || !parts.every((part) => /^[A-Za-z0-9_-]+$/.test(part))) return ''
  try {
    const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')))
    return payload.role === 'anon' ? value : ''
  } catch {
    return ''
  }
}

export function projectConfig(env: ReadSetting) {
  const origin = httpsOrigin(env('SUPABASE_URL'))
  let key = ''
  try {
    key = publicProjectKey(headerValue(JSON.parse(env('SUPABASE_PUBLISHABLE_KEYS') || '{}').default))
  } catch { /* An invalid key map leaves only the legacy anonymous key available. */ }
  if (!key) key = publicProjectKey(headerValue(env('SUPABASE_ANON_KEY')))
  return origin && key ? { origin, key } : null
}

export function processorConfig(operation: ProcessorOperation, env: ReadSetting) {
  if (!enabledOperation(env('ATLAS_PROCESSOR_OPERATIONS'), operation)) return null
  const broker = operation === 'alayacare'
  const origin = httpsOrigin(env(broker ? 'ATLAS_ALAYACARE_APPROVED_ORIGIN' : 'ATLAS_MCP_APPROVED_ORIGIN'))
  const bearer = headerValue(env(broker ? 'ATLAS_ALAYACARE_BROKER_TOKEN' : 'ATLAS_MCP_BEARER_TOKEN'))
  const tenant = broker ? headerValue(env('ATLAS_ALAYACARE_TENANT_ID')) : ''
  if (!origin || !bearer || (broker && !tenant)) return null
  return { url: `${origin}/${broker ? 'atlas/query' : operation}`, bearer, tenant }
}

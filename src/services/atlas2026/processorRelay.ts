import { supabase, supabaseProject } from '@/lib/supabaseClient'
import { enabledOperation, type ProcessorOperation } from '../../../supabase/functions/_shared/processorProtocol'

export function processorOptedIn(operation: ProcessorOperation): boolean {
  return Boolean(supabase && supabaseProject.url.startsWith('https://') &&
    enabledOperation(import.meta.env.VITE_ATLAS_PROCESSOR_OPERATIONS, operation))
}

async function authorizedRelay(operation: ProcessorOperation, expectedUserId?: string) {
  if (!processorOptedIn(operation) || !supabase) return null
  const { data, error } = await supabase.auth.getSession()
  const session = data?.session
  if (error || !session?.access_token || !session.user?.id || session.user.is_anonymous ||
      (expectedUserId !== undefined && session.user.id !== expectedUserId)) return null
  const url = `${supabaseProject.url}/functions/v1/atlas-processor/${operation}`
  const options: RequestInit = {
    headers: { apikey: supabaseProject.publishableKey, Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
    cache: 'no-store', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer'
  }
  // The probe contains no processor input. A missing function, denial, or invalid reply never releases the body.
  const probe = await fetch(url, { ...options, signal: AbortSignal.timeout(10_000) })
  if (!probe.ok) return null
  const capability = await probe.json()
  return capability?.available === true && capability.operation === operation ? { url, options } : null
}

export async function processorAvailable(operation: ProcessorOperation, expectedUserId?: string): Promise<boolean> {
  try { return Boolean(await authorizedRelay(operation, expectedUserId)) } catch { return false }
}

export async function callProcessor<T = Record<string, unknown>>(
  operation: ProcessorOperation, payload: () => unknown, expectedUserId?: string
): Promise<T> {
  try {
    const relay = await authorizedRelay(operation, expectedUserId)
    if (relay) {
      const response = await fetch(relay.url, {
        ...relay.options, method: 'POST', body: JSON.stringify(await payload()), signal: AbortSignal.timeout(50_000)
      })
      if (response.ok) return await response.json() as T
    }
  } catch { /* Network and contract failures return the same content-free error. */ }
  throw new Error('Processor unavailable or access denied.')
}

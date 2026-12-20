import { isProcessorOperation, PROCESSOR_PERMISSIONS } from '../_shared/processorProtocol.ts'
import { httpsOrigin, processorConfig, projectConfig, type ReadSetting } from './config.ts'
import { boundedJson, isObject, processorPayload } from './payload.ts'

const MAX_NOTE_BYTES = 512 * 1024
const MAX_AUDIO_BYTES = 6 * 1024 * 1024

export async function serveProcessor(request: Request, env: ReadSetting, send: typeof fetch = fetch): Promise<Response> {
  const headers = new Headers({ 'Cache-Control': 'no-store', 'Content-Type': 'application/json', Vary: 'Origin' })
  const reply = (status: number, data?: unknown) =>
    new Response(data === undefined ? null : JSON.stringify(data), { status, headers })
  const origin = request.headers.get('origin')
  if (origin) {
    const allowed = env('ATLAS_PROCESSOR_WEB_ORIGINS')?.split(',').some((item) => httpsOrigin(item) === origin)
    if (!allowed) return reply(403)
    headers.set('Access-Control-Allow-Origin', origin)
    headers.set('Access-Control-Allow-Headers', 'authorization, apikey, content-type')
    headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  }
  if (request.method === 'OPTIONS') return reply(204)
  if (request.method !== 'GET' && request.method !== 'POST') return reply(405)
  const url = new URL(request.url)
  const operation = url.pathname.match(/^(?:\/functions\/v1)?\/atlas-processor\/([a-z-]+)$/)?.[1] || ''
  if (url.search || !isProcessorOperation(operation)) return reply(404)
  const target = processorConfig(operation, env)
  const project = projectConfig(env)
  if (!target || !project) return reply(503)
  const authorization = request.headers.get('authorization') || ''
  if (!/^Bearer [A-Za-z0-9._-]+$/i.test(authorization)) return reply(401)
  const call = (destination: string, init: RequestInit) =>
    send(destination, { ...init, redirect: 'error', cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(45_000) })

  try {
    const callerHeaders = { apikey: project.key, authorization }
    const identity = await call(`${project.origin}/auth/v1/user`, { headers: callerHeaders })
    if (!identity.ok) return reply(401)
    const user = await boundedJson(identity, MAX_NOTE_BYTES)
    if (!isObject(user) || user.role !== 'authenticated' || user.is_anonymous !== false ||
        typeof user.id !== 'string' || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(user.id)) return reply(401)

    const grant = await call(`${project.origin}/rest/v1/rpc/fn_can_use_processor`, {
      method: 'POST',
      headers: { ...callerHeaders, 'Content-Type': 'application/json', 'Content-Profile': 'atlas', 'Accept-Profile': 'atlas' },
      body: JSON.stringify({ target_permission_key: PROCESSOR_PERMISSIONS[operation] })
    })
    if (!grant.ok || await boundedJson(grant, 1024) !== true) return reply(403)
    if (request.method === 'GET') return reply(200, { available: true, operation })

    if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') return reply(415)
    let payload: unknown
    try {
      payload = processorPayload(operation, await boundedJson(request, operation === 'transcribe' ? MAX_AUDIO_BYTES : MAX_NOTE_BYTES))
    } catch (error) {
      return reply(error instanceof RangeError ? 413 : 400)
    }
    if (payload === null) return reply(400)
    const upstreamHeaders: Record<string, string> = { 'Content-Type': 'application/json', Authorization: `Bearer ${target.bearer}` }
    if (operation === 'alayacare') {
      upstreamHeaders['X-Tenant-ID'] = target.tenant
      upstreamHeaders['X-Atlas-User-ID'] = user.id
    }
    const upstream = await call(target.url, { method: 'POST', headers: upstreamHeaders, body: JSON.stringify(payload) })
    if (!upstream.ok) return reply(502)
    const result = await boundedJson(upstream, MAX_AUDIO_BYTES)
    if (operation === 'alayacare') {
      if (!isObject(result) || result.atlasUserId !== user.id || result.tenantId !== target.tenant ||
          !isObject(result.data)) return reply(502)
      return reply(200, result.data)
    }
    return reply(200, result)
  } catch {
    return reply(502)
  }
}

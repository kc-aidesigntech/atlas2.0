type CalendarRead =
  | { name: 'fn_read_calendar_feed'; args: { p_digest: string } }
  | { name: 'fn_read_google_calendar_test'; args: { p_generation: string } }

async function read(
  rpc: CalendarRead, project: string | undefined, secretKeys: string | undefined, legacyKey: string | undefined,
  send: typeof fetch = fetch
): Promise<unknown> {
  const secret = secretKeys ? JSON.parse(secretKeys).default : null
  const key = secret || legacyKey
  if (!project || typeof key !== 'string' || !key) throw new Error('Calendar service not configured')
  const headers = new Headers({
    apikey: key,
    'Content-Type': 'application/json',
    'Content-Profile': 'atlas',
    'Accept-Profile': 'atlas'
  })
  if (!secret) headers.set('Authorization', `Bearer ${key}`)
  const result = await send(`${project.replace(/\/$/, '')}/rest/v1/rpc/${rpc.name}`, {
    method: 'POST', headers, body: JSON.stringify(rpc.args), redirect: 'error',
    signal: rpc.name === 'fn_read_google_calendar_test' ? AbortSignal.timeout(5000) : undefined
  })
  if (!result.ok) throw new Error('Calendar service unavailable')
  if (result.status === 204) return null
  return result.json()
}

export function readCalendarEvents(
  digest: string, project: string | undefined, secretKeys: string | undefined, legacyKey: string | undefined,
  send: typeof fetch = fetch
): Promise<unknown> {
  return read({ name: 'fn_read_calendar_feed', args: { p_digest: digest } }, project, secretKeys, legacyKey, send)
}

export function readGoogleCalendarSample(
  generation: string, project: string | undefined, secretKeys: string | undefined, legacyKey: string | undefined,
  send: typeof fetch = fetch
): Promise<unknown> {
  return read({ name: 'fn_read_google_calendar_test', args: { p_generation: generation } }, project, secretKeys, legacyKey, send)
}

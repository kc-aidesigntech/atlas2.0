import { calendarFilename, calendarPath, digestCalendarToken, renderCalendar } from '../_shared/calendarFeed.ts'
import { googleCalendarTestGeneration } from '../_shared/googleCalendarTest.ts'
import { readGoogleTestCalendar } from './googleTestHandler.ts'

interface FeedOptions {
  behindPlatformGateway: boolean
  readByDigest: (digest: string) => Promise<unknown>
  readGoogleTest?: (generation: string) => Promise<unknown>
}

export async function serveCalendar(request: Request, options: FeedOptions): Promise<Response> {
  const headers = new Headers({
    'Cache-Control': 'private, no-store, max-age=0',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'X-Robots-Tag': 'noindex, nofollow'
  })
  const empty = (status: number) => new Response(null, { status, headers })
  const url = new URL(request.url)
  // Supabase's gateway terminates secure transport before forwarding to the worker.
  const forwarded = options.behindPlatformGateway && request.headers.get('x-forwarded-proto')
  if ((forwarded || url.protocol.slice(0, -1)) !== 'https') return empty(404)
  const generation = googleCalendarTestGeneration(url.pathname)
  if (!generation && url.pathname !== calendarPath && url.pathname !== `/functions/v1${calendarPath}`) return empty(404)
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    headers.set('Allow', 'GET, HEAD')
    return empty(405)
  }
  try {
    let body: string
    if (generation) {
      if (url.search) return empty(404)
      if (!options.readGoogleTest) return empty(503)
      const sample = await readGoogleTestCalendar(generation, options.readGoogleTest)
      if (sample === null) return empty(404)
      body = sample
    } else {
      const keys = url.searchParams.getAll('key')
      if (keys.length !== 1 || !/^[0-9a-f]{64}$/.test(keys[0])) return empty(404)
      const data = await options.readByDigest(await digestCalendarToken(keys[0]))
      if (data === null) return empty(404)
      body = renderCalendar(data)
    }
    headers.set('Content-Type', 'text/calendar; charset=utf-8')
    headers.set('Content-Disposition', `inline; filename="${generation ? 'atlas-test.ics' : calendarFilename}"`)
    return new Response(request.method === 'HEAD' ? null : body, { status: 200, headers })
  } catch {
    // A transient failure never returns an empty calendar that could remove real events.
    return empty(503)
  }
}

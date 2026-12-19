import { serveCalendar } from './handler.ts'
import { readCalendarEvents, readGoogleCalendarSample } from './databaseReader.ts'

function serviceConfig() {
  return [Deno.env.get('SUPABASE_URL'), Deno.env.get('SUPABASE_SECRET_KEYS'), Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')] as const
}

Deno.serve((request) => serveCalendar(request, {
  behindPlatformGateway: Boolean(Deno.env.get('DENO_DEPLOYMENT_ID')),
  readByDigest: (digest) => readCalendarEvents(digest, ...serviceConfig()),
  readGoogleTest: (generation) => readGoogleCalendarSample(generation, ...serviceConfig())
}))

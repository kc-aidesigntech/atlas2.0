#!/usr/bin/env node
/**
 * Verifies Connect, Recognize, Encourage, Acknowledge, Train, and Empower
 * (C.R.E.A.T.E.) generation using a synthetic fixture and a staging user's relay.
 * The script prints only completion status; it never writes to the database.
 */
import { projectOrigin, publicProjectKey } from '../packages/shared/src/supabase/transport.ts'

async function main() {
  const project = projectOrigin(process.env.ATLAS_PILOT_SUPABASE_URL)
  const key = publicProjectKey(process.env.ATLAS_PILOT_PUBLISHABLE_KEY)
  const token = process.env.ATLAS_PILOT_USER_TOKEN?.trim()
  if (!project || !key || !token) return false
  const operation = 'summarize-create-session'
  const url = `${project}/functions/v1/atlas-processor/${operation}`
  const headers = { apikey: key, authorization: `Bearer ${token}`, 'content-type': 'application/json' }
  const options = { headers, redirect: 'error', cache: 'no-store', credentials: 'omit' }
  try {
    const probe = await fetch(url, { ...options, signal: AbortSignal.timeout(10_000) })
    if (!probe.ok) return false
    const capability = await probe.json()
    if (capability?.available !== true || capability.operation !== operation) return false
    const result = await fetch(url, {
      ...options, method: 'POST', signal: AbortSignal.timeout(50_000),
      body: JSON.stringify({
        navigatorName: 'Fixture navigator', supervisorName: 'Fixture supervisor',
        sessions: [{ sessionAtIso: '2026-01-01T00:00:00Z', recognizeNotes: 'Synthetic listening exercise.' }]
      })
    })
    if (!result.ok) return false
    const data = await result.json()
    return typeof data?.reflectionText === 'string' && Boolean(data.reflectionText.trim())
  } catch { return false }
}

const ok = await main()
console.log(ok ? 'Synthetic reflection verified.' : 'Synthetic reflection unavailable. No database changes.')
process.exitCode = ok ? 0 : 2

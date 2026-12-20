#!/usr/bin/env node
/**
 * Exercises the navigator record readers against a mock Data API.
 * The mock records the requested table, Remote Procedure Call (RPC), and filters.
 */
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from '../node_modules/esbuild/lib/main.js'

const root = join(import.meta.dirname, '..')
const calls = []

function query(table) {
  const chain = {
    select(columns) { calls.push({ table, columns }); return chain },
    eq(column, value) { calls.push({ table, eq: [column, value] }); return chain },
    in(column, values) { calls.push({ table, in: [column, values] }); return chain },
    not() { return chain },
    order() { return chain },
    limit() { return chain },
    upsert(payload) { calls.push({ table, upsert: payload }); return chain },
    maybeSingle: async () => ({ data: null, error: null }),
    single: async () => ({
      data: {
        id: '76543210-0000-4000-8000-000000000201',
        navigator_person_id: '76543210-0000-4000-8000-000000000001',
        navigator_name: 'Shared label',
        enrollee_id: '76543210-0000-4000-8000-000000000031',
        enrollee_name: 'Test subject',
        enrollment_id: '76543210-0000-4000-8000-000000000041',
        submitted_at: '2026-12-20T00:00:00Z',
        submitted_by: 'enrollee',
        instrument: 'ips-competency-scale-v1',
        note: 'receipt',
        item_scores: [],
        instrument_item_means: null
      },
      error: null
    }),
    then(resolve) { return Promise.resolve({ data: [], error: null }).then(resolve) }
  }
  return chain
}

const supabase = {
  schema() {
    return {
      from: query,
      rpc(name, args) {
        calls.push({ rpc: name, args })
        const chain = query('rpc')
        if (name === 'fn_current_person_id') {
          chain.then = (resolve) => Promise.resolve({ data: '76543210-0000-4000-8000-000000000001', error: null }).then(resolve)
        }
        if (name === 'fn_submit_navigator_encounter') {
          chain.then = (resolve) => Promise.resolve({ data: '76543210-0000-4000-8000-000000000201', error: null }).then(resolve)
        }
        return chain
      }
    }
  }
}

const work = await mkdtemp(join(tmpdir(), 'atlas-nav-client-'))
const stub = join(work, 'supabase-stub.js')
const entry = join(work, 'entry.js')
const outfile = join(work, 'readers.js')
await writeFile(stub, `
  export const hasSupabaseConfig = true
  export const supabase = globalThis.__navigatorTestClient
`)
await writeFile(entry, `
  export { loadNavigatorIpsccEncounterSubmissions, saveNavigatorIpsccEncounterSubmission } from ${JSON.stringify(join(root, 'src/features/atlas2026/singlepane/data-access/navigatorProfileRepository.ts'))}
  export { loadNavigatorProgramState } from ${JSON.stringify(join(root, 'src/features/atlas2026/singlepane/data-access/programLocalState.ts'))}
  export { loadSponseeFormRecords } from ${JSON.stringify(join(root, 'src/features/atlas2026/singlepane/data-access/walletRepository.ts'))}
`)
globalThis.__navigatorTestClient = supabase

await build({
  entryPoints: [entry],
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile,
  alias: {
    '@': join(root, 'src'),
    '@/lib/supabaseClient': stub
  },
  logLevel: 'silent'
})

const readers = await import(pathToFileURL(outfile))
await readers.loadNavigatorIpsccEncounterSubmissions()
assert.equal(calls.some((call) => call.rpc === 'fn_my_navigator_encounters'), true)
assert.equal(calls.some((call) => call.table === 'navigator_ipscc_encounter_submissions'), false)

calls.length = 0
await readers.saveNavigatorIpsccEncounterSubmission({
  id: 'temp',
  navigatorName: 'Shared label',
  enrolleeId: '76543210-0000-4000-8000-000000000031',
  enrolleeName: 'Test subject',
  enrollmentId: '76543210-0000-4000-8000-000000000041',
  submittedAtIso: '2026-12-20T00:00:00Z',
  submittedBy: 'enrollee',
  itemScores: [4, 3, 2, 1, 5, 4, 3, 2, 1, 5],
  instrument: 'ips-competency-scale-v1',
  note: 'receipt'
})
const submitted = calls.find((call) => call.rpc === 'fn_submit_navigator_encounter')
assert.equal(submitted?.args.target_enrollee, '76543210-0000-4000-8000-000000000031')
assert.equal(submitted?.args && 'navigator_name' in submitted.args, false)

calls.length = 0
await readers.loadSponseeFormRecords(['76543210-0000-4000-8000-000000000010'])
assert.equal(calls.find((call) => call.rpc === 'fn_my_sponsee_form_activity')?.args.person_ids[0],
  '76543210-0000-4000-8000-000000000010')
assert.equal(calls.some((call) => call.table === 'navigator_ips_self_assessments'), false)

const storage = new Map([['atlas2026.singlepane.navigator-program-state.v1', '{"ipsccEncounterSubmissions":[{"note":"stale"}]}']])
globalThis.window = {
  localStorage: {
    getItem: (key) => storage.get(key) ?? null,
    removeItem: (key) => { storage.delete(key) },
    setItem: (key, value) => storage.set(key, value)
  }
}
calls.length = 0
const state = await readers.loadNavigatorProgramState()
assert.equal(storage.has('atlas2026.singlepane.navigator-program-state.v1'), false)
assert.deepEqual(state.ipsccEncounterSubmissions, [])
assert.deepEqual(state.ipsSelfAssessments, [])
assert.equal(state.recordPersonId, '76543210-0000-4000-8000-000000000001')
assert.equal(calls.some((call) => call.table === 'app_config_documents'), false)
assert.equal(calls.some((call) => call.table === 'navigator_personal_program_state'), true)

console.log('PASS navigator record client readers')
await rm(dirname(outfile), { recursive: true, force: true })

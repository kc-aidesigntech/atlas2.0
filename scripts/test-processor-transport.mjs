import assert from 'node:assert/strict'
import { before, test } from 'node:test'
import { build } from 'esbuild'
import { serveProcessor } from '../supabase/functions/atlas-processor/handler.ts'
import { httpsOrigin } from '../supabase/functions/atlas-processor/config.ts'
import { projectOrigin, publicProjectKey } from '../packages/shared/src/supabase/transport.ts'

const project = 'https://project.fixture.invalid'
const web = 'https://atlas.fixture.invalid'
const userId = 'c0000000-0000-4000-8000-000000000001'
const pub = 'sb_publishable_fixture'
const all = 'infer-zcodes,summarize-create-session,transcribe,generate-soap-note,alayacare'
const valid = {
  SUPABASE_URL: project, SUPABASE_PUBLISHABLE_KEYS: JSON.stringify({ default: pub }),
  ATLAS_PROCESSOR_OPERATIONS: all, ATLAS_PROCESSOR_WEB_ORIGINS: web,
  ATLAS_MCP_APPROVED_ORIGIN: 'https://mcp.fixture.invalid', ATLAS_MCP_BEARER_TOKEN: 'mcp-fixture',
  ATLAS_ALAYACARE_APPROVED_ORIGIN: 'https://broker.fixture.invalid',
  ATLAS_ALAYACARE_TENANT_ID: 'tenant-fixture', ATLAS_ALAYACARE_BROKER_TOKEN: 'broker-fixture'
}
const note = 'synthetic local draft'
const referral = { fullName: 'not sent', situationCategories: ['Food', 'Housing'], backgroundNotes: note }
const reflection = { navigatorName: 'Fixture', supervisorName: 'Fixture supervisor', sessions: [
  { sessionAtIso: '2026-01-02', recognizeNotes: note }
] }
const input = new Blob(['fixture audio'], { type: 'audio/webm;codecs=opus' })
const json = (data, status = 200) => Response.json(data, { status })
let api

before(async () => {
  // Bundle the shipped browser services with only the session/project boundary replaced.
  const { outputFiles } = await build({
    bundle: true, write: false, format: 'esm', platform: 'browser',
    stdin: { resolveDir: process.cwd(), contents: `
      export { generateSoapNote } from './src/services/atlas2026/generateSoapNoteService'
      export { generateCreateReflection } from './src/services/atlas2026/createReflectionService'
      export { inferZCodesForReferral } from './src/services/atlas2026/inferZCodesService'
      export { transcribeAudioChunk } from './src/services/atlas2026/transcribeAudioService'
      export { default as Broker } from './src/services/alayacare-client'
      export { admitLead } from './src/features/atlas2026/singlepane/data-access/tierFeatureRepository'
    ` },
    define: { 'import.meta.env.VITE_ATLAS_PROCESSOR_OPERATIONS': 'globalThis.fixtureOps' },
    plugins: [{ name: 'fixture-session', setup(builder) {
      builder.onResolve({ filter: /^@\/lib\/supabaseClient$/ }, () => ({ path: 'session', namespace: 'test' }))
      builder.onLoad({ filter: /.*/, namespace: 'test' }, () => ({ contents: `
        export const supabaseProject = { get url(){return globalThis.fixtureProject}, publishableKey: '${pub}' }
        export const hasSupabaseConfig=true, isSinglePaneSupabaseBootstrapEnabled=true;
        export const supabase = {auth:{getSession:async()=>({data:{session:globalThis.fixtureSession}})},
          schema:()=>({rpc:(name,args)=>globalThis.fixtureRpc(name,args)})}
      ` }))
    } }]
  })
  api = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString('base64')}`)
})

function harness(t, opts = {}) {
  const env = { ...valid, ...opts.settings }
  globalThis.fixtureOps = opts.operations ?? all
  globalThis.fixtureProject = opts.project ?? project
  globalThis.fixtureSession = opts.session === undefined
    ? { access_token: 'fixture.session.token', user: { id: userId } } : opts.session
  const browser = [], upstream = [], auth = [], permissions = []
  async function send(url, init) {
    assert.equal(init.redirect, 'error')
    assert.equal(init.credentials, 'omit')
    const request = new Request(url, init)
    if (url === `${project}/auth/v1/user`) {
      auth.push(request)
      assert.equal(request.headers.get('authorization'), 'Bearer fixture.session.token')
      assert.equal(request.headers.get('apikey'), pub)
      return opts.userReply || json({ role: 'authenticated', id: userId, is_anonymous: false })
    }
    if (url === `${project}/rest/v1/rpc/fn_can_use_processor`) {
      assert.equal(request.headers.get('content-profile'), 'atlas')
      assert.equal(request.headers.get('authorization'), 'Bearer fixture.session.token')
      const { target_permission_key } = await request.json()
      permissions.push(target_permission_key)
      return json(opts.permitted !== false)
    }
    const body = await request.json()
    upstream.push({ url, headers: request.headers, body })
    if (opts.upstreamReply) return opts.upstreamReply()
    switch (new URL(url).pathname) {
      case '/infer-zcodes': return json({ zCodes: ['z59.4', 'Z59.1'], model: 'fixture' })
      case '/summarize-create-session': return json({ reflectionText: 'synthetic reflection', model: 'fixture' })
      case '/transcribe': return json({ text: note, model: 'fixture' })
      case '/generate-soap-note': return json({ subjective: note, model: 'fixture' })
      case '/atlas/query': return json({ atlasUserId: userId, tenantId: 'tenant-fixture', data: { clients: ['fixture'] } })
      default: assert.fail('Unexpected processor route')
    }
  }
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const request = new Request(url, init)
    browser.push({ url, method: request.method, body: await request.clone().text(), headers: request.headers })
    assert.equal(new URL(url).origin, project)
    assert.equal(init.redirect, 'error')
    assert.equal(init.credentials, 'omit')
    assert.equal(request.headers.get('authorization'), 'Bearer fixture.session.token')
    request.headers.set('origin', web)
    if (opts.probeReply && request.method === 'GET') return opts.probeReply()
    return serveProcessor(request, (name) => env[name], send)
  })
  return { browser, upstream, auth, permissions, env, send }
}

test('project configuration: encrypted origins, explicitly local development, public keys only', () => {
  assert.equal(projectOrigin(` ${project}/ `), project)
  for (const bad of ['http://proxy.example', '//a.invalid', 'ftp://host', 'https://user@a.invalid',
    'https://a.invalid?x', 'https://a.invalid/#', 'https://a.invalid/./', 'https://a.invalid\\path']) {
    assert.equal(projectOrigin(bad), '')
    assert.equal(httpsOrigin(bad), null)
  }
  for (const local of ['http://localhost:54321', 'http://127.0.0.1:54321', 'http://[::1]:54321']) {
    assert.equal(projectOrigin(local), '')
    assert.equal(projectOrigin(local, true), local)
  }
  for (const host of ['localhost.example', '10.0.2.2', '127.1', 'sub.localhost']) {
    assert.equal(projectOrigin(`http://${host}`, true), '')
  }
  for (const host of ['localhost', '1.2.3.4', '[::1]', 'local.internal']) assert.equal(httpsOrigin(`https://${host}`), null)
  const jwt = role => `header.${Buffer.from(JSON.stringify({ role })).toString('base64url')}.signature`
  assert.equal(publicProjectKey(jwt('anon')), jwt('anon'))
  assert.equal(publicProjectKey(pub), pub)
  for (const key of [jwt('service_role'), jwt('authenticated'), 'sb_secret_no', 'bad', '']) assert.equal(publicProjectKey(key), '')
})

for (const [label, opts] of [
  ['default', { operations: '' }], ['no user', { session: null }],
  ['anonymous user', { session: { access_token: 'fixture.session.token', user: { id: userId, is_anonymous: true } } }],
  ['cleartext project', { project: 'http://localhost:54321' }]
]) {
  test(`${label}: no fetch or audio read; original local fallbacks remain usable`, async t => {
    const { browser, upstream } = harness(t, opts)
    const blob = new Blob(['fixture'])
    const read = t.mock.method(blob, 'arrayBuffer')
    assert.equal((await api.generateSoapNote(note)).usedFallback, true)
    assert.equal((await api.generateCreateReflection(reflection)).usedFallback, true)
    assert.deepEqual((await api.inferZCodesForReferral(referral)).zCodes, ['Z59.4', 'Z59.1'])
    await assert.rejects(api.transcribeAudioChunk(blob))
    await assert.rejects(new api.Broker().getClient('fixture'))
    assert.equal(read.mock.callCount(), 0)
    assert.equal(browser.length, 0)
    assert.equal(upstream.length, 0)
  })
}

for (const [label, opts] of [
  ['function missing', { probeReply: () => new Response(null, { status: 404 }) }],
  ['generic successful route', { probeReply: () => new Response('<html>ok</html>') }],
  ['wrong operation', { probeReply: () => json({ available: true, operation: 'other' }) }],
  ['no server approval', { settings: { ATLAS_PROCESSOR_OPERATIONS: 'infer-zcodes' } }],
  ['no service credential', { settings: { ATLAS_MCP_BEARER_TOKEN: '' } }],
  ['invalid approved destination', { settings: { ATLAS_MCP_APPROVED_ORIGIN: 'https://user@processor.invalid/path' } }],
  ['not an allowed site', { settings: { ATLAS_PROCESSOR_WEB_ORIGINS: 'https://other.invalid' } }],
  ['no platform key', { settings: { SUPABASE_PUBLISHABLE_KEYS: '' } }],
  ['service platform key', { settings: { SUPABASE_PUBLISHABLE_KEYS: JSON.stringify({ default: 'sb_secret_no' }), SUPABASE_ANON_KEY: `header.${Buffer.from(JSON.stringify({ role: 'service_role' })).toString('base64url')}.signature` } }],
  ['individual permission denied', { permitted: false }],
  ['anonymous identity', { userReply: json({ id: userId, role: 'authenticated', is_anonymous: true }) }],
  ['unverified individual status', { userReply: json({ id: userId, role: 'authenticated' }) }],
  ['invalid user session', { userReply: json({}, 401) }]
]) {
  test(`${label}: no audio or transcript leaves browser`, async t => {
    const { browser, upstream } = harness(t, opts)
    await assert.rejects(api.transcribeAudioChunk(input))
    const result = await api.generateSoapNote(note)
    assert.equal(result.usedFallback, true)
    assert.ok(result.subjective.includes(note))
    assert.deepEqual(browser.map(({ method, body }) => [method, body]), [['GET', ''], ['GET', '']])
    assert.equal(upstream.length, 0)
  })
}

test('a different signed-in account cannot send audio or a transcript under the prior editor', async t => {
  const { browser, upstream } = harness(t)
  const blob = new Blob(['fixture'])
  const read = t.mock.method(blob, 'arrayBuffer')
  const other = 'c0000000-0000-4000-8000-000000000099'
  await assert.rejects(api.transcribeAudioChunk(blob, undefined, other))
  const result = await api.generateSoapNote(note, undefined, other)
  assert.equal(result.usedFallback, true)
  assert.equal(read.mock.callCount(), 0)
  assert.equal(browser.length, 0)
  assert.equal(upstream.length, 0)
})

test('approved browser to relay to fixed service; each payload rechecks its individual permission', async t => {
  const { browser, permissions, upstream } = harness(t)
  assert.equal((await api.inferZCodesForReferral(referral)).fallback, false)
  assert.equal((await api.generateCreateReflection(reflection)).reflectionText, 'synthetic reflection')
  assert.equal((await api.transcribeAudioChunk(input)).text, note)
  assert.equal((await api.generateSoapNote(note)).usedFallback, false)
  assert.deepEqual(await new api.Broker().searchClients('synthetic search'), ['fixture'])
  assert.equal(browser.length, 10)
  assert.ok(browser.every(x => x.url.startsWith(`${project}/functions/v1/atlas-processor/`) && !x.url.includes('?')))
  assert.ok(browser.every(x => !JSON.stringify([...x.headers]).includes('mcp-fixture')))
  assert.ok(!browser[1].body.includes('not sent'))
  assert.deepEqual(permissions, ['pickup.claim', 'pickup.claim', 'supervision.give', 'supervision.give',
    'scribe.process', 'scribe.process', 'scribe.process', 'scribe.process', 'alayacare.read', 'alayacare.read'])
  assert.deepEqual(upstream.map(r => r.url), ['infer-zcodes', 'summarize-create-session', 'transcribe', 'generate-soap-note']
    .map(op => `${valid.ATLAS_MCP_APPROVED_ORIGIN}/${op}`).concat(`${valid.ATLAS_ALAYACARE_APPROVED_ORIGIN}/atlas/query`))
  assert.equal(upstream[0].headers.get('authorization'), 'Bearer mcp-fixture')
  assert.equal(upstream[0].headers.get('apikey'), null)
  assert.equal(upstream[0].body.fullName, undefined)
  assert.equal(upstream[2].body.audioBase64, Buffer.from('fixture audio').toString('base64'))
  const broker = upstream[4]
  assert.equal(broker.headers.get('authorization'), 'Bearer broker-fixture')
  assert.equal(broker.headers.get('x-atlas-user-id'), userId)
  assert.equal(broker.headers.get('x-tenant-id'), 'tenant-fixture')
  assert.deepEqual(broker.body, { resource: '/clients', filters: { search: 'synthetic search' } })
})

for (const mode of ['approved', 'local', 'not scoped', 'failed admission', 'failed write']) {
  test(`lead admission: ${mode} enrichment preserves admission and scopes source and write`, async t => {
    const { browser } = harness(t, { operations: mode === 'approved' ? all : '' })
    const calls = []
    const warnings = t.mock.method(console, 'warn', () => {})
    globalThis.fixtureRpc = async (name, args) => {
      calls.push({ name, args })
      if (name === 'fn_admit_lead') return mode === 'failed admission' ? { error: { message: 'denied' } } : { data: 'admitted-person' }
      if (name === 'fn_admitted_referral_inference') return { data: mode === 'not scoped' ? [] : [{
        enrollment_id: 'scoped-enrollment', situation_categories: ['Food', ' Housing '], background_notes: note
      }] }
      if (name === 'fn_intake_enrollment_inferred_z_codes') return mode === 'failed write' ? { error: { message: note } } : { data: [] }
      assert.fail('Unexpected database call')
    }
    if (mode === 'failed admission') {
      await assert.rejects(api.admitLead('lead'))
      assert.equal(calls.length, 1)
    } else {
      assert.equal(await api.admitLead('lead'), 'admitted-person')
      assert.equal(calls[1].name, 'fn_admitted_referral_inference')
      if (mode === 'not scoped') assert.equal(calls.length, 2)
      else {
        assert.deepEqual(calls[2], { name: 'fn_intake_enrollment_inferred_z_codes', args: {
          p_enrollment_id: 'scoped-enrollment', p_z_codes: ['Z59.4', 'Z59.1'],
          p_source: mode === 'approved' ? 'atlas_referral_processor' : 'atlas_referral_local'
        } })
      }
    }
    assert.equal(browser.length, mode === 'approved' ? 2 : 0)
    assert.equal(warnings.mock.callCount(), mode === 'failed write' ? 1 : 0)
    assert.ok(!JSON.stringify(warnings.mock.calls.map(x => x.arguments)).includes(note))
  })
}

test('direct posts cannot bypass permission, spoof the broker caller, or select a destination', async t => {
  const { env, send, upstream } = harness(t, { permitted: false })
  const post = (path, body, extraHeaders) => serveProcessor(new Request(`${project}/functions/v1/atlas-processor/${path}`, {
    method: 'POST', headers: { authorization: 'Bearer fixture.session.token', 'content-type': 'application/json', ...extraHeaders },
    body: JSON.stringify(body)
  }), k => env[k], send)
  assert.equal((await post('alayacare', { endpoint: '/clients' }, { 'X-Atlas-User-ID': userId })).status, 403)
  assert.equal((await post('generate-soap-note', { transcript: note })).status, 403)
  assert.equal((await post('transcribe', {}, { authorization: '' })).status, 401)
  assert.equal((await post('anything', { url: 'https://unapproved.invalid' })).status, 404)
  assert.equal(upstream.length, 0)
})

test('broker read surface rejects arbitrary paths/credentials and mismatched user scope', async t => {
  const { browser, upstream } = harness(t, { upstreamReply: () => json({ atlasUserId: 'wrong', tenantId: 'tenant-fixture', data: { clients: [note] } }) })
  const broker = new api.Broker()
  await assert.rejects(broker.request('https://unapproved.invalid'))
  await assert.rejects(broker.request('/clients', { headers: { authorization: 'untrusted' } }))
  await assert.rejects(broker.getClient('../forms'))
  assert.equal(browser.length, 0)
  await assert.rejects(broker.getClients(), error => !error.message.includes(note))
  assert.equal(upstream.length, 1)
})

test('redirect and upstream error bodies never reach UI diagnostics', async t => {
  const { upstream } = harness(t, { upstreamReply: () => new Response(note, { status: 307, headers: { Location: 'https://unapproved.invalid' } }) })
  await assert.rejects(new api.Broker().getClients(), error => !error.message.includes(note))
  assert.equal((await api.generateCreateReflection(reflection)).usedFallback, true)
  assert.equal(upstream.length, 2)
})

import assert from 'node:assert/strict'
import { test } from 'node:test'
import ICAL from 'ical.js'
import { googleCalendarTestSummary, googleCalendarTestUrl } from '../supabase/functions/_shared/googleCalendarTest.ts'
import { readGoogleCalendarSample } from '../supabase/functions/personal-calendar/databaseReader.ts'
import { serveCalendar } from '../supabase/functions/personal-calendar/handler.ts'

const generation = 'fa500000-0000-4000-8000-000000000001'
const nextGeneration = 'fa500000-0000-4000-8000-000000000002'
const sample = {
  id: 'fa500000-0000-4000-8000-000000000003', sequence: 1,
  starts_at: '2034-01-03T08:00:00+00:00', ends_at: '2034-01-03T09:00:00+00:00', revised_at: '2034-01-03T07:01:00+00:00',
  label: 'private label', person: 'excluded person', summary: 'extra text\r\nLOCATION:private'
}
const project = 'https://project.example'
const address = googleCalendarTestUrl(project, generation)
const path = `/personal-calendar/google-test/${generation}.ics`

function options(readGoogleTest: (id: string) => Promise<unknown>) {
  return { behindPlatformGateway: false, readGoogleTest, readByDigest: async () => assert.fail('Unexpected personal read') }
}

function parse(body: string) {
  const events = new ICAL.Component(ICAL.parse(body)).getAllSubcomponents('vevent')
  assert.equal(events.length, 1)
  return new ICAL.Event(events[0])
}

test('fixture address is secure, generation-specific, and uses the existing function', () => {
  assert.equal(address, `${project}/functions/v1${path}`)
  assert.equal(googleCalendarTestUrl(`${project}/`, generation), address)
  assert.throws(() => googleCalendarTestUrl('http://project.example', generation))
  assert.throws(() => googleCalendarTestUrl('https://user@project.example', generation))
  assert.throws(() => googleCalendarTestUrl(project, 'bad'))
  assert.notEqual(googleCalendarTestUrl(project, nextGeneration), address)
})

test('exact routes serve one stable sample; revisions keep its identifier and move one hour', async () => {
  let latest = sample
  const reads: string[] = []
  const feed = options(async (id) => { reads.push(id); return latest })
  const get = async (url: string) => {
    const response = await serveCalendar(new Request(url), feed)
    assert.equal(response.status, 200)
    assert.match(response.headers.get('Content-Type')!, /^text\/calendar/)
    assert.match(response.headers.get('Cache-Control')!, /no-store/)
    return response.text()
  }
  const body = await get(address)
  assert.equal(await get(`${project}${path}`), body)
  assert.deepEqual(reads, [generation, generation])
  assert.doesNotMatch(body, /private|excluded|extra text|LOCATION:|DESCRIPTION:|ATTENDEE:|ORGANIZER:|URL:/i)
  assert.ok(!body.includes(generation))
  assert.ok(body.endsWith('END:VCALENDAR\r\n') && !body.replaceAll('\r\n', '').includes('\n'))
  assert.ok(body.split('\r\n').every((line) => Buffer.byteLength(line) <= 75))
  const first = parse(body)
  assert.equal(first.uid, `${sample.id}@google-test.atlas`)
  assert.equal(first.sequence, 1)
  assert.equal(first.summary, googleCalendarTestSummary)
  assert.equal(first.startDate.toICALString(), '20340103T080000Z')
  assert.equal(first.duration.toSeconds(), 3600)
  latest = { ...sample, sequence: 2, starts_at: '2034-01-03T09:00:00Z', ends_at: '2034-01-03T10:00:00Z',
    revised_at: '2034-01-03T07:05:00Z' }
  const revised = parse(await get(address))
  assert.equal(revised.uid, first.uid)
  assert.equal(revised.summary, first.summary)
  assert.equal(revised.sequence, 2)
  assert.equal(revised.startDate.toUnixTime() - first.startDate.toUnixTime(), 3600)
  assert.equal(revised.duration.toSeconds(), 3600)
  const head = await serveCalendar(new Request(address, { method: 'HEAD' }), feed)
  assert.equal(head.status, 200)
  assert.equal(await head.text(), '')
})

test('invalid addresses and methods do not consult either reader', async () => {
  const seen: string[] = []
  const feed = { behindPlatformGateway: false, readGoogleTest: async (id: string) => { seen.push(id); return sample },
    readByDigest: async (digest: string) => { seen.push(digest); return [] } }
  for (const bad of [address.replace(generation, 'not-a-uuid'), address.replace(generation, ''), `${address}/`,
    `${address}?key=${'1'.repeat(64)}`, `${address}?generation=${generation}`, address.replace('.ics', '.json'),
    address.replace('google-test', 'other/google-test'), address.replace(generation, `${generation}%0a`),
    address.replace('/personal-calendar', '/another-function'), address.replace('https://', 'http://')]) {
    const response = await serveCalendar(new Request(bad), feed)
    assert.equal(response.status, 404, bad)
    assert.equal(await response.text(), '')
  }
  const wrongMethod = await serveCalendar(new Request(address, { method: 'POST' }), feed)
  assert.equal(wrongMethod.status, 405)
  assert.equal(wrongMethod.headers.get('Allow'), 'GET, HEAD')
  const forwarded = new Request(address.replace('https:', 'http:'), { headers: { 'x-forwarded-proto': 'https' } })
  assert.equal((await serveCalendar(forwarded, feed)).status, 404)
  assert.deepEqual(seen, [])
  assert.equal((await serveCalendar(forwarded, { ...feed, behindPlatformGateway: true })).status, 200)
  assert.deepEqual(seen, [generation])
})

test('disabled and superseded addresses stay empty while the personal route remains independent', async () => {
  let enabled: string | null = null
  let personalReads = 0
  const fixtureReads: string[] = []
  const feed = { ...options(async (id) => { fixtureReads.push(id); return id === enabled ? sample : null }),
    readByDigest: async () => { personalReads++; return [] } }
  const personalAddress = `${project}/functions/v1/personal-calendar/atlas-shifts.ics?key=${'1'.repeat(64)}`
  const personalResponse = () => serveCalendar(new Request(personalAddress), feed)
  const before = await (await personalResponse()).text()
  for (const state of [null, generation, null, nextGeneration]) {
    enabled = state
    const response = await serveCalendar(new Request(address), feed)
    assert.equal(response.status, enabled === generation ? 200 : 404)
    if (response.status === 404) assert.equal(await response.text(), '')
  }
  assert.equal((await serveCalendar(new Request(googleCalendarTestUrl(project, nextGeneration)), feed)).status, 200)
  assert.equal(await (await personalResponse()).text(), before)
  assert.doesNotMatch(before, /VEVENT|Subscription Test/)
  assert.equal(personalReads, 2)
  assert.deepEqual(fixtureReads, [generation, generation, generation, generation, nextGeneration])
})

test('malformed fixture or unavailable database yields a bodyless error, never a successful empty calendar', async () => {
  for (const data of [[sample], {}, { ...sample, id: 'bad' }, { ...sample, sequence: 0 }, { ...sample, sequence: 1.2 },
    { ...sample, sequence: 2147483648 }, { ...sample, starts_at: 'local time' }, { ...sample, ends_at: sample.starts_at }]) {
    const response = await serveCalendar(new Request(address), options(async () => data))
    assert.equal(response.status, 503)
    assert.equal(await response.text(), '')
  }
  const response = await serveCalendar(new Request(address), options(async () => { throw new Error('internal detail') }))
  assert.equal(response.status, 503)
  assert.equal(await response.text(), '')
})

test('service reads call only the project fixture function, without a personal credential or a Google request', async () => {
  for (const secret of [true, false]) {
    let calls = 0
    const data = await readGoogleCalendarSample(generation, project, secret ? '{"default":"test-secret"}' : undefined,
      'test-legacy', async (input, init) => {
        calls++
        assert.equal(input, `${project}/rest/v1/rpc/fn_read_google_calendar_test`)
        assert.equal(init?.method, 'POST')
        assert.equal(init?.redirect, 'error')
        assert.ok(init?.signal)
        const headers = new Headers(init.headers)
        assert.equal(headers.get('Content-Profile'), 'atlas')
        assert.equal(headers.get('Accept-Profile'), 'atlas')
        assert.equal(headers.get('apikey'), secret ? 'test-secret' : 'test-legacy')
        assert.equal(headers.get('Authorization'), secret ? null : 'Bearer test-legacy')
        assert.deepEqual(JSON.parse(init.body as string), { p_generation: generation })
        return Response.json(sample)
      })
    assert.equal(calls, 1)
    assert.deepEqual(data, sample)
  }
  assert.equal(await readGoogleCalendarSample(generation, project, undefined, 'test', async () =>
    new Response(null, { status: 204 })), null)
  await assert.rejects(readGoogleCalendarSample(generation, project, undefined, 'test', async () =>
    new Response(null, { status: 503 })))
})

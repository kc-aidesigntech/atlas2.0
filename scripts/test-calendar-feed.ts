import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import ICAL from 'ical.js'
import {
  calendarPath, digestCalendarToken, newCalendarToken, privateCalendarUrl, renderCalendar
} from '../supabase/functions/_shared/calendarFeed.ts'
import { serveCalendar } from '../supabase/functions/personal-calendar/handler.ts'
import { readCalendarEvents } from '../supabase/functions/personal-calendar/databaseReader.ts'

const event = {
  id: '16720a1b-ad9a-48ef-be87-33f60889093c', kind: 'warmline', sequence: 4,
  starts_at: '2027-11-07T01:30:00-07:00', ends_at: '2027-11-07T01:30:00-08:00',
  revised_at: '2027-03-14T01:59:59.983-08:00',
  note: 'excluded text', label: 'sensitive label', colleague: 'another person'
}

test('independent iCalendar parser preserves identifier, revision and elapsed time across a clock change', () => {
  const contents = renderCalendar([{ ...event, starts_at: '2027-03-14T01:30:00-08:00', ends_at: '2027-03-14T03:30:00-07:00' }])
  const parsed = new ICAL.Component(ICAL.parse(contents)).getAllSubcomponents('vevent')
  assert.equal(parsed.length, 1)
  const shift = new ICAL.Event(parsed[0])
  assert.equal(shift.uid, `${event.id}@shifts.atlas`)
  assert.equal(shift.summary, 'Warm-line shift')
  assert.equal(shift.sequence, event.sequence)
  assert.equal(shift.duration.toSeconds(), 3600)
})

test('calendar is stable, private and preserves both instants in a repeated local hour', () => {
  const contents = renderCalendar([event])
  assert.equal(contents, renderCalendar([event]))
  assert.match(contents, /DTSTART:20271107T083000Z\r\nDTEND:20271107T093000Z/)
  assert.match(contents, /DTSTAMP:20270314T095959Z\r\nLAST-MODIFIED:20270314T095959Z/)
  assert.match(contents, /SUMMARY:Warm-line shift\r\nCLASS:PRIVATE/)
  assert.doesNotMatch(contents, /another person|excluded text|sensitive label/)
  assert.ok(contents.endsWith('END:VCALENDAR\r\n'))
  assert.ok(!contents.replaceAll('\r\n', '').includes('\n'))
  assert.ok(contents.split('\r\n').every((line) => Buffer.byteLength(line) <= 75))
  const edit = renderCalendar([{ ...event, kind: 'respite', sequence: 5, ends_at: '2027-11-07T03:30:00-08:00' }])
  assert.equal(contents.match(/^UID:.+$/m)?.[0], edit.match(/^UID:.+$/m)?.[0])
  assert.match(edit, /SEQUENCE:5/)
  assert.match(edit, /SUMMARY:Respite shift/)
  assert.throws(() => renderCalendar([{ ...event, starts_at: '2027-11-07T01:30:00' }]))
  assert.throws(() => renderCalendar([{ ...event, kind: 'respite\r\nDESCRIPTION:note' }]))
  assert.throws(() => renderCalendar([{ ...event, id: 'not-a-slot' }]))
  assert.throws(() => renderCalendar([{ ...event, sequence: -1 }]))
  assert.doesNotMatch(renderCalendar([]), /VEVENT/)
})

test('function only exempts the personal feed from gateway identity verification', () => {
  const config = readFileSync(new URL('../supabase/config.toml', import.meta.url), 'utf8')
  assert.deepEqual(config.match(/^\[functions\.[^\]]+\]\s*\nverify_jwt\s*=\s*false/gm),
    ['[functions.personal-calendar]\nverify_jwt = false'])
})

test('subscription links require secure transport and send only a digest to the reader', async () => {
  const token = newCalendarToken()
  assert.notEqual(newCalendarToken(), token)
  const digest = await digestCalendarToken(token)
  assert.match(digest, /^[0-9a-f]{64}$/)
  assert.notEqual(digest, token)
  assert.throws(() => privateCalendarUrl('http://calendar.example', token))
  const url = privateCalendarUrl('https://calendar.example', token)
  assert.equal(new URL(url).pathname, `/functions/v1${calendarPath}`)
  const seen: string[] = []
  const options = { behindPlatformGateway: false, readByDigest: async (value: string) => {
    seen.push(value)
    return value === digest ? [event] : null
  } }
  const response = await serveCalendar(new Request(url), options)
  assert.equal(response.status, 200)
  assert.deepEqual(seen, [digest])
  assert.match(response.headers.get('Content-Type')!, /^text\/calendar/)
  assert.match(response.headers.get('Cache-Control')!, /no-store/)
  assert.equal(await response.text(), renderCalendar([event]))
  assert.ok(!JSON.stringify([...response.headers]).includes(token))
  const head = await serveCalendar(new Request(url, { method: 'HEAD' }), options)
  assert.equal(head.status, 200)
  assert.equal(await head.text(), '')
  const platform = new Request(url.replace('https://', 'http://'), { headers: { 'x-forwarded-proto': 'https' } })
  assert.equal((await serveCalendar(platform, options)).status, 404)
  assert.equal((await serveCalendar(platform, { ...options, behindPlatformGateway: true })).status, 200)
  assert.equal((await serveCalendar(new Request(url.replace('https://', 'http://')), options)).status, 404)
  assert.equal((await serveCalendar(new Request(url, { headers: { 'x-forwarded-proto': 'http' } }),
    { ...options, behindPlatformGateway: true })).status, 404)
})

test('missing, replaced and revoked links get the same response; outages do not clear calendars', async () => {
  const url = privateCalendarUrl('https://calendar.example', newCalendarToken())
  const options = { behindPlatformGateway: false, readByDigest: async () => null }
  for (const address of [url, url.replace(/\?.*/, ''), `${url}&key=extra`, url.replace(calendarPath, '/other')]) {
    const response = await serveCalendar(new Request(address), options)
    assert.equal(response.status, 404)
    assert.equal(await response.text(), '')
  }
  const wrongMethod = await serveCalendar(new Request(url, { method: 'POST' }), options)
  assert.equal(wrongMethod.status, 405)
  assert.equal(wrongMethod.headers.get('Allow'), 'GET, HEAD')
  const unavailable = await serveCalendar(new Request(url), {
    ...options, readByDigest: async () => { throw new Error('internal fixture detail') }
  })
  assert.equal(unavailable.status, 503)
  assert.equal(await unavailable.text(), '')
})

test('database calls use only the calendar reader and support current and legacy server credentials', async () => {
  const project = 'https://database.example'
  const digest = await digestCalendarToken(newCalendarToken())
  for (const useSecret of [true, false]) {
    const data = await readCalendarEvents(digest, project, useSecret ? '{"default":"test-server-key"}' : undefined,
      'test-legacy-key', async (input, init) => {
        assert.equal(input, `${project}/rest/v1/rpc/fn_read_calendar_feed`)
        const headers = new Headers(init.headers)
        assert.equal(headers.get('apikey'), useSecret ? 'test-server-key' : 'test-legacy-key')
        assert.equal(headers.get('Authorization'), useSecret ? null : 'Bearer test-legacy-key')
        assert.equal(headers.get('Content-Profile'), 'atlas')
        assert.equal(init.redirect, 'error')
        assert.deepEqual(JSON.parse(init.body as string), { p_digest: digest })
        return Response.json([])
      })
    assert.deepEqual(data, [])
  }
})

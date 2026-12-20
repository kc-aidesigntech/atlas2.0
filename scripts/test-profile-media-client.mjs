import assert from 'node:assert/strict'
import test from 'node:test'
import { createClient } from '@supabase/supabase-js'
import { downloadProfilePhoto, uploadProfilePhoto } from '../src/features/atlas2026/singlepane/data-access/profileMediaStorage.ts'
import { fetchNavigatorAssignedEnrollees } from '../packages/shared/src/supabase/navigatorApi.ts'

const id = '00000000-0000-4000-8000-000000000051'
const account = { kind: 'account', id }
const enrollee = { kind: 'enrollee', id }
const syntheticFile = new File(['fixture'], 'synthetic-person-identifying-name.png', { type: 'image/png' })
const signal = () => new AbortController().signal
const json = (body, status = 200) => Response.json(body, { status })

function setup(respond) {
  const calls = []
  const client = createClient('https://media-fixture.invalid', 'fixture-key', {
    accessToken: async () => 'synthetic-viewer',
    global: {
      fetch: async (input, init) => {
        const url = new URL(input)
        const headers = new Headers(init.headers)
        assert.equal(url.origin, 'https://media-fixture.invalid')
        assert.equal(headers.get('authorization'), 'Bearer synthetic-viewer')
        assert.doesNotMatch(url.pathname, /\/(?:public|sign)\//)
        calls.push({ url, init, headers })
        return respond(url, init, calls.length)
      }
    }
  })
  return { client, calls }
}

for (const subject of [enrollee, account]) {
  test(`${subject.kind}: current scoped pointer, authenticated bytes, no public address`, async () => {
    const folder = subject.kind === 'account' ? 'accounts' : 'enrollees'
    const { client, calls } = setup((url, init, i) => {
      if (i === 1) {
        assert.equal(url.searchParams.get(subject.kind === 'account' ? 'user_id' : 'enrollee_id'), `eq.${id}`)
        assert.ok(!url.search.includes('public_url'))
        return json([{ storage_path: `${folder}/${id}/legacy data.jpg` }])
      }
      assert.equal(url.pathname, `/storage/v1/object/profile-images/${folder}/${id}/legacy%20data.jpg`)
      assert.equal(init.cache, 'no-store')
      return new Response('fixture', { headers: { 'content-type': 'image/jpeg' } })
    })
    assert.equal(await (await downloadProfilePhoto(client, subject, signal())).text(), 'fixture')
    assert.equal(calls.length, 2)
  })

  test(`${subject.kind}: opaque upload, no original filename in multipart or metadata`, async () => {
    const { client, calls } = setup((url, init, i) => {
      if (i === 1) {
        const prefix = subject.kind === 'account' ? 'accounts' : 'enrollees'
        assert.match(url.pathname, new RegExp(`^/storage/v1/object/profile-images/${prefix}/${id}/[a-f0-9-]{36}\\.png$`))
        assert.equal(init.body.get('cacheControl'), '0')
        assert.notEqual(init.body.get('').name, syntheticFile.name)
        return json({ Key: url.pathname })
      }
      assert.equal(url.pathname, subject.kind === 'account' ? '/rest/v1/account_profile_images' : '/rest/v1/rpc/fn_set_primary_profile_image')
      assert.doesNotMatch(init.body, /https?:|original_filename|public_url|synthetic-person/)
      return new Response(null, { status: 204 })
    })
    assert.equal(await uploadProfilePhoto(client, subject, syntheticFile), undefined)
    assert.equal(calls.length, 2)
  })
}

test('denied, unbound, external and cross-subject pointers cannot fall back to an old address', async () => {
  const responses = [
    () => json({ message: 'denied', code: '42501' }, 403),
    () => json([]),
    () => json([{ public_url: 'https://external.example.test/old.jpg' }]),
    () => json([{ storage_path: '/storage/v1/object/public/profile-images/old.jpg' }]),
    () => json([{ storage_path: 'https://external.example.test/old.jpg' }]),
    () => json([{ storage_path: `accounts/${id}/old.jpg` }]),
    () => json([{ storage_path: `enrollees/${id}/../other.png` }])
  ]
  for (const response of responses) {
    const { client, calls } = setup(response)
    assert.equal(await downloadProfilePhoto(client, enrollee, signal()), null)
    assert.equal(calls.length, 1)
  }
})

test('a failed private download does not trigger a second fetch for a public image', async () => {
  const { client, calls } = setup((_url, _init, i) => i === 1
    ? json([{ storage_path: `enrollees/${id}/old.jpg` }])
    : json({ message: 'not found' }, 404))
  assert.equal(await downloadProfilePhoto(client, enrollee, signal()), null)
  assert.equal(calls.length, 2)
})

test('legacy inline raster is read once from owner-scoped metadata without another request', async () => {
  const { client, calls } = setup(() => json([{ legacy_data_url: 'data:image/png;base64,ZmFrZQ==' }]))
  const image = await downloadProfilePhoto(client, account, signal())
  assert.equal(image.type, 'image/png')
  assert.equal(await image.text(), 'fake')
  assert.equal(calls.length, 1)
})

test('definite rejection removes the new object only; uncertain commit leaves it private', async () => {
  for (const [status, count] of [[403, 3], [503, 2]]) {
    const { client, calls } = setup((_url, _init, i) => i === 2 ? json({ code: 'failed', message: 'rejected' }, status) : json({}))
    await assert.rejects(uploadProfilePhoto(client, enrollee, syntheticFile))
    assert.equal(calls.length, count)
    if (count === 3) {
      assert.equal(calls[2].init.method, 'DELETE')
      assert.deepEqual(JSON.parse(calls[2].init.body).prefixes, [calls[0].url.pathname.split('/profile-images/')[1]])
    }
  }
})

test('the mobile assignment reader omits media on both current and compatibility views', async () => {
  const { client, calls } = setup((url, _init, i) => {
    assert.ok(!url.searchParams.get('select').includes('avatar'))
    return i === 1 ? json({ code: '42501', message: 'use fallback' }, 403) : json([{ enrollee_id: id, avatar_url: 'https://external.example.test/old.jpg' }])
  })
  const [record] = await fetchNavigatorAssignedEnrollees(client)
  assert.equal(record.avatarUrl, null)
  assert.equal(calls.length, 2)
})

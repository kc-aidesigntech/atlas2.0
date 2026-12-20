import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createSessionStorage } from '../apps/mobile/src/lib/sessionStorage.ts'

const key = 'sb-fixture-auth-token'
const large = JSON.stringify({ access_token: 'fixture only', user: '🧭'.repeat(2400) })
function store(values = []) {
  const rows = new Map(values)
  return {
    rows,
    getItem: async k => rows.get(k) ?? null,
    setItem: async (k, v) => { assert.ok(Buffer.byteLength(v) <= 2048); rows.set(k, v) },
    removeItem: async k => { rows.delete(k) }
  }
}

test('first read migrates a large Unicode session to secure storage, removes plaintext, survives restart', async () => {
  const secure = store(), old = store([[key, large], ['unrelated', 'leave intact']])
  const storage = createSessionStorage(secure, old)
  assert.equal(await storage.getItem(key), large)
  assert.deepEqual([...old.rows], [['unrelated', 'leave intact']])
  assert.equal(await createSessionStorage(secure, old).getItem(key), large)
  await storage.removeItem(key)
  assert.equal(secure.rows.size, 0)
  assert.equal(await createSessionStorage(secure, old).getItem(key), null)
})

test('failed migration does not return plaintext or erase the only copy; retry completes', async t => {
  const secure = store(), old = store([[key, large]])
  const storage = createSessionStorage(secure, old)
  const write = t.mock.method(secure, 'setItem', async () => { throw Error('secure storage unavailable') })
  await assert.rejects(storage.getItem(key))
  assert.equal(old.rows.get(key), large)
  write.mock.restore()
  assert.equal(await storage.getItem(key), large)
  assert.equal(old.rows.size, 0)
})

test('interrupted replacement returns last committed session, cleans staged chunks, and honors logout', async () => {
  const secure = store(), old = store()
  const storage = createSessionStorage(secure, old)
  await storage.setItem(key, 'prior value')
  const priorKeys = [...secure.rows.keys()].sort()
  const write = secure.setItem
  let chunkWrites = 0
  secure.setItem = async (k, value) => {
    if (++chunkWrites === 3) throw Error('interrupted')
    await write(k, value)
  }
  await assert.rejects(storage.setItem(key, large))
  secure.setItem = write
  assert.equal(await createSessionStorage(secure, old).getItem(key), 'prior value')
  assert.deepEqual([...secure.rows.keys()].sort(), priorKeys)
  await Promise.all([storage.setItem(key, 'refresh one'), storage.setItem(key, 'refresh two'), storage.removeItem(key)])
  assert.equal(secure.rows.size, 0)
  assert.equal(await storage.getItem(key), null)
})

test('after a failed plaintext deletion the secure version wins; logout cannot reimport a stale token', async t => {
  const secure = store(), old = store([[key, 'legacy']])
  const storage = createSessionStorage(secure, old)
  const deletion = t.mock.method(old, 'removeItem', async () => { throw Error('interrupted') })
  await assert.rejects(storage.setItem(key, 'new session'))
  deletion.mock.restore()
  assert.equal(await createSessionStorage(secure, old).getItem(key), 'new session')
  assert.equal(old.rows.size, 0)
  await storage.removeItem(key)
  assert.equal(await storage.getItem(key), null)
})

interface KeyValueStore {
  getItem(key: string): Promise<string | null>
  setItem(key: string, value: string): Promise<void>
  removeItem(key: string): Promise<void>
}

// Each slot contains a count and chunks small enough for a native keychain item.
export function createSessionStorage(secure: KeyValueStore, legacy: Pick<KeyValueStore, 'getItem' | 'removeItem'>): KeyValueStore {
  let pending: Promise<unknown> = Promise.resolve()
  function serialize<T>(task: () => Promise<T>): Promise<T> {
    const result = pending.then(task, task)
    pending = result.catch(() => {})
    return result
  }
  const root = (key: string) => `atlas.${Array.from(key, ch => ch.codePointAt(0)!.toString(16)).join('-')}`
  async function clearSlot(slot: string) {
    const stored = await secure.getItem(slot)
    if (stored === null) return
    const count = Number(stored)
    if (Number.isSafeInteger(count)) {
      for (let i = 0; i < count; i++) await secure.removeItem(`${slot}.${i}`)
    }
    await secure.removeItem(slot)
  }
  const otherSlot = (current: string | null) => current === 'a' ? 'b' : 'a'

  async function write(key: string, value: string) {
    const base = root(key)
    const current = await secure.getItem(base)
    const next = otherSlot(current)
    const slot = `${base}.${next}`
    await clearSlot(slot)
    const chunks = value.match(/[\s\S]{1,480}/gu) || ['']
    // The count is written first so even an interrupted batch can be erased on retry.
    await secure.setItem(slot, String(chunks.length))
    for (const [i, chunk] of chunks.entries()) await secure.setItem(`${slot}.${i}`, chunk)
    // This single key switches readers only after all replacement chunks exist.
    await secure.setItem(base, next)
    await legacy.removeItem(key)
    if (current) await clearSlot(`${base}.${current}`)
  }

  async function remove(key: string) {
    const base = root(key)
    // Removing the old plaintext first prevents sign-out from reimporting an old token.
    await legacy.removeItem(key)
    await secure.removeItem(base)
    await clearSlot(`${base}.a`)
    await clearSlot(`${base}.b`)
  }

  return {
    getItem: (key) => serialize(async () => {
      const base = root(key)
      const active = await secure.getItem(base)
      if (!active) {
        const old = await legacy.getItem(key)
        if (old !== null) await write(key, old)
        else { await clearSlot(`${base}.a`); await clearSlot(`${base}.b`) }
        return old
      }
      const slot = `${base}.${active}`
      const count = Number(await secure.getItem(slot))
      if ((active !== 'a' && active !== 'b') || !Number.isSafeInteger(count) || count < 1) {
        await remove(key)
        return null
      }
      let value = ''
      for (let i = 0; i < count; i++) {
        const chunk = await secure.getItem(`${slot}.${i}`)
        if (chunk === null) { await remove(key); return null }
        value += chunk
      }
      await legacy.removeItem(key)
      await clearSlot(`${base}.${otherSlot(active)}`)
      return value
    }),
    setItem: (key, value) => serialize(() => write(key, value)),
    removeItem: (key) => serialize(() => remove(key))
  }
}

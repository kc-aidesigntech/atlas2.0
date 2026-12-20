import { captureWorkspaceSession } from '@/auth/workspacePrivacy'

type Session = ReturnType<typeof captureWorkspaceSession>

export function readRemembered<T>(owner: Session, key: string): T | null {
  if (!owner.accountId || owner !== captureWorkspaceSession()) return null
  return (owner.memory.get(key) as T | undefined) ?? null
}

export function writeRemembered<T>(owner: Session, key: string, value: T) {
  if (owner.accountId && owner === captureWorkspaceSession()) owner.memory.set(key, value)
}

export function revisionMapsMatch(previous: Record<string, string> | undefined, next: Record<string, string> | undefined) {
  if (!previous || !next) return false
  const previousIds = Object.keys(previous)
  const nextIds = Object.keys(next)
  if (previousIds.length !== nextIds.length) return false
  return nextIds.every((id) => previous[id] === next[id])
}

export function describeRecordDelta(previous: Record<string, string>, next: Record<string, string>) {
  const changedIds: string[] = []
  const addedIds: string[] = []
  const removedIds: string[] = []
  for (const [id, revision] of Object.entries(next)) {
    if (!(id in previous)) addedIds.push(id)
    else if (previous[id] !== revision) changedIds.push(id)
  }
  for (const id of Object.keys(previous)) {
    if (!(id in next)) removedIds.push(id)
  }
  return { changedIds, addedIds, removedIds }
}

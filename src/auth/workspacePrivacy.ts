import { clearRouteLogMemory } from '@/features/atlas2026/singlepane/data-access/routeLogRepository'

type WorkspaceSession = { accountId: string | null; memory: Map<string, unknown> }
let session: WorkspaceSession = { accountId: null, memory: new Map() }
let initialized = false

const localCopies = [
  'atlas2026.singlepane.account-settings.', 'atlas2026.singlepane.partner-troubleshooting-grants.',
  'atlas2026.singlepane.regulation-tests.', 'atlas2026.singlepane.regulation-review-settings.',
  'atlas2026.singlepane.admin-portal-registry.', 'atlas2026.service-capacity.active-draft.',
  'atlas2026.singlepane.logs.v4', 'atlas2026.singlepane.enrollee-intakes.',
  'atlas2026.singlepane.route-assignments.', 'atlas2026.singlepane.timeline-configs.',
  'atlas2026.singlepane.navigator-program-state.'
]
const sessionCopies = [
  'atlas.remembered.', 'atlas2026.admin.session.selected-', 'atlas2026.singlepane.session.remote-session',
  'atlas2026.singlepane.session.selected-enrollee'
]

function removeCopies(store: 'localStorage' | 'sessionStorage', prefixes: string[]) {
  try {
    const storage = window[store]
    for (let i = storage.length - 1; i >= 0; --i) {
      const key = storage.key(i)
      if (key && prefixes.some((prefix) => key.startsWith(prefix))) storage.removeItem(key)
    }
  } catch {
    // Blocked browser storage is never read as a record source.
  }
}

export function setWorkspaceAccount(accountId: string | null) {
  if (initialized && session.accountId === accountId) return
  const switched = initialized
  initialized = true
  session.memory.clear()
  session = { accountId, memory: new Map() }
  clearRouteLogMemory()
  if (typeof window !== 'undefined') {
    removeCopies('localStorage', localCopies)
    removeCopies('sessionStorage', switched || !accountId
      ? [...sessionCopies, 'atlas2026.admin.session.', 'atlas2026.singlepane.session.', 'atlas2026.surveys.return.']
      : sessionCopies)
  }
}

export function captureWorkspaceSession() {
  return session
}

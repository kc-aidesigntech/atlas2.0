import type { AtlasRole } from '@/features/atlas2026/shared/contracts'
import { normalizeAtlasRoleKey } from '@/features/atlas2026/singlepane/domain/roles'

export const SESSION_ROLE_KEY = 'atlas2026.singlepane.session.role'
export const SESSION_ACTIVE_MENU_KEY = 'atlas2026.singlepane.session.active-menu'

// sessionStorage access can throw (e.g. Safari private mode, storage disabled by policy).
// These helpers swallow those failures so session persistence degrades to in-memory-only
// rather than crashing the workspace; a lost role/menu hint is acceptable, a crash is not.
export function readSessionStorageValue(key: string) {
  if (typeof window === 'undefined' || (key !== SESSION_ROLE_KEY && key !== SESSION_ACTIVE_MENU_KEY)) return null
  try {
    return window.sessionStorage.getItem(key)
  } catch {
    return null
  }
}

export function writeSessionStorageValue(key: string, value: string | null) {
  if (typeof window === 'undefined' || (key !== SESSION_ROLE_KEY && key !== SESSION_ACTIVE_MENU_KEY)) return
  try {
    if (!value) {
      window.sessionStorage.removeItem(key)
      return
    }
    window.sessionStorage.setItem(key, value)
  } catch {}
}

export function readSessionRole(initialRole: AtlasRole) {
  // A stored legacy key from an older session maps onto its tier.
  return normalizeAtlasRoleKey(readSessionStorageValue(SESSION_ROLE_KEY)) || initialRole
}

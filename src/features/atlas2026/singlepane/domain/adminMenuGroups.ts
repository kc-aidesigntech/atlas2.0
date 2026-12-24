/**
 * Coordinator menu groups. The administrator shell unions every role menu into
 * one list; this catalog puts that list into work areas so the bar can render
 * clusters instead of one wide row of unrelated labels.
 */
import { workspaceScreenByMenu } from '@/features/atlas2026/shell/screenRegistry'

export interface AdminMenuGroupDefinition {
  id: string
  label: string
  menus: readonly string[]
}

export interface AdminMenuGroup {
  id: string
  label: string
  menus: string[]
}

/** Hidden behind the admin controls button; they stay on the array for routing. */
const ADMIN_CONTROLS_MENUS = new Set(['system operations', 'governance'])

export const ADMIN_MENU_GROUPS: readonly AdminMenuGroupDefinition[] = [
  {
    id: 'caseload',
    label: 'caseload',
    menus: ['enrollees', 'assigned enrollees', 'requests to enroll', 'leads', 'route planning']
  },
  {
    id: 'practice',
    label: 'practice',
    menus: ['refer', 'referral portal', 'my wallet', 'sponsorships', 'competency cards', 'scribe']
  },
  {
    id: 'shifts',
    label: 'shifts',
    menus: ['warm line', 'respite shifts', 'secondment schedule']
  },
  {
    id: 'supervision',
    label: 'supervision',
    menus: ['assigned navigators', 'navigator assessments', 'team burden', 'cohorts', 'fleet']
  },
  {
    id: 'partners',
    label: 'partners',
    menus: ['my station', 'service capacity', 'partners', 'county commons']
  }
]

function normalizeMenu(menu: string) {
  return menu.trim().toLowerCase()
}

function menuScreenPath(menu: string) {
  const screen = workspaceScreenByMenu(menu)
  if (!screen) return normalizeMenu(menu)
  // refer and referral portal open the same referral screen.
  if (screen.menu === 'refer' || screen.menu === 'referral portal') return 'refer'
  if (screen.menu === 'enrollees' || screen.menu === 'assigned enrollees') return 'enrollees'
  return screen.path
}

function groupOwnsMenu(group: AdminMenuGroupDefinition, menu: string) {
  const normalized = normalizeMenu(menu)
  if (group.menus.includes(normalized)) return true
  const screen = workspaceScreenByMenu(normalized)
  // Match the screen id only. An alias listed in another group must not pull
  // the canonical label across, or `my wallet` would leave practice for caseload.
  return Boolean(screen && group.menus.includes(screen.menu))
}

/**
 * Walks the catalog and returns the administrator menus that belong in each
 * work area. A later label that opens the same screen as an earlier one is
 * dropped from the cluster so refer and referral portal do not both print.
 */
export function groupAdminTopMenus(menus: readonly string[]): AdminMenuGroup[] {
  const remaining = menus.map((menu) => menu.trim()).filter(Boolean)
  const claimed = new Set<string>()
  const groups: AdminMenuGroup[] = []

  for (const definition of ADMIN_MENU_GROUPS) {
    const grouped: string[] = []
    const seenPaths = new Set<string>()
    for (const catalogMenu of definition.menus) {
      const match = remaining.find((menu) => normalizeMenu(menu) === catalogMenu && !claimed.has(normalizeMenu(menu)))
      if (!match) continue
      const path = menuScreenPath(match)
      claimed.add(normalizeMenu(match))
      if (seenPaths.has(path)) continue
      seenPaths.add(path)
      grouped.push(match)
    }
    // Labels that open a catalog screen under another stored name still join
    // the same cluster, unless that screen is already represented.
    for (const menu of remaining) {
      const normalized = normalizeMenu(menu)
      if (claimed.has(normalized) || ADMIN_CONTROLS_MENUS.has(normalized)) continue
      if (!groupOwnsMenu(definition, menu)) continue
      const path = menuScreenPath(menu)
      claimed.add(normalized)
      if (seenPaths.has(path)) continue
      seenPaths.add(path)
      grouped.push(menu)
    }
    if (grouped.length) groups.push({ id: definition.id, label: definition.label, menus: grouped })
  }

  const leftovers = remaining.filter((menu) => {
    const normalized = normalizeMenu(menu)
    return !claimed.has(normalized) && !ADMIN_CONTROLS_MENUS.has(normalized)
  })
  if (leftovers.length) groups.push({ id: 'more', label: 'more', menus: leftovers })
  return groups
}

/**
 * Rebuilds the administrator `topMenus` array in catalog order. Routing still
 * sees every original label, including system operations and governance.
 */
export function orderAdminTopMenus(menus: readonly string[]): string[] {
  const original = menus.map((menu) => menu.trim()).filter(Boolean)
  const ordered: string[] = []
  const seen = new Set<string>()

  const push = (menu: string) => {
    const normalized = normalizeMenu(menu)
    if (!normalized || seen.has(normalized)) return
    seen.add(normalized)
    ordered.push(menu)
  }

  for (const group of groupAdminTopMenus(original)) {
    for (const menu of group.menus) push(menu)
  }
  // Alias labels that share a screen stay on the array so stored paths still resolve.
  for (const menu of original) {
    if (!ADMIN_CONTROLS_MENUS.has(normalizeMenu(menu))) push(menu)
  }
  for (const menu of original) {
    if (ADMIN_CONTROLS_MENUS.has(normalizeMenu(menu))) push(menu)
  }
  return ordered
}

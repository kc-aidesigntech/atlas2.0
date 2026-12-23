import type { AtlasRole } from '@/features/atlas2026/shared/contracts'
import { useSinglePaneWorkspaceState } from '@/features/atlas2026/singlepane/hooks/useSinglePaneWorkspaceState'

/**
 * Workspace session state: identity, menus, permissions, and the records the
 * open screen still reads from the shell. Screen modules own their writes
 * through feature repositories; this hook remains the session composer.
 */
export function useSinglePaneData(initialRole: AtlasRole = 't3a') {
  return useSinglePaneWorkspaceState(initialRole)
}

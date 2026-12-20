import type { AtlasRole } from '@/features/atlas2026/shared/contracts'
import { useSinglePaneWorkspaceState } from '@/features/atlas2026/singlepane/hooks/useSinglePaneWorkspaceState'

export function useSinglePaneData(initialRole: AtlasRole = 't3a') {
  return useSinglePaneWorkspaceState(initialRole)
}

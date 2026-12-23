/**
 * Cross-screen navigation for the workspace. Screens call `openScreen` instead
 * of receiving shell callbacks that set menu state.
 */
import { navigateWorkspace } from '@/features/atlas2026/singlepane/pages/workspaceRoutes'

export const WORKSPACE_OPEN_SCREEN_EVENT = 'atlas-workspace-open-screen'

export interface OpenScreenParams {
  leadId?: string | null
}

let pendingParams: OpenScreenParams = {}

export function readOpenScreenParams(): OpenScreenParams {
  return pendingParams
}

export function consumeOpenScreenParams(): OpenScreenParams {
  const current = pendingParams
  pendingParams = {}
  return current
}

/** Opens a workspace menu and stores optional screen params such as a lead id. */
export function openScreen(menu: string, params: OpenScreenParams = {}) {
  pendingParams = params
  navigateWorkspace(menu)
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(WORKSPACE_OPEN_SCREEN_EVENT, { detail: { menu, params } }))
  }
}

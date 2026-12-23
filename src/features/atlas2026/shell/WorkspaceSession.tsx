/**
 * Workspace session context. The shell loads identity, menus, permissions, and
 * account settings once; screens read this context instead of receiving a
 * shell-built prop bag.
 */
import React, { createContext, useContext, useMemo, useState } from 'react'
import { useSinglePaneData } from '@/features/atlas2026/singlepane/useSinglePaneData'
import { useWorkspaceOverlayRouter } from '@/features/atlas2026/singlepane/shell/useWorkspaceOverlayRouter'
import { openScreen, readOpenScreenParams, WORKSPACE_OPEN_SCREEN_EVENT } from '@/features/atlas2026/shell/openScreen'

type SinglePaneData = ReturnType<typeof useSinglePaneData>
type OverlayRouter = ReturnType<typeof useWorkspaceOverlayRouter<SinglePaneData['partnerStationSpecialties'][number]>>

export interface WorkspaceSessionValue extends SinglePaneData, OverlayRouter {
  focusLeadId: string | null
  setFocusLeadId: (leadId: string | null) => void
  openScreen: typeof openScreen
}

const WorkspaceSessionContext = createContext<WorkspaceSessionValue | null>(null)

export function WorkspaceSessionProvider({ children }: { children: React.ReactNode }) {
  const data = useSinglePaneData()
  const overlays = useWorkspaceOverlayRouter<SinglePaneData['partnerStationSpecialties'][number]>()
  const [focusLeadId, setFocusLeadId] = useState<string | null>(() => readOpenScreenParams().leadId ?? null)

  React.useEffect(() => {
    function syncParams() {
      const params = readOpenScreenParams()
      if (params.leadId !== undefined) setFocusLeadId(params.leadId)
    }
    window.addEventListener(WORKSPACE_OPEN_SCREEN_EVENT, syncParams)
    return () => window.removeEventListener(WORKSPACE_OPEN_SCREEN_EVENT, syncParams)
  }, [])

  const value = useMemo<WorkspaceSessionValue>(
    () => ({
      ...data,
      ...overlays,
      focusLeadId,
      setFocusLeadId,
      openScreen
    }),
    [data, overlays, focusLeadId]
  )

  return <WorkspaceSessionContext.Provider value={value}>{children}</WorkspaceSessionContext.Provider>
}

export function useWorkspaceSession() {
  const value = useContext(WorkspaceSessionContext)
  if (!value) {
    throw new Error('useWorkspaceSession reads the workspace session provider.')
  }
  return value
}

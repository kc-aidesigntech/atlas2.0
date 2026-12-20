import type { ReactNode } from 'react'
import { SP_COLORS } from '@/features/atlas2026/shared/theme'

interface WorkspaceFrameProps {
  navigation: ReactNode
  children: ReactNode
}

export default function WorkspaceFrame({ navigation, children }: WorkspaceFrameProps) {
  return (
    <div
      className="min-h-screen overflow-x-hidden bg-black text-white"
      style={{
        backgroundColor: SP_COLORS.bg,
        color: SP_COLORS.text,
        fontFamily: 'Helvetica, Arial, sans-serif'
      }}
    >
      {navigation}
      <main className="atlas-shell-edge-buffer relative py-[10px]">{children}</main>
    </div>
  )
}

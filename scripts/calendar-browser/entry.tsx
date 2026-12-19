import React from 'react'
import { createRoot } from 'react-dom/client'
import '@/index.css'
import { SupabaseAuthProvider } from '@/auth/SupabaseAuthProvider'
import WorkspaceFrame from '@/features/atlas2026/singlepane/shell/WorkspaceFrame'
import ShiftPlannerNotebook from '@/features/atlas2026/singlepane/components/shiftPlanner/ShiftPlannerNotebook'
import { viewer } from './seed.js'

const scheduler = viewer === 'scheduler'
const eligible = viewer !== 'ineligible'

createRoot(document.querySelector('#root')!).render(
  <SupabaseAuthProvider><WorkspaceFrame navigation={null}>
    <section className="relative mx-auto min-h-[calc(100vh-112px)] w-full rounded-[38px] border bg-black px-[20px] pb-[12px] pt-[14px]" style={{ borderWidth: '2.5px' }}>
      <div className="flex min-h-full flex-col gap-[10px] transition-opacity duration-300 ease-in-out">
        <ShiftPlannerNotebook canTakeRespite={eligible} canTakeWarmline={eligible}
          canSupervise={scheduler} hideMyShifts={scheduler} />
      </div>
    </section>
  </WorkspaceFrame></SupabaseAuthProvider>,
)

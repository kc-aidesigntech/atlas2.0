/**
 * Notebook chrome for the shift planner. This motif is the approved exception
 * under My Wallet: a black spiral page with right-edge tabs. It is not the
 * legal pad.
 */
import React from 'react'
import { usesLightTextOnZCodeColor } from '@atlas/shared'
import { ChevronRight, Check, Clock } from 'lucide-react'
import { SP_COLORS } from '@/features/atlas2026/shared/theme'
import type { PillGlow, ShiftKind, ShiftStatus } from '@/features/atlas2026/singlepane/domain/shiftPlannerRules'
import { statusLabel } from '@/features/atlas2026/singlepane/domain/shiftPlannerRules'

export const PLANNER_PAGE = '#0c0c0c'

export const PLANNER_TABS = [
  { key: 'planner', label: 'planner', color: SP_COLORS.green },
  { key: 'myShifts', label: 'my shifts', color: SP_COLORS.blue },
  { key: 'offers', label: 'offers', color: SP_COLORS.yellow },
  { key: 'priorities', label: 'priorities', color: SP_COLORS.orange }
] as const

export type PlannerTabKey = (typeof PLANNER_TABS)[number]['key']

export function statusColor(status: ShiftStatus): string {
  if (status === 'open') return SP_COLORS.red
  if (status === 'offered') return SP_COLORS.yellow
  return SP_COLORS.green
}

export function SpiralBinding() {
  return (
    <div className="pointer-events-none absolute bottom-6 left-0 top-6 z-20 flex w-8 -translate-x-1/2 flex-col justify-between" aria-hidden>
      {Array.from({ length: 12 }, (_, index) => (
        <span key={index} className="mx-auto block h-4 w-7 rounded-full border-2 border-[#8d939a] bg-[#e6e8eb] shadow-[inset_0_0_0_3px_#0c0c0c]" />
      ))}
    </div>
  )
}

export function PlannerTabList({
  active,
  offerCount,
  onSelect
}: {
  active: PlannerTabKey
  offerCount: number
  onSelect: (key: PlannerTabKey) => void
}) {
  return (
    <div className="flex w-12 shrink-0 flex-col gap-1 pt-14" role="tablist" aria-label="planner sections">
      {PLANNER_TABS.map((tab) => {
        const selected = tab.key === active
        const ink = usesLightTextOnZCodeColor(tab.color) ? SP_COLORS.white : '#1b1b1b'
        return (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onSelect(tab.key)}
            className={`relative rounded-r-xl border border-black/20 py-4 text-[11px] font-bold tracking-wide transition-[width] ${selected ? 'w-12' : 'w-9 opacity-80'}`}
            style={{ backgroundColor: tab.color, color: ink }}
          >
            <span className="block [writing-mode:vertical-rl] rotate-180">{tab.label}</span>
            {tab.key === 'offers' && offerCount > 0 ? (
              <span className="absolute right-1 top-1 rounded-full bg-black px-1 text-[10px] text-white">{offerCount}</span>
            ) : null}
          </button>
        )
      })}
    </div>
  )
}

export function GlowPill({
  glow,
  idleColor,
  children,
  onClick
}: {
  glow: PillGlow
  idleColor: string
  children: React.ReactNode
  onClick: () => void
}) {
  const done = glow === 'done'
  const flash = glow === 'flash'
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-2 rounded-full border-2 px-4 py-1.5 text-sm font-semibold ${flash ? 'shift-planner-flash motion-reduce:animate-none' : ''}`}
      style={{
        borderColor: done || flash ? (done ? SP_COLORS.green : SP_COLORS.red) : idleColor,
        backgroundColor: done ? SP_COLORS.green : 'transparent',
        color: SP_COLORS.white,
        boxShadow: flash ? undefined : 'none'
      }}
    >
      {children}
    </button>
  )
}

export function ShiftRow({
  kind,
  label,
  time,
  status,
  selected,
  onSelect
}: {
  kind: ShiftKind
  label: string
  time: string
  status: ShiftStatus
  selected: boolean
  onSelect: () => void
}) {
  const color = statusColor(status)
  const Icon = status === 'offered' ? Clock : Check
  return (
    <button
      type="button"
      onClick={onSelect}
      className="flex w-full items-center gap-3 rounded-2xl border bg-black/40 px-3 py-3 text-left"
      style={{ borderColor: selected ? SP_COLORS.white : 'rgba(255,255,255,0.08)', borderLeftWidth: 6, borderLeftColor: color }}
    >
      <span className="flex h-9 w-9 items-center justify-center rounded-full border" style={{ borderColor: color, color }}>
        <Icon className="h-4 w-4" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">{label || kind}</span>
        <span className="block text-xs text-white/60">{time}</span>
      </span>
      <span className="rounded-full border px-3 py-1 text-xs font-semibold" style={{ borderColor: color, color }}>
        {statusLabel(status)}
      </span>
      <ChevronRight className="h-4 w-4 text-white/50" aria-hidden />
    </button>
  )
}

export function ActionCard({ icon, label, onClick }: { icon: React.ReactNode; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-[108px] flex-col items-center justify-center gap-2 rounded-2xl border border-white/10 bg-black/30 px-2 py-4 text-center text-sm text-white"
    >
      {icon}
      <span className="max-w-[9rem] leading-tight">{label}</span>
    </button>
  )
}

export const plannerInputClass =
  'w-full rounded-xl border border-white/15 bg-black px-3 py-2 text-sm text-white outline-none placeholder:text-white/35'

export function PlannerField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block text-left text-xs text-white/70">
      {label}
      <div className="mt-1">{children}</div>
    </label>
  )
}

export function PlannerOverlay({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="absolute inset-0 z-30 flex items-start justify-center overflow-y-auto bg-black/75 p-4">
      <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#141414] p-4 text-white">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h3 className="text-base font-semibold">{title}</h3>
          <button type="button" onClick={onClose} className="text-sm text-white/60">
            close
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

export function plannerKeyframes(): string {
  return `@keyframes shift-planner-flash { 0%, 100% { box-shadow: 0 0 0 0 rgba(238,53,46,0.15); } 50% { box-shadow: 0 0 18px 3px rgba(238,53,46,0.9); } } .shift-planner-flash { animation: shift-planner-flash 1.1s ease-in-out infinite; } @media (prefers-reduced-motion: reduce) { .shift-planner-flash { animation: none; } }`
}

/**
 * Notebook chrome for the shift planner. This motif is the approved exception
 * under My Wallet: a black spiral page with right-edge tabs. It is not the
 * legal pad.
 */
import React from 'react'
import { usesLightTextOnZCodeColor } from '@atlas/shared'
import { ChevronRight, Check, Clock } from 'lucide-react'
import spiralSrc from '../../../../../../assets/spiral and hole.png'
import { SP_COLORS } from '@/features/atlas2026/shared/theme'
import type { PillGlow, ShiftKind, ShiftStatus } from '@/features/atlas2026/singlepane/domain/shiftPlannerRules'
import { statusLabel } from '@/features/atlas2026/singlepane/domain/shiftPlannerRules'

export const PLANNER_PAGE = '#0c0c0c'

export const PLANNER_TABS = [
  { key: 'planner', label: 'planner', color: SP_COLORS.green },
  { key: 'calendar', label: 'calendar', color: SP_COLORS.purple },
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

const SPIRAL_INSET = 36
const SPIRAL_SCALE = 0.65
// Nine rings at the standard page height; 1.6 puts that count near 14.
const SPIRAL_COUNT_BOOST = 1.6

export function SpiralBinding() {
  const ref = React.useRef<HTMLDivElement>(null)
  const [layout, setLayout] = React.useState({ count: 0, tile: 64, drawn: 42 })

  React.useLayoutEffect(() => {
    const page = ref.current?.parentElement
    if (!page) return
    const measure = () => {
      const inner = Math.max(0, page.clientHeight - SPIRAL_INSET * 2)
      const tile = Math.round(Math.min(88, Math.max(36, page.clientWidth * 0.14)))
      const fitted = Math.min(tile, inner)
      const base = fitted > 0 ? Math.floor(inner / fitted) : 0
      const count = Math.round(base * SPIRAL_COUNT_BOOST)
      // The drawn size stays at the current scale unless that count would leave the page.
      const drawn = count > 0 ? Math.min(fitted * SPIRAL_SCALE, inner / count) : 0
      page.style.setProperty('--spiral-gutter', `${Math.ceil(drawn * 0.7) + 8}px`)
      setLayout({ count, tile: fitted, drawn })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(page)
    return () => observer.disconnect()
  }, [])

  // Thirty percent of the drawn image hangs past the page edge, so the spiral overlaps that edge.
  const drawn = layout.drawn
  const marginLeft = drawn * -0.3

  return (
    <div
      ref={ref}
      className="pointer-events-none absolute left-0 z-20 flex flex-col justify-between"
      style={{ top: SPIRAL_INSET, bottom: SPIRAL_INSET, width: layout.tile }}
      aria-hidden
    >
      {Array.from({ length: layout.count }, (_, index) => (
        <img
          key={index}
          src={spiralSrc}
          alt=""
          className="block shrink-0"
          style={{ width: drawn, height: drawn, marginLeft }}
        />
      ))}
    </div>
  )
}

export function PlannerTabList({
  bookId,
  active,
  offerCount,
  onSelect,
  hiddenKeys = []
}: {
  bookId: string
  active: PlannerTabKey
  offerCount: number
  onSelect: (key: PlannerTabKey) => void
  /** Tabs left off this list. Coordinators do not get my shifts. */
  hiddenKeys?: readonly PlannerTabKey[]
}) {
  const tabs = PLANNER_TABS.filter((tab) => !hiddenKeys.includes(tab.key))
  return (
    <div className="order-last -ml-2 flex w-10 shrink-0 flex-col items-start pt-8 sm:w-14 sm:pt-16" role="tablist" aria-label="planner sections" aria-orientation="vertical">
      {tabs.map((tab, index) => {
        const selected = tab.key === active
        const ink = usesLightTextOnZCodeColor(tab.color) ? SP_COLORS.white : '#1b1b1b'
        return (
          <button
            key={tab.key}
            type="button"
            role="tab"
            id={`${bookId}-tab-${tab.key}`}
            aria-controls={selected ? `${bookId}-page` : undefined}
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => onSelect(tab.key)}
            onKeyDown={(event) => {
              const next = event.key === 'ArrowDown' ? (index + 1) % tabs.length
                : event.key === 'ArrowUp' ? (index + tabs.length - 1) % tabs.length
                : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : -1
              if (next < 0) return
              event.preventDefault()
              onSelect(tabs[next].key)
              document.getElementById(`${bookId}-tab-${tabs[next].key}`)?.focus()
            }}
            className={`relative rounded-r-[26px] border border-black/15 font-bold tracking-wide ${selected ? 'w-10 py-5 text-base sm:w-14 sm:py-8 sm:text-[18px]' : 'w-8 py-4 text-sm sm:w-11 sm:py-5 sm:text-[16px]'}`}
            style={{
              backgroundColor: tab.color,
              color: ink,
              zIndex: tabs.length - index,
              marginTop: index === 0 ? 0 : -12,
              boxShadow: '0 8px 10px rgba(0,0,0,0.45)'
            }}
          >
            <span className="block [writing-mode:vertical-rl]">{tab.label}</span>
            {tab.key === 'offers' && offerCount > 0 ? (
              <span className="absolute right-1 top-1 rounded-full bg-black px-1.5 text-[12px] text-white">{offerCount}</span>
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
      className={`inline-flex items-center gap-2 rounded-full border-2 px-5 py-2 text-[17px] font-semibold ${flash ? 'shift-planner-flash motion-reduce:animate-none' : ''}`}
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
      className="flex w-full flex-wrap items-center gap-2 rounded-2xl border bg-white/[0.03] p-3 text-left sm:flex-nowrap sm:gap-4 sm:p-4"
      style={{ borderColor: selected ? SP_COLORS.white : 'rgba(255,255,255,0.1)', borderLeftWidth: 8, borderLeftColor: color }}
    >
      <span className="hidden h-12 w-12 shrink-0 items-center justify-center rounded-full border-2 sm:flex" style={{ borderColor: color, color }}>
        <Icon className="h-6 w-6" aria-hidden />
      </span>
      <span className="min-w-0 basis-full break-words sm:flex-1">
        <span className="block text-[22px] font-semibold leading-tight">{label || kind}</span>
        <span className="mt-0.5 block text-[16px] text-white/65">{time}</span>
      </span>
      <span className="rounded-full border-2 px-4 py-1.5 text-[16px] font-semibold" style={{ borderColor: color, color }}>
        {statusLabel(status)}
      </span>
      <ChevronRight className="h-6 w-6 text-white/55" aria-hidden />
    </button>
  )
}

export function ActionCard({ icon, label, onClick }: { icon: React.ReactNode; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-[148px] flex-col items-center justify-center gap-3 rounded-[22px] border border-white/15 bg-white/[0.03] px-3 py-5 text-center text-[18px] leading-tight text-white"
    >
      {icon}
      <span className="max-w-[12rem] leading-tight">{label}</span>
    </button>
  )
}

export const plannerInputClass =
  'w-full rounded-xl border border-white/15 bg-black px-3 py-2.5 text-base text-white outline-none placeholder:text-white/40'

export function PlannerField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block min-w-0 text-left text-xs text-white/70">
      {label}
      <div className="mt-1">{children}</div>
    </label>
  )
}

export function PlannerOverlay({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="absolute inset-0 z-30 flex items-start justify-center overflow-y-auto bg-black/75 p-1 sm:p-4">
      <div className="w-full min-w-0 max-w-md rounded-2xl border border-white/15 bg-[#141414] p-2 text-white sm:p-4">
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

/**
 * Admin planner chrome: tabs, clickable cards, a card page, and a small
 * information control. Descriptions stay behind the information control.
 */
import React, { useEffect, useId, useRef, useState } from 'react'
import { ChevronLeft } from 'lucide-react'
import type { AdminCardDefinition, AdminTabDefinition, AdminTabId } from './adminDataControlPanelModel'

export function AdminInfoButton({ label, text }: { label: string; text: string }) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLSpanElement | null>(null)
  const noteId = useId()

  useEffect(() => {
    if (!open) return
    function closeOnOutside(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false)
    }
    // A click outside the control or Escape closes the note.
    document.addEventListener('mousedown', closeOnOutside)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('mousedown', closeOnOutside)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [open])

  return (
    <span ref={rootRef} className="relative inline-flex shrink-0">
      <button
        type="button"
        aria-label={`About ${label}`}
        aria-expanded={open}
        aria-controls={open ? noteId : undefined}
        onClick={(event) => {
          // The card behind this control must not open when the note is requested.
          event.preventDefault()
          event.stopPropagation()
          setOpen((current) => !current)
        }}
        className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-white/25 text-[11px] font-semibold leading-none text-white/70 hover:border-white/50 hover:text-white"
      >
        i
      </button>
      {open ? (
        <span
          id={noteId}
          role="note"
          className="absolute right-0 top-8 z-30 rounded-[12px] border border-white/15 bg-[#141414] px-3 py-2 text-left text-[12px] leading-relaxed text-white/80 shadow-[0_12px_32px_rgba(0,0,0,0.45)]"
          style={{ width: 288, maxWidth: '70vw' }}
        >
          {text}
        </span>
      ) : null}
    </span>
  )
}

export function AdminTabList({
  tabs,
  active,
  onSelect
}: {
  tabs: readonly AdminTabDefinition[]
  active: AdminTabId
  onSelect: (tab: AdminTabId) => void
}) {
  return (
    <div className="flex flex-wrap gap-1 border-b border-white/10 pb-3" role="tablist" aria-label="admin sections">
      {tabs.map((tab, index) => {
        const selected = tab.id === active
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={`admin-tab-${tab.id}`}
            aria-selected={selected}
            aria-current={selected ? 'page' : undefined}
            tabIndex={selected ? 0 : -1}
            onClick={() => onSelect(tab.id)}
            onKeyDown={(event) => {
              const next = event.key === 'ArrowRight' ? (index + 1) % tabs.length
                : event.key === 'ArrowLeft' ? (index + tabs.length - 1) % tabs.length
                : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : -1
              if (next < 0) return
              event.preventDefault()
              onSelect(tabs[next].id)
              document.getElementById(`admin-tab-${tabs[next].id}`)?.focus()
            }}
            className="rounded-[10px] px-3 py-2 text-[14px] font-medium"
            style={{
              backgroundColor: selected ? '#ffffff' : 'transparent',
              color: selected ? '#000000' : '#ffffff'
            }}
          >
            {tab.label}
          </button>
        )
      })}
    </div>
  )
}

export function AdminCardIndex({
  cards,
  counts,
  onSelect
}: {
  cards: readonly AdminCardDefinition[]
  counts?: Partial<Record<string, number>>
  onSelect: (cardId: AdminCardDefinition['id']) => void
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {cards.map((card) => {
        const count = counts?.[card.id]
        return (
          <div
            key={card.id}
            className="relative flex min-h-[132px] flex-col rounded-[22px] border border-white/12 bg-white/[0.03] hover:border-white/30 hover:bg-white/[0.05]"
          >
            <button
              type="button"
              onClick={() => onSelect(card.id)}
              className="flex min-h-[132px] flex-1 flex-col items-start px-5 py-4 text-left"
            >
              <span className="pr-8 text-[18px] font-medium text-white">{card.label}</span>
              {typeof count === 'number' ? (
                <span className="mt-auto pt-6 text-[28px] font-semibold leading-none text-white">{count}</span>
              ) : null}
            </button>
            <span className="absolute right-4 top-4">
              <AdminInfoButton label={card.label} text={card.info} />
            </span>
          </div>
        )
      })}
    </div>
  )
}

export function AdminCardPage({
  tabLabel,
  title,
  info,
  onBack,
  children
}: {
  tabLabel: string
  title: string
  info: string
  onBack: () => void
  children: React.ReactNode
}) {
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1 text-[13px] text-white/60 hover:text-white"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden />
          {tabLabel}
        </button>
        <div className="flex min-w-0 items-center gap-2">
          <h2 className="text-[22px] font-medium text-white">{title}</h2>
          <AdminInfoButton label={title} text={info} />
        </div>
      </div>
      {children}
    </div>
  )
}

export function AdminSettingRow({
  label,
  info,
  children
}: {
  label: string
  info?: string
  children: React.ReactNode
}) {
  return (
    <div className="grid gap-2 border-b border-white/10 py-3 last:border-b-0 sm:grid-cols-[minmax(0,220px)_minmax(0,1fr)] sm:items-center">
      <div className="flex items-center gap-2 text-[13px] text-white/70">
        <span>{label}</span>
        {info ? <AdminInfoButton label={label} text={info} /> : null}
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  )
}

export function AdminQuietAction({
  children,
  onClick,
  disabled,
  tone = 'default'
}: {
  children: React.ReactNode
  onClick: () => void | Promise<void>
  disabled?: boolean
  tone?: 'default' | 'danger' | 'accent'
}) {
  const color = tone === 'danger' ? '#ff5c5c' : tone === 'accent' ? '#fcc01a' : '#ffffff'
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="text-[13px] font-medium disabled:opacity-50"
      style={{ color }}
    >
      {children}
    </button>
  )
}

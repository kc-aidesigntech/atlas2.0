import React from 'react'
import { AtlasInsetCard } from '@/features/atlas2026/components/AtlasPrimitives'
import { SP_COLORS } from '@/features/atlas2026/shared/theme'
import { AdminCardIndex, AdminCardPage, AdminTabList } from './AdminPlannerChrome'
import {
  adminCardsForTab,
  adminTabsForViewer,
  type AdminCardDefinition,
  type AdminCardId,
  type AdminTabId
} from './adminDataControlPanelModel'

interface AdminDataControlPanelFrameProps {
  canManageSystemSettings: boolean
  activeTab: AdminTabId
  onSelectTab: (tab: AdminTabId) => void
  activeCard: AdminCardDefinition | null
  onSelectCard: (cardId: AdminCardId) => void
  onBackToCards: () => void
  cardCounts: Partial<Record<AdminCardId, number>>
  portalMessage: string | null
  registryError: string | null
  isSavingRegistry: boolean
  children: React.ReactNode
}

export default function AdminDataControlPanelFrame({
  canManageSystemSettings,
  activeTab,
  onSelectTab,
  activeCard,
  onSelectCard,
  onBackToCards,
  cardCounts,
  portalMessage,
  registryError,
  isSavingRegistry,
  children
}: AdminDataControlPanelFrameProps) {
  const tabs = adminTabsForViewer(canManageSystemSettings)
  const cards = adminCardsForTab(activeTab, canManageSystemSettings)
  const tabLabel = tabs.find((tab) => tab.id === activeTab)?.label || 'Admin'

  return (
    <section
      className="atlas-surface-panel h-full w-full rounded-[28px] bg-[var(--surface-panel-soft)] px-5 py-5 text-white md:px-6"
      aria-label="admin"
    >
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-3">
        <h1 className="text-[22px] font-medium">Admin</h1>
        <small className="text-[12px] text-white/50">{isSavingRegistry ? 'Saving' : 'Saved'}</small>
      </div>
      <AdminTabList tabs={tabs} active={activeTab} onSelect={onSelectTab} />
      <div
        className="pt-5"
        role="tabpanel"
        aria-labelledby={`admin-tab-${activeTab}`}
      >
        {activeCard ? (
          <AdminCardPage tabLabel={tabLabel} title={activeCard.label} info={activeCard.info} onBack={onBackToCards}>
            {children}
          </AdminCardPage>
        ) : (
          <AdminCardIndex cards={cards} counts={cardCounts} onSelect={onSelectCard} />
        )}
      </div>
      {portalMessage ? (
        <AtlasInsetCard className="mt-5 rounded-[18px] border-[rgba(69,191,85,0.45)] bg-[rgba(69,191,85,0.08)] px-4 py-3">
          <div className="text-[13px] text-white">{portalMessage}</div>
        </AtlasInsetCard>
      ) : null}
      {registryError ? (
        <AtlasInsetCard className="mt-5 rounded-[18px] border-[rgba(255,92,92,0.4)] bg-[rgba(255,92,92,0.08)] px-4 py-3">
          <small className="text-[12px] font-semibold uppercase tracking-[0.12em]" style={{ color: SP_COLORS.red }}>
            Could not save
          </small>
          <div className="mt-1 text-[13px] text-white">{registryError}</div>
        </AtlasInsetCard>
      ) : null}
    </section>
  )
}

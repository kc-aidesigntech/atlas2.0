import React from 'react'
import { AtlasPanel } from '@/features/atlas2026/components/AtlasPrimitives'
import ProfileNavigationCard from '@/features/atlas2026/singlepane/components/ProfileNavigationCard'
import WalletColumnHeading from './WalletColumnHeading'

/** One card in column 1: the words and artwork `ProfileNavigationCard` prints, and the id its press reports. */
export interface WalletCard {
  id: string
  title: string
  subtitle: string
  actionLabel: string
  variant: 'green' | 'blue'
  illustration: 'feedback' | 'reflection' | 'create'
  /** The aging face for a numbered card. */
  faceSrc?: string
}

interface WalletCardsColumnProps {
  cards: WalletCard[]
  onOpenCard: (cardId: string) => void
}

// ProfileNavigationCard is 248px tall. gap-5 is 20px. The list window is three cards.
const CARD_HEIGHT_PX = 248
const CARD_GAP_PX = 20
const VISIBLE_CARDS = 3
const LIST_PADDING_PX = 8
const cardListMaxHeight = VISIBLE_CARDS * CARD_HEIGHT_PX + (VISIBLE_CARDS - 1) * CARD_GAP_PX + LIST_PADDING_PX

/** Column 1 of My Wallet: the cards, top to bottom. Three cards stay in view; the rest scroll. A press reports the card id. */
export default function WalletCardsColumn({ cards, onOpenCard }: WalletCardsColumnProps) {
  return (
    <AtlasPanel className="h-full" contentClassName="flex flex-col gap-5">
      <WalletColumnHeading sequenceNumber={1} title="load your cards" />
      <div className="flex flex-col gap-5 overflow-y-auto py-1 pr-1" style={{ maxHeight: cardListMaxHeight }}>
        {cards.map((card, index) => (
          <div key={card.id} className="w-full max-w-[400px] shrink-0" data-wallet-card={card.id}>
            <ProfileNavigationCard
              sequenceNumber={index + 1}
              title={card.title}
              subtitle={card.subtitle}
              actionLabel={card.actionLabel}
              variant={card.variant}
              illustration={card.illustration}
              faceSrc={card.faceSrc}
              onClick={() => onOpenCard(card.id)}
            />
          </div>
        ))}
      </div>
    </AtlasPanel>
  )
}

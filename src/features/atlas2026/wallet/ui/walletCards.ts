import { ACTIVE_NAVIGATOR_PROFILE_CARDS, type NavigatorProfileOverlayKey } from '../navigatorProfile/model'
import type { WalletCard } from './WalletCardsColumn'

/** The overlay one My Wallet card opens. `enrolleeId` preselects that person on the Intentional Peer Support Core Competencies (IPSCC) form. */
export type WalletCardTarget = { kind: 'navigator'; overlayId: NavigatorProfileOverlayKey; enrolleeId?: string }

export interface WalletCardEntry {
  card: WalletCard
  target: WalletCardTarget
}

/** The three cards every wallet prints: the enrollee survey, the self-reflection, and the supervisor session. */
export const NAVIGATOR_WALLET_CARD_ENTRIES: WalletCardEntry[] = ACTIVE_NAVIGATOR_PROFILE_CARDS.map((row) => ({
  card: {
    id: row.overlayId,
    title: row.cardTitle,
    subtitle: row.cardSubtitle,
    actionLabel: row.actionLabel,
    variant: row.variant,
    illustration: row.illustration
  },
  target: { kind: 'navigator', overlayId: row.overlayId }
}))

import nav001New from '@/features/atlas2026/singlepane/assets/navigation-cards/aging/nav-001-new.png'
import nav001Used from '@/features/atlas2026/singlepane/assets/navigation-cards/aging/nav-001-used.png'
import nav001Tattered from '@/features/atlas2026/singlepane/assets/navigation-cards/aging/nav-001-tattered.png'
import nav002New from '@/features/atlas2026/singlepane/assets/navigation-cards/aging/nav-002-new.png'
import nav002Used from '@/features/atlas2026/singlepane/assets/navigation-cards/aging/nav-002-used.png'
import nav002Tattered from '@/features/atlas2026/singlepane/assets/navigation-cards/aging/nav-002-tattered.png'
import nav003New from '@/features/atlas2026/singlepane/assets/navigation-cards/aging/nav-003-new.png'
import nav003Used from '@/features/atlas2026/singlepane/assets/navigation-cards/aging/nav-003-used.png'
import nav003Tattered from '@/features/atlas2026/singlepane/assets/navigation-cards/aging/nav-003-tattered.png'
import type { CardAgeStage, WalletCardNumber } from '@/features/atlas2026/singlepane/domain/cardAging'

const FACES: Record<WalletCardNumber, Record<CardAgeStage, string>> = {
  'nav-001': { new: nav001New, used: nav001Used, tattered: nav001Tattered },
  'nav-002': { new: nav002New, used: nav002Used, tattered: nav002Tattered },
  'nav-003': { new: nav003New, used: nav003Used, tattered: nav003Tattered }
}

/** The printed face for a card number at one aging stage. */
export function cardAgingFace(cardNumber: WalletCardNumber, stage: CardAgeStage): string {
  return FACES[cardNumber][stage]
}

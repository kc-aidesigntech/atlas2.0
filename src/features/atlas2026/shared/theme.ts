import { ATLAS_SINGLEPANE_COLORS } from '@atlas/shared'
import type { TierKey } from './tiers'

// Theme adapter for single-pane screens.
// Re-exporting shared tokens here keeps imports stable if local overrides are added later.
export const SP_COLORS = ATLAS_SINGLEPANE_COLORS

// Position fills follow assets/color-coding-of-positions.png; the black circle has a visible edge on the wallet.
export const TIER_BADGE_COLORS = {
  t1: { fill: SP_COLORS.white, textColor: SP_COLORS.bg },
  t2: { fill: '#ffc75b', textColor: SP_COLORS.bg },
  t2b: { fill: '#f04e3a', textColor: SP_COLORS.bg },
  t3: { fill: '#358157', textColor: SP_COLORS.white },
  t3a: { fill: '#154579', textColor: SP_COLORS.white },
  t4: { fill: '#4c487a', textColor: SP_COLORS.white },
  t4plus: { fill: SP_COLORS.bg, textColor: SP_COLORS.white, borderColor: SP_COLORS.steel }
} as const satisfies Record<TierKey, { fill: string; textColor: string; borderColor?: string }>

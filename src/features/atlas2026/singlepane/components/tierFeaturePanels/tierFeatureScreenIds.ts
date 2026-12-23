/**
 * The `activeMenu` screen ids that `TierFeatureScreen` renders. The list lives
 * on the workspace screen registry so the shell can test a menu id without
 * statically importing the lazily loaded panel chunk.
 */
export {
  TIER_FEATURE_SCREEN_IDS,
  isTierFeatureScreenId,
  type TierFeatureScreenId
} from '@/features/atlas2026/shell/screenRegistry'

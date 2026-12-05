/**
 * The people the viewer sponsors, as the My Wallet sponsees tab lists them.
 * Nothing here reads the network.
 */
import type { TierStanding } from '@/features/atlas2026/shared/tiers'
import type { WalletTask } from './walletTasks'

export interface WalletSponsee {
  personId: string
  name: string
  /** When the active sponsorship began; null when the row carries no start time. */
  sponsoredSinceIso: string | null
  /** The sponsee's row in `atlas.people_tiers`; null when they hold none or it was not read. */
  standing: TierStanding | null
  /** The sponsee's form tasks that are due now. Empty when none is due and when `recordsRead` is false. */
  tasks: WalletTask[]
  /** False when the sponsee's saved form records were not read, so `tasks` says nothing about what is due. */
  recordsRead: boolean
}

/** The words a sponsee's row prints after the name: how many of their forms are due. */
export function sponseeDueLabel(sponsee: WalletSponsee): string {
  if (!sponsee.recordsRead) return 'records not read'
  if (!sponsee.tasks.length) return 'nothing due'
  return `${sponsee.tasks.length} due`
}

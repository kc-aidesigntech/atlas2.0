import { useEffect, useMemo, useState } from 'react'
import { tierHasDefaultPermission, type TierStanding } from '@/features/atlas2026/shared/tiers'
import { loadPersonTierRecords } from '@/features/atlas2026/singlepane/data-access/tierRepository'
import {
  loadSponseeFormRecords,
  type SponseeFormRecords,
  type WalletSponsorship
} from '@/features/atlas2026/singlepane/data-access/walletRepository'
import type { FormSchedules } from '@/features/atlas2026/singlepane/domain/formSchedule'
import type { WalletSponsee } from '@/features/atlas2026/singlepane/domain/walletSponsees'
import { buildSponseeTasks } from '@/features/atlas2026/singlepane/domain/walletTaskBuilder'

interface UseWalletSponseesInput {
  /** `fn_wallet_overview.sponsorships_given`: every sponsorship the viewer gave, active or ended. */
  sponsorships: WalletSponsorship[]
  schedules: FormSchedules
  now: Date
}

interface SponseeReads {
  /** The sponsee ids and names the reads were made for. */
  key: string
  standings: Map<string, TierStanding>
  records: SponseeFormRecords[] | null
}

/**
 * The people the viewer sponsors now, one entry per person with an active
 * sponsorship. For each it reads the tier row and the saved self-reflections
 * and supervisor session completion times by person id, then builds the form tasks that
 * are due for them. The list is returned at once with no tier and
 * `recordsRead` false, and filled in when the reads answer.
 */
export function useWalletSponsees({ sponsorships, schedules, now }: UseWalletSponseesInput): WalletSponsee[] {
  const [reads, setReads] = useState<SponseeReads | null>(null)

  // One row per sponsored person: the first active sponsorship in the list, which the Remote Procedure Call (RPC)
  // `fn_wallet_overview` orders latest first.
  const active = useMemo(() => {
    const byPerson = new Map<string, WalletSponsorship>()
    for (const sponsorship of sponsorships) {
      if (sponsorship.status === 'active' && sponsorship.personId && !byPerson.has(sponsorship.personId)) {
        byPerson.set(sponsorship.personId, sponsorship)
      }
    }
    return Array.from(byPerson.values())
  }, [sponsorships])
  const readKey = active.map((sponsorship) => `${sponsorship.personId}:${sponsorship.displayName}`).join('|')

  useEffect(() => {
    if (!active.length) return undefined
    let isMounted = true
    void Promise.all([
      loadPersonTierRecords(active.map((sponsorship) => sponsorship.personId)),
      loadSponseeFormRecords(active.map((sponsorship) => sponsorship.personId))
    ]).then(([tierRecords, records]) => {
      if (!isMounted) return
      setReads({
        key: readKey,
        standings: new Map(
          tierRecords.map((record) => [
            record.personId,
            {
              tierKey: record.tierKey,
              tierStatus: record.tierStatus,
              isLucidEmployee: record.isLucidEmployee,
              designations: record.designations
            }
          ])
        ),
        records
      })
    })
    return () => {
      isMounted = false
    }
  }, [active, readKey])

  return useMemo(() => {
    // Reads made for an earlier list of sponsees are not applied to this one.
    const current = reads && reads.key === readKey ? reads : null
    return active.map((sponsorship): WalletSponsee => {
      const standing = current?.standings.get(sponsorship.personId) ?? null
      const records = current?.records?.find((row) => row.personId === sponsorship.personId) ?? null
      const name = sponsorship.displayName
      return {
        personId: sponsorship.personId,
        name,
        sponsoredSinceIso: sponsorship.startedAtIso,
        standing,
        recordsRead: records !== null,
        tasks: records
          ? buildSponseeTasks({
              now,
              schedules,
              // An alum's tier seeds nothing; an active tier seeds the key from Apprentice up.
              canReceiveSupervision:
                standing !== null && standing.tierStatus === 'active' && tierHasDefaultPermission(standing.tierKey, 'supervision.receive'),
              selfAssessments: records.latestSelfAt ? [{ submittedAtIso: records.latestSelfAt }] : [],
              createSessions: records.latestClosedSessionAt ? [{
                navigatorPersonId: records.personId, status: 'closed',
                submittedAtIso: records.latestClosedSessionAt, sessionAtIso: records.latestClosedSessionAt
              }] : []
            })
          : []
      }
    })
  }, [active, now, readKey, reads, schedules])
}

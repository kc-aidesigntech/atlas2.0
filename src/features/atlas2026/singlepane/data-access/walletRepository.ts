/**
 * My Wallet reads. `loadWalletOverview` calls the Remote Procedure Call (RPC)
 * `atlas.fn_wallet_overview()` (migration `20261104190500_tier_feature_tables.sql`),
 * which returns one JavaScript Object Notation (JSON) document for the caller's
 * person id. `loadWalletPickupCounts` counts the leads and respite shifts the
 * task pad offers for pickup. Both tolerate a database that has not been
 * migrated yet by returning null.
 */
import { isTierDesignation, isTierKey, type TierStanding } from '@/features/atlas2026/shared/tiers'
import { hasSupabaseConfig, supabase } from '@/lib/supabaseClient'

export interface WalletCompetencyCard {
  cardKey: string
  title: string
  earnedAtIso: string | null
}

export type WalletSponsorshipStatus = 'active' | 'ended'

export interface WalletSponsorship {
  id: string
  /** The other party: the sponsored person on a given row, the sponsor on a received row. */
  personId: string
  displayName: string
  status: WalletSponsorshipStatus
  startedAtIso: string | null
  endedAtIso: string | null
}

export type WalletRespiteShiftStatus = 'scheduled' | 'completed' | 'cancelled'

export interface WalletRespiteShift {
  id: string
  site: string
  startsAtIso: string | null
  endsAtIso: string | null
  status: WalletRespiteShiftStatus
}

export interface WalletSecondmentScheduleSlot {
  /** 0 is Sunday through 6 Saturday, as stored in `secondment_schedule.day_of_week`. */
  dayOfWeek: number
  startsTime: string
  endsTime: string
  location: string | null
}

export type WalletSecondmentStatus = 'planned' | 'active' | 'completed' | 'cancelled'

export interface WalletSecondment {
  id: string
  hostOrganization: string
  partnerId: string | null
  startsOn: string | null
  endsOn: string | null
  status: WalletSecondmentStatus
  schedule: WalletSecondmentScheduleSlot[]
}

export interface WalletOverview {
  /** The caller's `fn_my_tier` row as embedded by the RPC; null when the caller holds no tier row. */
  tier: TierStanding | null
  competencyCards: WalletCompetencyCard[]
  sponsorshipsGiven: WalletSponsorship[]
  sponsorshipsReceived: WalletSponsorship[]
  respiteShifts: WalletRespiteShift[]
  secondments: WalletSecondment[]
  leadsOwnedCount: number
}

type JsonRecord = Record<string, unknown>

function asRecord(value: unknown): JsonRecord | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as JsonRecord) : null
}

function asRecordList(value: unknown): JsonRecord[] {
  return (Array.isArray(value) ? value : []).map(asRecord).filter((row): row is JsonRecord => row !== null)
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : value === null || value === undefined ? '' : String(value)
}

function asNullableString(value: unknown): string | null {
  const text = asString(value).trim()
  return text ? text : null
}

function toSponsorshipStatus(value: unknown): WalletSponsorshipStatus {
  return value === 'ended' ? 'ended' : 'active'
}

function toRespiteShiftStatus(value: unknown): WalletRespiteShiftStatus {
  return value === 'completed' || value === 'cancelled' ? value : 'scheduled'
}

function toSecondmentStatus(value: unknown): WalletSecondmentStatus {
  return value === 'active' || value === 'completed' || value === 'cancelled' ? value : 'planned'
}

function toTierStanding(value: unknown): TierStanding | null {
  const row = asRecord(value)
  if (!row || !isTierKey(row.tier_key)) return null
  return {
    tierKey: row.tier_key,
    tierStatus: row.tier_status === 'alum' ? 'alum' : 'active',
    isLucidEmployee: row.is_lucid_employee === true,
    designations: (Array.isArray(row.designations) ? row.designations : []).filter(isTierDesignation)
  }
}

/** One sponsorship row; `personKey` and `nameKey` pick the sponsored or the sponsor columns. */
function toSponsorship(row: JsonRecord, personKey: string, nameKey: string): WalletSponsorship {
  return {
    id: asString(row.id),
    personId: asString(row[personKey]),
    displayName: asNullableString(row[nameKey]) || 'unnamed',
    status: toSponsorshipStatus(row.status),
    startedAtIso: asNullableString(row.started_at),
    endedAtIso: asNullableString(row.ended_at)
  }
}

function toWalletOverview(value: unknown): WalletOverview | null {
  const root = asRecord(value)
  if (!root) return null
  return {
    tier: toTierStanding(root.tier),
    competencyCards: asRecordList(root.competency_cards).map((row) => ({
      cardKey: asString(row.card_key),
      title: asNullableString(row.title) || asString(row.card_key),
      earnedAtIso: asNullableString(row.earned_at)
    })),
    sponsorshipsGiven: asRecordList(root.sponsorships_given).map((row) =>
      toSponsorship(row, 'sponsored_person_id', 'sponsored_display_name')
    ),
    sponsorshipsReceived: asRecordList(root.sponsorships_received).map((row) =>
      toSponsorship(row, 'sponsor_person_id', 'sponsor_display_name')
    ),
    respiteShifts: asRecordList(root.respite_shifts).map((row) => ({
      id: asString(row.id),
      site: asNullableString(row.site) || 'site not recorded',
      startsAtIso: asNullableString(row.starts_at),
      endsAtIso: asNullableString(row.ends_at),
      status: toRespiteShiftStatus(row.status)
    })),
    secondments: asRecordList(root.secondments).map((row) => ({
      id: asString(row.id),
      hostOrganization: asNullableString(row.host_organization) || 'host not recorded',
      partnerId: asNullableString(row.partner_id),
      startsOn: asNullableString(row.starts_on),
      endsOn: asNullableString(row.ends_on),
      status: toSecondmentStatus(row.status),
      schedule: asRecordList(row.schedule).map((slot) => ({
        dayOfWeek: Number.isInteger(slot.day_of_week) ? Number(slot.day_of_week) : -1,
        startsTime: asString(slot.starts_time),
        endsTime: asString(slot.ends_time),
        location: asNullableString(slot.location)
      }))
    })),
    leadsOwnedCount: Number.isFinite(Number(root.leads_owned_count)) ? Number(root.leads_owned_count) : 0
  }
}

/** Calls `fn_wallet_overview`; null when Supabase is absent, the RPC errors, or the payload is not an object. */
export async function loadWalletOverview(): Promise<WalletOverview | null> {
  if (!hasSupabaseConfig || !supabase) return null
  const { data, error } = await (supabase as any).schema('atlas').rpc('fn_wallet_overview')
  if (error) {
    console.warn('fn_wallet_overview failed', error.message)
    return null
  }
  return toWalletOverview(data)
}

export interface WalletPickupCounts {
  /** Leads with no owner whose stage is not `closed`; null when the count was not asked for or the read failed. */
  availableLeadCount: number | null
  /** Unassigned respite slots whose end has not passed; null when not requested or unreadable. */
  openRespiteShiftCount: number | null
}

/**
 * Counts rows with two head requests, one per flag that is true. Row-Level
 * Security (RLS) on `atlas.leads` and `atlas.shift_slots` decides which
 * rows the caller's count includes.
 */
export async function loadWalletPickupCounts(input: { leads: boolean; respiteShifts: boolean }): Promise<WalletPickupCounts> {
  const empty: WalletPickupCounts = { availableLeadCount: null, openRespiteShiftCount: null }
  if (!hasSupabaseConfig || !supabase) return empty
  const atlas = (supabase as any).schema('atlas')
  const readCount = async (label: string, query: PromiseLike<{ count: number | null; error: { message: string } | null }>) => {
    const { count, error } = await query
    if (error) {
      console.warn(`${label} count failed`, error.message)
      return null
    }
    return count ?? 0
  }
  const [availableLeadCount, openRespiteShiftCount] = await Promise.all([
    input.leads
      ? readCount('leads', atlas.from('leads').select('id', { count: 'exact', head: true }).is('owner_person_id', null).neq('stage', 'closed'))
      : null,
    input.respiteShifts
      ? readCount(
          'shift_slots',
          atlas.from('shift_slots').select('id', { count: 'exact', head: true })
            .eq('kind', 'respite').eq('status', 'open').is('completed_at', null).is('cancelled_at', null)
            .gt('ends_at', new Date().toISOString())
        )
      : null
  ])
  return { availableLeadCount, openRespiteShiftCount }
}

export interface SponseeFormRecords {
  selfAssessments: Array<{ navigatorName: string; submittedAtIso: string }>
  createSessions: Array<{ navigatorName: string; supervisorName: string; status: string; submittedAtIso: string; sessionAtIso: string }>
}

/** The most rows one sponsee record read returns per table, latest first. */
const SPONSEE_RECORD_READ_LIMIT = 1000

/**
 * Reads the saved self-reflections and supervisor sessions whose
 * `navigator_name` is exactly one of `names`. Both tables key a record by the
 * person's name, not their id. Null when there is no database or a read fails.
 */
export async function loadSponseeFormRecords(names: string[]): Promise<SponseeFormRecords | null> {
  const wanted = Array.from(new Set(names.map((name) => name.trim()).filter(Boolean)))
  if (!wanted.length) return { selfAssessments: [], createSessions: [] }
  if (!hasSupabaseConfig || !supabase) return null
  const atlas = (supabase as any).schema('atlas')
  const [selfResult, sessionResult] = await Promise.all([
    atlas
      .from('navigator_ips_self_assessments')
      .select('navigator_name, submitted_at')
      .in('navigator_name', wanted)
      .order('submitted_at', { ascending: false })
      .limit(SPONSEE_RECORD_READ_LIMIT),
    atlas
      .from('navigator_create_sessions')
      .select('navigator_name, supervisor_name, status, submitted_at, session_at')
      .in('navigator_name', wanted)
      .order('session_at', { ascending: false })
      .limit(SPONSEE_RECORD_READ_LIMIT)
  ])
  if (selfResult.error || sessionResult.error) {
    console.warn('sponsee form records read failed', (selfResult.error || sessionResult.error).message)
    return null
  }
  const asText = (value: unknown) => (typeof value === 'string' ? value : '')
  return {
    selfAssessments: ((selfResult.data || []) as JsonRecord[]).map((row) => ({
      navigatorName: asText(row.navigator_name),
      submittedAtIso: asText(row.submitted_at)
    })),
    createSessions: ((sessionResult.data || []) as JsonRecord[]).map((row) => ({
      navigatorName: asText(row.navigator_name),
      supervisorName: asText(row.supervisor_name),
      status: asText(row.status),
      submittedAtIso: asText(row.submitted_at),
      sessionAtIso: asText(row.session_at)
    }))
  }
}

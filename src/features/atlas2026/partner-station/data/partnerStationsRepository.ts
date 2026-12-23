/**
 * Partner station directory, capacity writes, and route-plan stop milestones.
 */
import { hasSupabaseConfig, supabase } from '@/lib/supabaseClient'
import {
  TIER_FEATURE_UNAVAILABLE,
  loadPeopleNames,
  nullableText,
  integer,
  oneOf,
  personName,
  requireSupabase,
  text,
  throwOnError,
  unavailable,
  type TierFeatureList,
  type TierFeatureRow
} from '@/features/atlas2026/shared/tierFeatureSupport'

export interface PartnerStationRecord {
  partnerId: string
  organizationName: string
  stationId: string | null
  stationName: string | null
  countyName: string | null
  primaryContactName: string | null
  primaryContactEmail: string | null
  capacityTotal: number | null
  capacityAvailable: number | null
}

export type RoutePlanStopStatus = 'planned' | 'active' | 'completed' | 'blocked'

export const ROUTE_PLAN_STOP_STATUSES: RoutePlanStopStatus[] = ['planned', 'active', 'completed', 'blocked']

export interface RoutePlanStopRecord {
  id: string
  routePlanId: string
  stationId: string
  stopOrder: number
  assignedDate: string
  targetDate: string | null
  status: RoutePlanStopStatus
}

/** Reads `v_partner_station_directory`, the same view `loadPartnerStationProfile` uses, for every partner. */
export async function listPartnerStations(): Promise<TierFeatureList<PartnerStationRecord>> {
  if (!hasSupabaseConfig || !supabase) return TIER_FEATURE_UNAVAILABLE
  const { data, error } = await (supabase as any)
    .schema('atlas')
    .from('v_partner_station_directory')
    .select(
      'partner_id, organization_name, primary_contact_first_name, primary_contact_last_name, primary_contact_email, station_id, station_name, capacity_total, capacity_available, county_name'
    )
    .order('organization_name', { ascending: true })
  if (error) return unavailable('v_partner_station_directory', error)
  return {
    source: 'table',
    rows: ((data || []) as TierFeatureRow[]).map((row) => {
      const contactName = `${text(row.primary_contact_first_name)} ${text(row.primary_contact_last_name)}`.trim()
      return {
        partnerId: text(row.partner_id),
        organizationName: text(row.organization_name),
        stationId: nullableText(row.station_id),
        stationName: nullableText(row.station_name),
        countyName: nullableText(row.county_name),
        primaryContactName: contactName || null,
        primaryContactEmail: nullableText(row.primary_contact_email),
        capacityTotal: integer(row.capacity_total),
        capacityAvailable: integer(row.capacity_available)
      }
    })
  }
}

/** Calls `fn_update_partner_station(target_station_id, payload)` with the station name and capacities; the RPC gates on `partner_profile.write`. */
export async function updatePartnerStation(
  stationId: string,
  input: { stationName: string; capacityTotal: number; capacityAvailable: number }
): Promise<void> {
  const client = requireSupabase()
  const { error } = await client.schema('atlas').rpc('fn_update_partner_station', {
    target_station_id: stationId,
    payload: {
      station_name: input.stationName.trim(),
      capacity_total: input.capacityTotal,
      capacity_available: input.capacityAvailable
    }
  })
  throwOnError(error, 'Unable to update the partner station.')
}

/** Reads `atlas.route_plan_stops` for one station, newest assigned date first. */
export async function listRoutePlanStopsForStation(stationId: string): Promise<TierFeatureList<RoutePlanStopRecord>> {
  if (!hasSupabaseConfig || !supabase || !stationId) return TIER_FEATURE_UNAVAILABLE
  const { data, error } = await (supabase as any)
    .schema('atlas')
    .from('route_plan_stops')
    .select('id, route_plan_id, station_id, stop_order, assigned_date, target_date, status')
    .eq('station_id', stationId)
    .order('assigned_date', { ascending: false })
  if (error) return unavailable('route_plan_stops', error)
  return {
    source: 'table',
    rows: ((data || []) as TierFeatureRow[]).map((row) => ({
      id: text(row.id),
      routePlanId: text(row.route_plan_id),
      stationId: text(row.station_id),
      stopOrder: integer(row.stop_order) ?? 0,
      assignedDate: text(row.assigned_date),
      targetDate: nullableText(row.target_date),
      status: oneOf<RoutePlanStopStatus>(row.status, ROUTE_PLAN_STOP_STATUSES, 'planned')
    }))
  }
}

/** Calls `fn_set_route_plan_stop_status(target_stop_id, next_status)`; the RPC gates on `partner_milestones.write`. */
export async function setRoutePlanStopStatus(stopId: string, status: RoutePlanStopStatus): Promise<void> {
  const client = requireSupabase()
  const { error } = await client
    .schema('atlas')
    .rpc('fn_set_route_plan_stop_status', { target_stop_id: stopId, next_status: status })
  throwOnError(error, 'Unable to update the stop.')
}

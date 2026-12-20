/** Atlas app data-access adapter. */
import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  AtlasJsonDataset,
  InstructionBomItem,
  JourneyAssignment,
  Participant,
  RouteTemplate,
  RoutingStep,
} from "../atlas2026/contracts";

type AnySupabaseClient = SupabaseClient<any, any, any, any, any>;
let canonicalEnrollmentRosterUnauthorized = false;

export interface AppRoleNavigationRecord {
  roleKey: string;
  topMenus: string[];
  actionMenus: string[];
  metadata: Record<string, unknown>;
}

export interface SinglePaneTimelineGateRecord {
  id: string;
  label: string;
  phase: "regulation" | "readiness" | "renewal";
  monthOffset: number;
}

export interface SinglePaneTimelineConfigRecord {
  durationMonths: number;
  maxDurationMonths: number;
  gates: SinglePaneTimelineGateRecord[];
}

export interface SinglePaneSurveyDefinitionRecord {
  scale: Array<{ value: number; label: string; description: string }>;
  sections: Array<{
    parentCode: string;
    theme: string;
    prompts: Array<{
      id: string;
      parentCode: string;
      parentTheme: string;
      zCode: string;
      normalizedZCode: string;
      title: string;
      description: string;
    }>;
  }>;
}

export interface SinglePaneEnrolleeProfileRecord {
  enrolleeId: string;
  enrollmentId: string;
  fullName: string;
  dob: string;
  caseId: string;
  email: string;
  /** Numbers from atlas.people.phone, split when more than one is stored. */
  phones: string[];
  avatarUrl: string | null;
  assignedNavigator: string;
  zCodeTags: string[];
  activeZCodeDetails: SinglePaneEnrolleeActiveZCodeRecord[];
  completedParentCodes: string[];
  enrollmentStartIso: string;
  targetDurationMonths: number;
  currentPhase: "regulation" | "readiness" | "renewal";
}

// Per-Z-code readiness criteria captured in the readiness workflow.
// 'resolved' is the single value that drives the legacy isResolved semantics.
export type SinglePaneZCodeReviewStatus = "not_resolved" | "partially_resolved" | "resolved";
export type SinglePaneZCodeConfidenceLevel = "low" | "medium" | "high";

export interface SinglePaneEnrolleeActiveZCodeRecord {
  enrolleeZCodeId: string;
  parentCode: string;
  zCode: string;
  title: string;
  description: string;
  isResolved: boolean;
  resolutionAt: string | null;
  resolutionPartnerId: string | null;
  resolutionPartnerName: string | null;
  resolutionNote: string | null;
  codeReviewStatus: SinglePaneZCodeReviewStatus;
  confidenceLevel: SinglePaneZCodeConfidenceLevel | null;
}

export interface SinglePaneDomainLoadRecord {
  enrollmentId: string;
  habitat: number;
  work: number;
  socialNetworks: number;
}

export interface SinglePaneDomainLoadBreakdownRowRecord {
  enrollmentId: string;
  fullName: string;
  zCodeGroup: string;
  mappedDomain: "habitat" | "work" | "socialNetworks";
  rawCount: number;
}

export interface RouteCandidateDetailsRecord {
  enrollmentId: string;
  stationId: string;
  partnerId: string;
  stationName: string;
  score: number;
  matchedZCodeCount: number;
  needUnitsMatched: number;
  partnerBurdenTotal: number;
  matchedZCodes: string[];
  matchedParentSummaries: RouteCandidateParentSummaryRecord[];
}

export interface RouteCandidateParentSummaryRecord {
  parentCode: string;
  matchedChildCount: number;
  avgBurdenScore: number;
  matchedChildZCodes: string[];
}

export interface PartnerLoadBreakdownRecord {
  subjectId: string;
  subjectLabel: string;
  sourceKind: "partnerSurvey";
  sourceLabel: string;
  habitatTotal: number;
  workTotal: number;
  socialNetworksTotal: number;
  rows: Array<{
    id: string;
    zCodeGroup: string;
    parentCode: string;
    mappedDomain: "habitat" | "work" | "socialNetworks";
    rawCount: number;
  }>;
}

export interface SinglePaneEnrollmentRequestRecord {
  id: string;
  submittedAt: string;
  status: "pending" | "accepted" | "rejected" | "assigned";
  prospectiveEnrollee: string;
  email: string | null;
}

export interface EnrollmentAssignmentBoardRecord {
  enrollmentId: string;
  enrolleeId: string;
  enrolleeName: string;
  caseId: string | null;
  currentPhase: "regulation" | "readiness" | "renewal";
  countyId: string | null;
  countyName: string | null;
  navigatorPersonIds: string[];
  navigatorNames: string[];
  assignedNavigatorLabel: string;
}

export interface SinglePaneCountyHeatPointRecord {
  countyId: string;
  countyName: string;
  zGroup: number;
  activeCaseCount: number;
}

export interface SinglePaneAdminMetricRecord {
  metric: string;
  countValue: number;
}

export interface SupervisorNavigatorCompetencyRollupRecord {
  supervisorPersonId: string;
  supervisorName: string;
  navigatorPersonId: string;
  navigatorName: string;
  assessmentCount: number;
  lastAssessedAt: string | null;
  weightedRollingAverage: number | null;
}

function asStringArray(value: unknown) {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function asNumber(value: unknown) {
  return typeof value === "number" ? value : Number(value || 0);
}

function asRouteCandidateParentSummaryArray(value: unknown): RouteCandidateParentSummaryRecord[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) return null;
      const record = item as Record<string, unknown>;
      const parentCode = typeof record.parentCode === "string" ? record.parentCode : "";
      if (!parentCode) return null;
      return {
        parentCode,
        matchedChildCount: asNumber(record.matchedChildCount),
        avgBurdenScore: asNumber(record.avgBurdenScore),
        matchedChildZCodes: asStringArray(record.matchedChildZCodes),
      } satisfies RouteCandidateParentSummaryRecord;
    })
    .filter((item): item is RouteCandidateParentSummaryRecord => Boolean(item));
}

function asEnrolleeActiveZCodeArray(value: unknown): SinglePaneEnrolleeActiveZCodeRecord[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) return null;
      const record = item as Record<string, unknown>;
      const enrolleeZCodeId =
        typeof record.enrolleeZCodeId === "string"
          ? record.enrolleeZCodeId
          : typeof record.enrollee_z_code_id === "string"
            ? record.enrollee_z_code_id
            : "";
      const parentCode =
        typeof record.parentCode === "string"
          ? record.parentCode
          : typeof record.parent_code === "string"
            ? record.parent_code
            : "";
      const zCode =
        typeof record.zCode === "string"
          ? record.zCode
          : typeof record.z_code === "string"
            ? record.z_code
            : "";
      // These identifiers form the minimum contract for timeline/actions. Drop malformed
      // rows instead of emitting partial records that can break selection state.
      if (!enrolleeZCodeId || !parentCode || !zCode) return null;
      return {
        enrolleeZCodeId,
        parentCode,
        zCode,
        title: typeof record.title === "string" ? record.title : "",
        description: typeof record.description === "string" ? record.description : "",
        isResolved: Boolean(record.isResolved ?? record.is_resolved),
        resolutionAt:
          typeof record.resolutionAt === "string"
            ? record.resolutionAt
            : typeof record.resolution_at === "string"
              ? record.resolution_at
              : null,
        resolutionPartnerId:
          typeof record.resolutionPartnerId === "string"
            ? record.resolutionPartnerId
            : typeof record.resolution_partner_id === "string"
              ? record.resolution_partner_id
              : null,
        resolutionPartnerName:
          typeof record.resolutionPartnerName === "string"
            ? record.resolutionPartnerName
            : typeof record.resolution_partner_name === "string"
              ? record.resolution_partner_name
              : null,
        resolutionNote:
          typeof record.resolutionNote === "string"
            ? record.resolutionNote
            : typeof record.resolution_note === "string"
              ? record.resolution_note
              : null,
        codeReviewStatus: asZCodeReviewStatus(
          record.codeReviewStatus ?? record.code_review_status,
          Boolean(record.isResolved ?? record.is_resolved),
        ),
        confidenceLevel: asZCodeConfidenceLevel(record.confidenceLevel ?? record.confidence_level),
      } satisfies SinglePaneEnrolleeActiveZCodeRecord;
    })
    .filter((item): item is SinglePaneEnrolleeActiveZCodeRecord => Boolean(item));
}

function asZCodeReviewStatus(value: unknown, isResolved: boolean): SinglePaneZCodeReviewStatus {
  if (value === "not_resolved" || value === "partially_resolved" || value === "resolved") return value;
  // Rows that predate the readiness-criteria columns fall back to the legacy
  // boolean so existing resolved semantics stay coherent in the UI.
  return isResolved ? "resolved" : "not_resolved";
}

function asZCodeConfidenceLevel(value: unknown): SinglePaneZCodeConfidenceLevel | null {
  return value === "low" || value === "medium" || value === "high" ? value : null;
}

function asRecord(value: unknown) {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function toZCodeGroup(value: string) {
  const match = value.trim().toUpperCase().match(/^Z?(\d{2})$/);
  if (!match) return null;
  return Number(match[1]);
}

async function fetchConfigPayload(
  client: AnySupabaseClient,
  surface: string,
  configKey: string,
  version?: string,
) {
  let query = (client as SupabaseClient<any>)
    .schema("atlas")
    .from("app_config_documents")
    .select("payload,version")
    .eq("surface", surface)
    .eq("config_key", configKey)
    .order("created_at", { ascending: false })
    .limit(1);

  if (version) {
    query = query.eq("version", version);
  }

  const { data, error } = await query;
  if (error) throw error;
  return data?.[0]?.payload ?? null;
}

export async function fetchAppRoleNavigation(
  client: AnySupabaseClient,
  surface: string,
) {
  const { data, error } = await (client as SupabaseClient<any>)
    .schema("atlas")
    .from("app_role_navigation")
    .select("role_key,top_menus,action_menus,metadata")
    .eq("surface", surface)
    .order("role_key", { ascending: true });

  if (error) throw error;
  return (data || []).map(
    (row): AppRoleNavigationRecord => ({
      roleKey: row.role_key,
      topMenus: asStringArray(row.top_menus),
      actionMenus: asStringArray(row.action_menus),
      metadata: asRecord(row.metadata),
    }),
  );
}

export async function fetchSinglePaneTimelineConfig(client: AnySupabaseClient) {
  const payload = await fetchConfigPayload(client, "singlepane", "timeline_defaults");
  const record = asRecord(payload);
  return {
    durationMonths: Number(record.durationMonths || 9),
    maxDurationMonths: Number(record.maxDurationMonths || 12),
    gates: Array.isArray(record.gates)
      ? record.gates.map((gate) => {
          const typedGate = asRecord(gate);
          return {
            id: String(typedGate.id || ""),
            label: String(typedGate.label || ""),
            phase: String(typedGate.phase || "regulation") as SinglePaneTimelineGateRecord["phase"],
            monthOffset: Number(typedGate.monthOffset || 0),
          };
        })
      : [],
  } satisfies SinglePaneTimelineConfigRecord;
}

export async function fetchSinglePaneSurveyDefinition(
  client: AnySupabaseClient,
  version = "2026-z-burden-v2",
) {
  const payload = await fetchConfigPayload(client, "singlepane", "service_capacity_survey", version);
  const record = asRecord(payload);
  const sectionHeaders = new Map<number, string>();

  const sectionParentGroups = Array.isArray(record.sections)
    ? Array.from(
        new Set(
          record.sections
            .map((section) => toZCodeGroup(String(asRecord(section).parentCode || "")))
            .filter((group): group is number => Number.isFinite(group)),
        ),
      )
    : [];

  if (sectionParentGroups.length) {
    try {
      const { data: groupedRows, error: groupedError } = await (client as SupabaseClient<any>)
        .schema("atlas")
        .from("z_code_headers")
        .select("z_group,z_code_hdr_desc")
        .in("z_group", sectionParentGroups);

      if (!groupedError) {
        (groupedRows || []).forEach((row) => {
          const groupValue = Number(row.z_group);
          const description = String(row.z_code_hdr_desc || "").trim();
          if (!Number.isFinite(groupValue) || !description) return;
          sectionHeaders.set(groupValue, description);
        });
      } else {
        // Some environments still expose legacy key names (`z_code_key`) instead of
        // `z_group`. Fall back so section labels remain available during migrations.
        const { data: keyedRows, error: keyedError } = await (client as SupabaseClient<any>)
          .schema("atlas")
          .from("z_code_headers")
          .select("z_code_key,z_code_hdr_desc")
          .in("z_code_key", sectionParentGroups);
        if (keyedError) throw keyedError;
        (keyedRows || []).forEach((row) => {
          const groupValue = Number(row.z_code_key);
          const description = String(row.z_code_hdr_desc || "").trim();
          if (!Number.isFinite(groupValue) || !description) return;
          sectionHeaders.set(groupValue, description);
        });
      }
    } catch (error) {
      /** Fall back to survey-config theme text when z_code_headers are unavailable. */
      console.warn("Failed to load z_code_headers for service capacity survey progress labels.", error);
    }
  }

  return {
    scale: Array.isArray(record.scale)
      ? record.scale.map((entry) => {
          const item = asRecord(entry);
          return {
            value: Number(item.value || 0),
            label: String(item.label || ""),
            description: String(item.description || ""),
          };
        })
      : [],
    sections: Array.isArray(record.sections)
      ? record.sections.map((section) => {
          const typedSection = asRecord(section);
          const parentCode = String(typedSection.parentCode || "");
          const sectionTheme = String(typedSection.theme || "");
          const zCodeGroup = toZCodeGroup(parentCode);
          const headerDescription = zCodeGroup == null ? null : sectionHeaders.get(zCodeGroup) || null;
          return {
            parentCode,
            theme: headerDescription || sectionTheme,
            prompts: Array.isArray(typedSection.prompts)
              ? typedSection.prompts.map((prompt) => {
                  const typedPrompt = asRecord(prompt);
                  return {
                    id: String(typedPrompt.id || ""),
                    parentCode: String(typedPrompt.parentCode || parentCode),
                    parentTheme: headerDescription || String(typedPrompt.parentTheme || sectionTheme),
                    zCode: String(typedPrompt.zCode || ""),
                    normalizedZCode: String(typedPrompt.normalizedZCode || ""),
                    title: String(typedPrompt.title || ""),
                    description: String(typedPrompt.description || ""),
                  };
                })
              : [],
          };
        })
      : [],
  } satisfies SinglePaneSurveyDefinitionRecord;
}

/**
 * atlas.people.phone is one text value. Staff sometimes store more than one
 * number in that field, separated by a comma, semicolon, slash, or new line.
 */
export function splitStoredPhoneNumbers(value: string): string[] {
  return value
    .split(/[\n,;|/]+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

const PHONE_LOOKUP_CHUNK = 80;

/**
 * The enrollment roster does not return phone. Read atlas.people.phone for the
 * person ids already on the roster. Row-Level Security (RLS) still applies, so
 * a caller only receives numbers for people they may already open. A failed
 * read leaves the list empty; the workspace roster must still load.
 */
async function fetchPhonesByPersonId(
  client: AnySupabaseClient,
  personIds: string[],
): Promise<Map<string, string>> {
  const uniqueIds = [...new Set(personIds.map((id) => id.trim()).filter(Boolean))];
  const phones = new Map<string, string>();
  if (!uniqueIds.length) return phones;

  for (let index = 0; index < uniqueIds.length; index += PHONE_LOOKUP_CHUNK) {
    const chunk = uniqueIds.slice(index, index + PHONE_LOOKUP_CHUNK);
    const { data, error } = await (client as SupabaseClient<any>)
      .schema("atlas")
      .from("people")
      .select("id, phone")
      .in("id", chunk);
    if (error) {
      console.warn("Enrollee phone read failed", error.message);
      return phones;
    }
    for (const row of data || []) {
      const id = String((row as { id?: string }).id || "");
      const phone = String((row as { phone?: string | null }).phone || "").trim();
      if (id && phone) phones.set(id, phone);
    }
  }
  return phones;
}

async function mapRosterRowsWithPhones(
  client: AnySupabaseClient,
  rows: Record<string, unknown>[],
): Promise<SinglePaneEnrolleeProfileRecord[]> {
  const phoneByPersonId = await fetchPhonesByPersonId(
    client,
    rows.map((row) => String(row.enrollee_person_id || "")),
  );
  return rows.map((row) => mapActiveEnrollmentRosterRow(row, phoneByPersonId));
}

function mapActiveEnrollmentRosterRow(
  row: Record<string, unknown>,
  phoneByPersonId: Map<string, string>,
): SinglePaneEnrolleeProfileRecord {
  const personId = String(row.enrollee_person_id || "");
  const storedPhone = String(row.enrollee_phone || row.phone || phoneByPersonId.get(personId) || "");
  return {
    enrolleeId: String(row.enrollee_id || ""),
    enrollmentId: String(row.enrollment_id || ""),
    fullName: String(row.enrollee_name || ""),
    dob: String(row.dob || ""),
    caseId: String(row.case_id || ""),
    email: String(row.enrollee_email || ""),
    phones: splitStoredPhoneNumbers(storedPhone),
    avatarUrl: null,
    assignedNavigator: String(row.assigned_navigator || ""),
    zCodeTags: asStringArray(row.z_code_tags),
    activeZCodeDetails: asEnrolleeActiveZCodeArray(row.active_z_code_details),
    completedParentCodes: asStringArray(row.completed_parent_codes),
    enrollmentStartIso: String(row.start_date || ""),
    targetDurationMonths: Number(row.target_duration_months || 9),
    currentPhase: row.current_phase === "readiness" || row.current_phase === "renewal" ? row.current_phase : "regulation",
  };
}

export async function fetchSinglePaneEnrolleeProfiles(
  client: AnySupabaseClient,
  enrollmentIds?: string[],
): Promise<SinglePaneEnrolleeProfileRecord[]> {
  // A provided id list reads only those enrollments. An empty list is a
  // deliberate no-op so a freshness check with nothing to patch does not
  // download the full roster.
  if (enrollmentIds) {
    if (!enrollmentIds.length) return [];
    const filteredResult = await (client as SupabaseClient<any>)
      .schema("atlas")
      .rpc("fn_list_active_enrollment_roster", { p_enrollment_ids: enrollmentIds });
    if (filteredResult.error) throw filteredResult.error;
    return mapRosterRowsWithPhones(client, filteredResult.data || []);
  }

  if (!canonicalEnrollmentRosterUnauthorized) {
    const canonicalResult = await (client as SupabaseClient<any>)
      .schema("atlas")
      .from("v_active_enrollment_roster")
      .select("*")
      .order("enrollee_name", { ascending: true });

    if (!canonicalResult.error) {
      return mapRosterRowsWithPhones(client, canonicalResult.data || []);
    }

    const fallbackCode = (canonicalResult.error as { code?: string } | null)?.code;
    // Compatibility fallback for environments where canonical views are present
    // but underlying table grants are not yet aligned for navigator sessions.
    if (fallbackCode !== "42501") throw canonicalResult.error;
    canonicalEnrollmentRosterUnauthorized = true;
  }

  const { data: legacyData, error: legacyError } = await (client as SupabaseClient<any>)
    .schema("atlas")
    .from("v_singlepane_enrollee_profiles")
    .select("*")
    .order("full_name", { ascending: true });
  if (legacyError) throw legacyError;
  return (legacyData || []).map(
    (row): SinglePaneEnrolleeProfileRecord => ({
      enrolleeId: row.enrollee_id,
      enrollmentId: row.enrollment_id,
      fullName: row.full_name,
      dob: row.dob,
      caseId: row.case_id,
      email: row.email,
      phones: splitStoredPhoneNumbers(String(row.phone || "")),
      avatarUrl: null,
      assignedNavigator: row.assigned_navigator,
      zCodeTags: asStringArray(row.z_code_tags),
      activeZCodeDetails: asEnrolleeActiveZCodeArray(row.active_z_code_details),
      completedParentCodes: asStringArray(row.completed_parent_codes),
      enrollmentStartIso: row.enrollment_start_iso,
      targetDurationMonths: Number(row.target_duration_months || 9),
      currentPhase: row.current_phase,
    }),
  );
}

export async function fetchEnrollmentAssignmentBoard(client: AnySupabaseClient) {
  const { data, error } = await (client as SupabaseClient<any>)
    .schema("atlas")
    .from("v_enrollment_assignment_board")
    .select("*")
    .order("enrollee_name", { ascending: true });
  if (error) throw error;
  return (data || []).map(
    (row): EnrollmentAssignmentBoardRecord => ({
      enrollmentId: row.enrollment_id,
      enrolleeId: row.enrollee_id,
      enrolleeName: row.enrollee_name,
      caseId: row.case_id,
      currentPhase: row.current_phase,
      countyId: row.county_id,
      countyName: row.county_name,
      navigatorPersonIds: asStringArray(row.navigator_person_ids),
      navigatorNames: asStringArray(row.navigator_names),
      assignedNavigatorLabel: row.assigned_navigator_label,
    }),
  );
}

export async function setEnrolleeZCodeResolution(
  client: AnySupabaseClient,
  enrolleeZCodeId: string,
  isResolved: boolean,
  partnerId?: string | null,
  partnerName?: string | null,
  resolutionNote?: string | null,
  codeReviewStatus?: SinglePaneZCodeReviewStatus | null,
  confidenceLevel?: SinglePaneZCodeConfidenceLevel | null,
) {
  // When a review status is supplied it becomes the server-side source of
  // truth (isResolved is derived from 'resolved'); the boolean stays for
  // legacy callers that only know about the binary toggle.
  const { data, error } = await (client as SupabaseClient<any>).rpc("fn_set_enrollee_z_code_resolution_context", {
    p_enrollee_z_code_id: enrolleeZCodeId,
    p_is_resolved: isResolved,
    p_partner_id: partnerId ?? null,
    p_resolution_note: resolutionNote?.trim() || null,
    p_code_review_status: codeReviewStatus ?? null,
    p_confidence_level: confidenceLevel ?? null,
  });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  const record = asRecord(row);
  return {
    enrolleeZCodeId:
      typeof record.enrollee_z_code_id === "string"
        ? record.enrollee_z_code_id
        : typeof record.enrolleeZCodeId === "string"
          ? record.enrolleeZCodeId
          : enrolleeZCodeId,
    isResolved: Boolean(record.is_resolved ?? record.isResolved ?? isResolved),
    resolutionAt:
      typeof record.resolution_at === "string"
        ? record.resolution_at
        : typeof record.resolutionAt === "string"
          ? record.resolutionAt
          : null,
    resolutionPartnerId:
      typeof record.resolution_partner_id === "string"
        ? record.resolution_partner_id
        : typeof record.resolutionPartnerId === "string"
          ? record.resolutionPartnerId
          : partnerId ?? null,
    resolutionPartnerName:
      typeof record.resolution_partner_name === "string"
        ? record.resolution_partner_name
        : typeof record.resolutionPartnerName === "string"
          ? record.resolutionPartnerName
          : partnerName?.trim() || null,
    resolutionNote:
      typeof record.resolution_note === "string"
        ? record.resolution_note
        : typeof record.resolutionNote === "string"
          ? record.resolutionNote
          : resolutionNote?.trim() || null,
    codeReviewStatus: asZCodeReviewStatus(
      record.code_review_status ?? record.codeReviewStatus,
      Boolean(record.is_resolved ?? record.isResolved ?? isResolved),
    ),
    confidenceLevel: asZCodeConfidenceLevel(record.confidence_level ?? record.confidenceLevel),
  };
}

export interface SinglePaneZCodeOverrideResult {
  enrollmentId: string;
  zCodeTags: string[];
  activeZCodeDetails: SinglePaneEnrolleeActiveZCodeRecord[];
}

/**
 * Binary Z-code override: the checked set becomes the enrollee's exact active
 * Z-code set. Unchecked codes require a reason which the command Remote
 * Procedure Call (RPC) records in atlas.enrollee_z_code_uncheck_log.
 */
export async function overrideEnrolleeZCodes(
  client: AnySupabaseClient,
  enrollmentId: string,
  payload: {
    checkedZCodes: string[];
    uncheckReasons: Array<{ zCode: string; reasonCode: string; reasonText?: string | null }>;
  },
): Promise<SinglePaneZCodeOverrideResult> {
  const { data, error } = await (client as SupabaseClient<any>)
    .schema("atlas")
    .rpc("fn_override_enrollee_z_codes", {
      p_enrollment_id: enrollmentId,
      p_payload: {
        checkedZCodes: payload.checkedZCodes,
        uncheckReasons: payload.uncheckReasons.map((reason) => ({
          zCode: reason.zCode,
          reasonCode: reason.reasonCode,
          reasonText: reason.reasonText ?? null,
        })),
      },
    });
  if (error) throw error;
  const record = asRecord(data);
  return {
    enrollmentId: typeof record.enrollmentId === "string" ? record.enrollmentId : enrollmentId,
    zCodeTags: asStringArray(record.zCodeTags),
    activeZCodeDetails: asEnrolleeActiveZCodeArray(record.activeZCodeDetails),
  };
}

export async function fetchSinglePaneEnrolleeDomainLoads(client: AnySupabaseClient) {
  const { data, error } = await (client as SupabaseClient<any>)
    .schema("atlas")
    .from("v_singlepane_enrollee_domain_loads")
    .select("*");
  if (error) throw error;
  return (data || []).map(
    (row): SinglePaneDomainLoadRecord => ({
      enrollmentId: row.enrollment_id,
      habitat: Number(row.habitat || 0),
      work: Number(row.work || 0),
      socialNetworks: Number(row.social_networks || 0),
    }),
  );
}

export async function fetchSinglePaneEnrolleeDomainLoadBreakdown(client: AnySupabaseClient) {
  const { data, error } = await (client as SupabaseClient<any>)
    .schema("atlas")
    .from("v_singlepane_enrollee_domain_load_breakdown")
    .select("*");
  if (error) throw error;
  return (data || []).map(
    (row): SinglePaneDomainLoadBreakdownRowRecord => ({
      enrollmentId: row.enrollment_id,
      fullName: row.full_name,
      zCodeGroup: row.z_code_group,
      mappedDomain: row.mapped_domain,
      rawCount: Number(row.raw_count || 0),
    }),
  );
}

export async function fetchSinglePaneRouteCandidates(
  client: AnySupabaseClient,
  enrollmentId: string,
) {
  if (!enrollmentId) return [];
  const { data, error } = await (client as SupabaseClient<any>)
    .schema("atlas")
    .from("v_navigator_route_candidates")
    .select("*")
    .eq("enrollment_id", enrollmentId)
    .order("score", { ascending: false });
  if (error) throw error;
  return (data || []).map(
    (row): RouteCandidateDetailsRecord => ({
      enrollmentId: row.enrollment_id,
      stationId: row.station_id,
      partnerId: row.partner_id,
      stationName: row.station_name,
      score: Number(row.score || 0),
      matchedZCodeCount: Number(row.matched_z_code_count || 0),
      needUnitsMatched: Number(row.need_units_matched || 0),
      partnerBurdenTotal: Number(row.partner_burden_total || 0),
      matchedZCodes: asStringArray(row.matched_z_codes),
      matchedParentSummaries: asRouteCandidateParentSummaryArray(row.matched_parent_summaries),
    }),
  );
}

export async function fetchPartnerLoadBreakdown(client: AnySupabaseClient) {
  const { data, error } = await (client as SupabaseClient<any>)
    .schema("atlas")
    .from("partner_z_code_capabilities")
    .select("partner_id,z_code_id,z_codes!inner(z_group)")
    .eq("is_active", true)
    .eq("relation_type", "specialize");
  if (error) throw error;

  const groupCounts = new Map<number, number>();
  for (const row of data || []) {
    const record = asRecord(row);
    const zCodesRecord = asRecord(record.z_codes);
    const groupValue = Number(zCodesRecord.z_group || 0);
    if (!Number.isFinite(groupValue) || groupValue <= 0) continue;
    groupCounts.set(groupValue, (groupCounts.get(groupValue) || 0) + 1);
  }

  const groups = Array.from(groupCounts.keys()).sort((left, right) => left - right);
  if (!groups.length) {
    return {
      subjectId: "partner-network",
      subjectLabel: "Partner network",
      sourceKind: "partnerSurvey",
      sourceLabel: "Supabase partner capability network",
      habitatTotal: 0,
      workTotal: 0,
      socialNetworksTotal: 0,
      rows: [],
    } satisfies PartnerLoadBreakdownRecord;
  }

  const { data: headerRows, error: headerError } = await (client as SupabaseClient<any>)
    .schema("atlas")
    .from("z_code_headers")
    .select("z_group")
    .in("z_group", groups);
  if (headerError) throw headerError;

  const validGroups = new Set(
    (headerRows || [])
      .map((row) => Number(asRecord(row).z_group || 0))
      .filter((value) => Number.isFinite(value) && value > 0),
  );

  const rows = groups
    .filter((groupValue) => validGroups.has(groupValue))
    .map((groupValue) => {
      const parentCode = `Z${String(groupValue).padStart(2, "0")}`;
      const mappedDomain =
        groupValue >= 55 && groupValue <= 57
          ? "work"
          : groupValue >= 58 && groupValue <= 59
            ? "habitat"
            : "socialNetworks";
      return {
        id: `partner-network:${parentCode}`,
        zCodeGroup: parentCode,
        parentCode,
        mappedDomain,
        rawCount: groupCounts.get(groupValue) || 0,
      } satisfies PartnerLoadBreakdownRecord["rows"][number];
    });

  const totals = rows.reduce(
    (acc, row) => {
      acc[row.mappedDomain] += row.rawCount;
      return acc;
    },
    { habitat: 0, work: 0, socialNetworks: 0 },
  );

  return {
    subjectId: "partner-network",
    subjectLabel: "Partner network",
    sourceKind: "partnerSurvey",
    sourceLabel: "Supabase partner capability network",
    habitatTotal: totals.habitat,
    workTotal: totals.work,
    socialNetworksTotal: totals.socialNetworks,
    rows,
  } satisfies PartnerLoadBreakdownRecord;
}

export async function fetchSinglePaneEnrollmentRequests(client: AnySupabaseClient) {
  const { data, error } = await client
    .schema("atlas")
    .from("v_navigator_enrollment_requests")
    .select("*")
    .order("submitted_at", { ascending: false });
  if (error) throw error;
  return (data || []).map(
    (row): SinglePaneEnrollmentRequestRecord => ({
      id: row.request_id,
      submittedAt: row.submitted_at,
      status: row.status,
      prospectiveEnrollee: row.prospective_enrollee,
      email: row.email,
    }),
  );
}

export async function fetchSinglePaneCountyHeatmap(client: AnySupabaseClient) {
  const { data, error } = await client
    .schema("atlas")
    .from("v_county_z_code_heatmap")
    .select("*")
    .order("county_name", { ascending: true });
  if (error) throw error;
  return (data || []).map(
    (row): SinglePaneCountyHeatPointRecord => ({
      countyId: row.county_id,
      countyName: row.county_name,
      zGroup: Number(row.z_group || 0),
      activeCaseCount: Number(row.active_case_count || 0),
    }),
  );
}

export async function fetchSinglePaneAdminMetrics(client: AnySupabaseClient) {
  const { data, error } = await client
    .schema("atlas")
    .from("v_admin_data_quality")
    .select("*");
  if (error) throw error;
  return (data || []).map(
    (row): SinglePaneAdminMetricRecord => ({
      metric: row.metric,
      countValue: Number(row.count_value || 0),
    }),
  );
}

export async function fetchSupervisorNavigatorCompetencyRollup(client: AnySupabaseClient) {
  const { data, error } = await client
    .schema("atlas")
    .from("v_supervisor_navigator_competency_rollup")
    .select("*")
    .order("navigator_name", { ascending: true });
  if (error) throw error;
  return (data || []).map(
    (row): SupervisorNavigatorCompetencyRollupRecord => ({
      supervisorPersonId: row.supervisor_person_id,
      supervisorName: row.supervisor_name,
      navigatorPersonId: row.navigator_person_id,
      navigatorName: row.navigator_name,
      assessmentCount: Number(row.assessment_count || 0),
      lastAssessedAt: row.last_assessed_at,
      weightedRollingAverage: row.weighted_rolling_average == null ? null : Number(row.weighted_rolling_average),
    }),
  );
}

export async function fetchRouteBuilderDataset(client: AnySupabaseClient) {
  const [participantsResult, bomsResult, stepsResult, templatesResult, assignmentsResult] =
    await Promise.all([
      (client as SupabaseClient<any>).schema("atlas").from("v_route_builder_participants").select("*"),
      (client as SupabaseClient<any>).schema("atlas").from("route_builder_bom_items").select("*").eq("is_active", true).order("created_at", { ascending: true }),
      (client as SupabaseClient<any>).schema("atlas").from("route_builder_steps").select("*").eq("is_active", true).order("sequence", { ascending: true }),
      (client as SupabaseClient<any>).schema("atlas").from("route_builder_templates").select("*").eq("is_active", true).order("created_at", { ascending: true }),
      (client as SupabaseClient<any>).schema("atlas").from("route_builder_journey_assignments").select("*").order("started_at", { ascending: false }),
    ]);

  const failures = [participantsResult, bomsResult, stepsResult, templatesResult, assignmentsResult].find(
    (result) => result.error,
  );
  if (failures?.error) throw failures.error;

  const participants: Participant[] = (participantsResult.data || []).map((row) => ({
    id: row.participant_id,
    name: row.participant_name,
    county: row.county_name || "unassigned",
    currentPhase: row.current_phase,
    readinessScore: Number(row.readiness_score || 0),
    activeJourneyId: row.active_journey_id || undefined,
  }));

  const instructionBoms: InstructionBomItem[] = (bomsResult.data || []).map((row) => ({
    id: row.id,
    title: row.title,
    domain: row.domain,
    description: row.description,
    required: Boolean(row.required),
    defaultDurationDays: Number(row.default_duration_days || 7),
  }));

  const routingSteps: RoutingStep[] = (stepsResult.data || []).map((row) => ({
    id: row.id,
    bomItemId: row.bom_item_id,
    label: row.label,
    phase: row.phase,
    instruction: row.instruction,
    ownerRole: row.owner_role,
    exitCriteria: row.exit_criteria,
    sequence: Number(row.sequence || 0),
  }));

  const routeTemplates: RouteTemplate[] = (templatesResult.data || []).map((row) => ({
    id: row.id,
    name: row.name,
    description: row.description,
    targetPhase: row.target_phase,
    bomItemIds: asStringArray(row.bom_item_ids),
    stepIds: asStringArray(row.step_ids),
    isCore: Boolean(row.is_core),
  }));

  const journeyAssignments: JourneyAssignment[] = (assignmentsResult.data || []).map((row) => ({
    id: row.id,
    participantId: row.enrollment_id,
    templateId: row.template_id,
    stepIds: asStringArray(row.step_ids),
    status: row.status,
    currentStepIndex: Number(row.current_step_index || 0),
    startedAt: row.started_at,
  }));

  return {
    participants,
    instructionBoms,
    routingSteps,
    routeTemplates,
    journeyAssignments,
  } satisfies AtlasJsonDataset;
}

export async function createRouteBuilderBomItem(
  client: AnySupabaseClient,
  payload: InstructionBomItem,
) {
  const { data, error } = await (client as SupabaseClient<any>)
    .schema("atlas")
    .from("route_builder_bom_items")
    .upsert({
      id: payload.id,
      title: payload.title,
      domain: payload.domain,
      description: payload.description,
      required: payload.required,
      default_duration_days: payload.defaultDurationDays,
      is_active: true,
    })
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

export async function createRouteBuilderTemplate(
  client: AnySupabaseClient,
  payload: RouteTemplate,
) {
  const { data, error } = await (client as SupabaseClient<any>)
    .schema("atlas")
    .from("route_builder_templates")
    .upsert({
      id: payload.id,
      name: payload.name,
      description: payload.description,
      target_phase: payload.targetPhase,
      bom_item_ids: payload.bomItemIds,
      step_ids: payload.stepIds,
      is_core: payload.isCore,
      is_active: true,
    })
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

export async function assignRouteBuilderTemplate(
  client: AnySupabaseClient,
  assignment: JourneyAssignment,
) {
  const { data, error } = await (client as SupabaseClient<any>)
    .schema("atlas")
    .from("route_builder_journey_assignments")
    .upsert({
      id: assignment.id,
      enrollment_id: assignment.participantId,
      template_id: assignment.templateId,
      step_ids: assignment.stepIds,
      status: assignment.status,
      current_step_index: assignment.currentStepIndex,
      started_at: assignment.startedAt,
    })
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

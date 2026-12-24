# Demo partner station: five phenotype enrollees

The [Harborview seed](../supabase/migrations/20260715180000_demo_partner_phenotype_seed.sql) gives a partner station five fictional enrollees at different journey stages. Use this guide to match the partner's **My Station** display to the seeded records in a non-production walkthrough.

| Case | Phenotype | Journey status modeled |
| --- | --- | --- |
| PHX-001 | Stress-Vulnerable (SV), Domestic Violence (DV) survivor | Renewal reached (all Z-codes resolved) |
| PHX-002 | Subthreshold Psychosis (SP) | Late readiness (most burden resolved or partially resolved) |
| PHX-003 | Spiritually Active (SA) | Regulation, stabilizing (one gate passed) |
| PHX-004 | Young Person, First-Episode Psychosis (YP-FEP) | Early readiness (gates passed, route just begun) |
| PHX-005 | Restorative Risk (RR) | Regulation, entry (neither gate passed) |

## Demo partner identity

| Field | Value |
| --- | --- |
| Organization | Harborview Family Advocacy Center |
| `atlas.partners.id` | `de300000-0000-0000-0000-0000000000a1` |
| `organization_name_normalized` | `harborview family advocacy center` |
| Primary contact | Harper Voss (`demo.partner@atlas.test`) |
| Contact person id (`atlas.people.id`) | `de300000-0000-0000-0000-0000000000c1` |
| Station (`atlas.partner_stations.id`) | `de300000-0000-0000-0000-0000000000a2` — "Harborview Main Station", capacity 12 total / 7 available |
| Demo navigator | Devon Marsh (`atlas.people.id` `de300000-0000-0000-0000-0000000000b1`), assigned to all five enrollments at the Harborview station |

### Login wiring

- The [demo partner setup](../verification/demo_partner_setup.sql) provisions the non-production sign-in separately from the station seed. The authentication user and contact person have the same identifier; the identity-bridge trigger updates the seeded `atlas.people` row.
- `auth.users.raw_user_meta_data.organization_name` is `Harborview Family Advocacy Center`, the name used to look up the station in `atlas.v_partner_station_directory`.
- Row-Level Security (RLS) visibility: `atlas.fn_can_access_enrollment_as_staff` only admits navigators assigned to an enrollment or supervisors of those navigators. So Harper Voss carries one `atlas.supervisor_navigator_assignments` edge over Devon Marsh. This is the documented mechanism by which the partner login can read the five demo enrollments through the invoker views; the side effect is that Harper appears as Devon's overseer in supervisor rollups, which is acceptable for the non-production walkthrough. Retiring that environment removes the edge with the fixture. The seed tags fixture rows for later enumeration; this repository does not ship a Harborview teardown script.
- Partner scoping in the app: the partner role scopes its strip to enrollments tagged `atlas_demo` in `atlas.demo_record_tags` (`record_type = 'enrollments'`), which is exactly how these five are tagged.

### Station capability profile

Harborview submits DV-focused service capacity: `atlas.partner_z_code_capabilities` (relation `specialize`, source `survey`) and `atlas.partner_z_code_burden_scores` are seeded for Z65.4 (9), Z59.0 (8), Z59.1 (8), Z63.0 (8), Z60.4 (7), Z59.6 (7), Z59.7 (7), Z56.0 (7), Z56.6 (6), Z55.2 (6), Z60.2 (6), Z60.0 (6). Strength is `burden_score / 9.0`. This makes the station rank as a real route candidate and gives the partner radial load real signal.

## Modeling conventions

- **Journey phase** is persisted on `atlas.enrollees.current_phase` (`regulation` / `readiness` / `renewal`) and corroborated by route-log phases, so the partner strip and the enrollee profile agree.
- **Regulation gates** are persisted as completed `atlas.navigator_regulation_test_submissions` rows (types `mh_sca`, threshold 126, and `svs`, threshold 60) with three answer rows each matching the placeholder catalog prompts (`mhsca-1..3`, `svs-1..3`). Readiness visibility in the app is derived from the latest completed pair both having `passed = true`.
- **Z-code burden** is persisted in `atlas.enrollee_z_codes` with the readiness criteria columns: `code_review_status` (`not_resolved` / `partially_resolved` / `resolved`), `confidence_level` (`low` / `medium` / `high`), and resolution attribution (`resolution_partner_id` / `resolution_partner_name` / `resolution_note`) pointing at Harborview when resolved. `is_resolved` is kept in lockstep with `code_review_status = 'resolved'`.
- **Route plans and station markers**: `atlas.route_plans` + `atlas.route_plan_stops` at the Harborview station. Completed stops surface through `atlas.v_enrollment_station_markers` as history markers.
- **Timeline entries** are stored as canonical `atlas.journey_logs` rows. The [Harborview seed](../supabase/migrations/20260715180000_demo_partner_phenotype_seed.sql) also writes the shared `route_logs` configuration document. After the [case-record privacy migration](../supabase/migrations/20261220200834_privacy_case_records.sql), mapped entries are copied into `atlas.enrollee_route_log_events` and the leftover document stays stored and unread. The workspace reads the scoped table. Runtime entries use deterministic ids prefixed `demo-phenotype-`. A re-seed after that migration must write the scoped rows, because the copy runs with the migration.
- **Route assignments** (the "active" dots on the partner strip) reference the Harborview station. The seed writes `route_assignment:{enrolleeId}` configuration documents; the case-record migration copies mapped rows into `atlas.enrollee_route_assignments`, which is what the workspace reads.
- **Timeline configuration** is seeded in `atlas.timeline_settings` (9-month plan, regulation cutoff month 3, readiness cutoff month 6). The seed also writes `timeline_config:enrollment:{id}` / `timeline_config:enrollee:{id}` documents with the standard gate set (regulation at month 0, readiness at month 3, renewal at month 6). After the case-record migration, the workspace reads `atlas.enrollee_timeline_configs`.
- **Referral provenance**: each participant has one `atlas.public_referral_intake_events` row (source `public_landing`, event type `referral`, status `claimed`, referrer organization Harborview, claimed by Devon Marsh) and one canonical `atlas.referrals` row attributing the Harborview station.
- Instruments without schema homes — the Danger Assessment, Inventory of Psychosocial Functioning (IPF) narrative results, Level of Service / Case Management Inventory (LS/CMI) dynamic risk factors, allostatic load observations, and the Pocket Guide — are recorded as dated timeline entries. The regulation-test table only persists `mh_sca` and `svs`.

Deterministic identifiers: every seeded row uses a fixed Universally Unique Identifier (UUID) in the `de300000-…` range and people use `external_ref` values `demo-phenotype-{sv|sp|sa|yp|rr}` so the seed is idempotent and traceable.

Mental Health Self-Care Agency (MH-SCA) and Stress Vulnerability Scale (SVS) scores below are the seeded placeholder-instrument results.

---

## 1. SV — Stress-Vulnerable (DV Survivor)

| Field | Value |
| --- | --- |
| Person | Selena Vargas, `external_ref` `demo-phenotype-sv`, person id `de300000-0000-0000-0000-000000000011` |
| Enrollee | id `de300000-0000-0000-0000-000000000012`, case `PHX-001`, date of birth 1989-03-14, `current_phase = 'renewal'` |
| Enrollment | id `de300000-0000-0000-0000-000000000013`, start 2026-01-12, 9 months, active |
| Referral | queue record `demo-phenotype-sv-referral`, referred 2026-01-05, claimed by Devon Marsh 2026-01-12 |
| Regulation gates | MH-SCA completed 2026-02-09, score 132 / threshold 126, passed (submission `…0018`); SVS completed 2026-02-16, score 70 / threshold 60, passed (submission `…0019`) |
| Route plan | id `…0014`, status `completed`; stops all `completed` at Harborview Main Station: stop 1 Z59.1 (assigned 2026-03-09), stop 2 Z60.4 (assigned 2026-04-13), stop 3 Z56.0 (assigned 2026-05-11) |
| Route assignment | phase `renewal`, assigned 2026-05-11, matched codes Z59.1 / Z60.4 / Z56.0 |

Z-codes (all `resolved`, `is_resolved = true`, confidence `high`, resolution partner Harborview Family Advocacy Center):

| Z-code | Resolution date | Resolution note |
| --- | --- | --- |
| Z65.4 | 2026-06-08 | Sustained absence of revictimization; safety plan holding |
| Z59.0 | 2026-03-30 | Displacement ended at respite entry; no return to homelessness |
| Z59.1 | 2026-04-06 | Relocated to DV-informed housing with Crime Prevention Through Environmental Design (CPTED) modifications |
| Z59.6 | 2026-05-25 | Income stabilized through sustained work participation |
| Z59.7 | 2026-05-25 | Benefits and social insurance supports secured |
| Z60.4 | 2026-05-04 | Voluntary, non-threatening supports re-established |
| Z63.0 | 2026-04-20 | Coercive relational ties severed with legal supports |
| Z63.7 | 2026-05-04 | Household stressors resolved with relocation |
| Z56.0 | 2026-06-01 | Graduated return to productivity completed |
| Z56.2 | 2026-06-01 | Work schedule stabilized; job threat removed |

Timeline entries (journey logs and route-log events, ids `demo-phenotype-sv-log-1..9`):

| # | Phase | Type | Status | Date | Label |
| --- | --- | --- | --- | --- | --- |
| 1 | regulation | intervention | completed | 2026-01-13 | respite stay — immediate removal from threat environment; Danger Assessment: concerning |
| 2 | regulation | verifiedMilestone | completed | 2026-01-27 | sleep, meals, and daily rhythm restored under DV-informed peer containment |
| 3 | regulation | verifiedMilestone | completed | 2026-02-16 | Pocket Guide completed — SVS and MH-SCA stabilized under protected conditions |
| 4 | readiness | intervention | completed | 2026-03-09 | relocation to DV-informed housing with CPTED-aligned safety modifications |
| 5 | readiness | intervention | completed | 2026-04-20 | coercive ties severed; voluntary social supports re-established |
| 6 | readiness | intervention | completed | 2026-05-11 | work schedule stabilized — graduated return to productivity |
| 7 | renewal | verifiedMilestone | completed | 2026-06-15 | IPF marked improvement — independent living, work participation, safe relational engagement |
| 8 | renewal | sustainedChange | completed | 2026-06-29 | survivor peer mentoring and community safety contribution begun |
| 9 | renewal | sustainedChange | completed | 2026-07-06 | allostatic load declining — protected regulation biologically holding |

---

## 2. SP — Subthreshold Psychosis

| Field | Value |
| --- | --- |
| Person | Samuel Park, `external_ref` `demo-phenotype-sp`, person id `de300000-0000-0000-0000-000000000021` |
| Enrollee | id `de300000-0000-0000-0000-000000000022`, case `PHX-002`, date of birth 2004-09-02, `current_phase = 'readiness'` |
| Enrollment | id `de300000-0000-0000-0000-000000000023`, start 2026-03-02, 9 months, active |
| Referral | queue record `demo-phenotype-sp-referral`, referred 2026-02-23, claimed 2026-03-02 |
| Regulation gates | MH-SCA completed 2026-04-06, score 129 / 126, passed (`…0028`); SVS completed 2026-04-13, score 68 / 60, passed (`…0029`) |
| Route plan | id `…0024`, status `active`; stop 1 Z55.2 `completed` (assigned 2026-04-20), stop 2 Z60.2 `completed` (assigned 2026-05-04), stop 3 Z56.6 `active` (assigned 2026-06-01) — all at Harborview Main Station |
| Route assignment | phase `readiness`, assigned 2026-06-01, matched codes Z55.2 / Z60.2 / Z56.6 |

Z-codes (readiness late — majority resolved or partially resolved):

| Z-code | Review status | Confidence | Resolution (partner = Harborview) |
| --- | --- | --- | --- |
| Z55.2 | resolved | high | 2026-05-18 — examinations retaken after academic load recalibration |
| Z60.2 | resolved | medium | 2026-06-08 — predictable low-volatility living conditions established |
| Z65.4 | partially_resolved | medium | — |
| Z60.0 | partially_resolved | medium | — |
| Z55.8 | partially_resolved | medium | — |
| Z60.4 | partially_resolved | low | — |
| Z55.9 | not_resolved | high | — |
| Z56.6 | not_resolved | medium | — |

Timeline entries (ids `demo-phenotype-sp-log-1..6`):

| # | Phase | Type | Status | Date | Label |
| --- | --- | --- | --- | --- | --- |
| 1 | regulation | intervention | completed | 2026-03-03 | short respite stay with monitoring — sleep and circadian restoration |
| 2 | regulation | intervention | completed | 2026-03-16 | sensory regulation and reduced cognitive load — no pathologizing of experience |
| 3 | regulation | verifiedMilestone | completed | 2026-04-13 | Pocket Guide completed — arousal and vigilance downshifted |
| 4 | readiness | intervention | completed | 2026-04-20 | academic load recalibrated; routine and expectations restored |
| 5 | readiness | intervention | completed | 2026-05-04 | anchored peer connections — isolation reduced without over-stimulation |
| 6 | readiness | verifiedMilestone | completed | 2026-06-08 | predictable living conditions confirmed — perceptual experiences no longer environmentally amplified |

---

## 3. SA — Spiritually Active

| Field | Value |
| --- | --- |
| Person | Sofia Amari, `external_ref` `demo-phenotype-sa`, person id `de300000-0000-0000-0000-000000000031` |
| Enrollee | id `de300000-0000-0000-0000-000000000032`, case `PHX-003`, date of birth 1996-11-27, `current_phase = 'regulation'` |
| Enrollment | id `de300000-0000-0000-0000-000000000033`, start 2026-06-08, 9 months, active |
| Referral | queue record `demo-phenotype-sa-referral`, referred 2026-06-01, claimed 2026-06-08 |
| Regulation gates | SVS completed 2026-06-29, score 66 / 60, passed (`…0039`); MH-SCA completed 2026-06-29, score 112 / 126, **not passed** (`…0038`) — readiness is not yet open |
| Route plan | none yet (regulation phase) |
| Route assignment | none |

Z-codes (all active, none resolved):

| Z-code | Review status | Confidence |
| --- | --- | --- |
| Z65.8 | not_resolved | high |
| Z60.0 | not_resolved | medium |
| Z60.3 | not_resolved | medium |
| Z60.4 | not_resolved | medium |
| Z63.7 | not_resolved | low |
| Z56.6 | not_resolved | low |

Timeline entries (ids `demo-phenotype-sa-log-1..3`):

| # | Phase | Type | Status | Date | Label |
| --- | --- | --- | --- | --- | --- |
| 1 | regulation | intervention | completed | 2026-06-10 | respite-based grounding — sleep, nutrition, and circadian rhythm restoration |
| 2 | regulation | intervention | completed | 2026-06-17 | relational containment without theological interpretation or suppression |
| 3 | regulation | intervention | active | 2026-07-08 | Pocket Guide in progress — grounding and continuity emphasis; MH-SCA re-check scheduled |

---

## 4. YP-FEP — Young Person, First-Episode Psychosis

| Field | Value |
| --- | --- |
| Person | Yusuf Peters, `external_ref` `demo-phenotype-yp`, person id `de300000-0000-0000-0000-000000000041` |
| Enrollee | id `de300000-0000-0000-0000-000000000042`, case `PHX-004`, date of birth 2002-05-19, `current_phase = 'readiness'` |
| Enrollment | id `de300000-0000-0000-0000-000000000043`, start 2026-05-04, 9 months, active |
| Referral | queue record `demo-phenotype-yp-referral`, referred 2026-04-27, claimed 2026-05-04 |
| Regulation gates | MH-SCA completed 2026-06-08, score 127 / 126, passed (`…0048`); SVS completed 2026-06-15, score 63 / 60, passed (`…0049`) — readiness newly opened |
| Route plan | id `…0044`, status `active`; stop 1 Z59.1 `completed` (assigned 2026-06-22), stop 2 Z55.1 `active` (assigned 2026-06-29), stop 3 Z56.0 `planned` (assigned 2026-07-06) — all at Harborview Main Station |
| Route assignment | phase `readiness`, assigned 2026-06-22, matched codes Z59.1 / Z55.1 / Z56.0 |

Z-codes (readiness early — unburdening just begun):

| Z-code | Review status | Confidence | Resolution (partner = Harborview) |
| --- | --- | --- | --- |
| Z59.1 | partially_resolved | medium | — (supported living placement underway) |
| Z60.2 | partially_resolved | medium | — |
| Z60.0 | not_resolved | high | — |
| Z55.1 | not_resolved | high | — |
| Z55.2 | not_resolved | medium | — |
| Z55.9 | not_resolved | medium | — |
| Z60.4 | not_resolved | medium | — |
| Z56.0 | not_resolved | medium | — |
| Z56.6 | not_resolved | low | — |

Timeline entries (ids `demo-phenotype-yp-log-1..5`):

| # | Phase | Type | Status | Date | Label |
| --- | --- | --- | --- | --- | --- |
| 1 | regulation | intervention | completed | 2026-05-05 | stabilization stay with medication optimization |
| 2 | regulation | verifiedMilestone | completed | 2026-05-25 | daily rhythm and sleep–wake cycle restored; predictable interpersonal contact |
| 3 | regulation | verifiedMilestone | completed | 2026-06-15 | Pocket Guide completed after stabilization held (not during acute crisis) |
| 4 | readiness | intervention | completed | 2026-06-22 | supported living placement with predictable structure |
| 5 | readiness | intervention | active | 2026-07-06 | supported education re-entry aligned with cognitive and motivational capacity |

---

## 5. RR — Restorative Risk

| Field | Value |
| --- | --- |
| Person | Ray Rivera, `external_ref` `demo-phenotype-rr`, person id `de300000-0000-0000-0000-000000000051` |
| Enrollee | id `de300000-0000-0000-0000-000000000052`, case `PHX-005`, date of birth 1993-07-08, `current_phase = 'regulation'` |
| Enrollment | id `de300000-0000-0000-0000-000000000053`, start 2026-06-29, 9 months, active |
| Referral | queue record `demo-phenotype-rr-referral`, referred 2026-06-22, claimed 2026-06-29 |
| Regulation gates | MH-SCA completed 2026-07-06, score 96 / 126, **not passed** (`…0058`); SVS completed 2026-07-06, score 42 / 60, **not passed** (`…0059`) — entry state, both gates open |
| Route plan | none yet (regulation entry) |
| Route assignment | none |

Z-codes (all active, none resolved):

| Z-code | Review status | Confidence |
| --- | --- | --- |
| Z65.0 | not_resolved | high |
| Z65.1 | not_resolved | medium |
| Z60.4 | not_resolved | medium |
| Z63.0 | not_resolved | high |
| Z62.810 | not_resolved | medium |
| Z62.811 | not_resolved | medium |
| Z62.812 | not_resolved | low |
| Z56.0 | not_resolved | high |
| Z56.6 | not_resolved | medium |
| Z59.1 | not_resolved | high |
| Z59.7 | not_resolved | medium |

Timeline entries (ids `demo-phenotype-rr-log-1..3`):

| # | Phase | Type | Status | Date | Label |
| --- | --- | --- | --- | --- | --- |
| 1 | regulation | intervention | completed | 2026-06-30 | court-mandated stabilization — enforced housing separation from victim and criminogenic peers |
| 2 | regulation | intervention | active | 2026-07-07 | medication initiation and adherence monitoring |
| 3 | regulation | intervention | active | 2026-07-10 | accountability and safety planning opened alongside Pocket Guide; LS/CMI dynamic risk factors baselined |

---

## Station return signal summary

Use these expectations when the demo identity can read all five seeded enrollments. A fixture check run as the database owner does not establish what a partner can see.

- **Referred dots** for the visible participants at their respective phases. The [strip](../src/features/atlas2026/singlepane/domain/partnerStripJourney.ts) shows distinct unresolved codes first. If all codes are resolved, it shows the resolved set.
- **Active dots** for SV, SP, and YP-FEP (the three with route assignments to the Harborview station).
- **Success history**: one record — SV reached renewal.
- **Station markers**: completed Harborview stops for SV (3), SP (2), and YP-FEP (1) via `atlas.v_enrollment_station_markers`.
- **Radial load**: Harborview **My Station** uses that partner's specialty Z-codes on habitat, work, and social networks when no completed capacity survey is stored; enrollee radial loads come from the per-phenotype Z-code sets above.
- One `atlas.station_metric_snapshots` row (5 active enrollments, 12 Z-codes resolved) backing the station metrics view.

## Provisioning order

1. Use a non-production project with the [migration chain](../supabase/migrations/) installed. The Harborview migration creates station and enrollment records, not sign-in accounts.
2. Run the [demo partner setup](../verification/demo_partner_setup.sql) there to provision `demo.partner@atlas.test`.
3. Run the [read-only fixture checks](../verification/demo_phenotypes_verify.sql). Every assertion should report `pass`. Those checks still assert the seed's configuration documents, tags and sign-in account. They do not replace a signed-in partner read of `enrollee_route_log_events` and `enrollee_route_assignments`.
4. Sign in as the demo partner. If **My Station** is hidden, complete the [partner service-capacity requirements](./users/partner-guide.md); the seed's capability scores are not a completed survey submission. Open **My Station**, check the five phases above, then open strip history for the renewal case.

The `atlas_demo` tag identifies fixture people, enrollees, enrollments, partner and station records, not every dependent row. The verification script checks those tags separately from route logs, assignments and the sign-in account. For production, follow the [go-live gates](./production-go-live-hard-gates.md), not the demo setup.

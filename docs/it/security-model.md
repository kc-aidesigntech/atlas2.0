# Atlas Security Model

This document describes the database-first access-control model for the Atlas
application (Supabase project `qjsaedamqaqxobslboni`). It is the source of truth
for how identity maps to data and must be updated whenever grants, Row-Level
Security (RLS) policies, command Remote Procedure Calls (RPCs), or view security
modes change.

## Principles

1. **Database-first, no silent fallbacks.** The application renders exactly what
   the signed-in identity is authorized to read. A permission/RLS denial is a
   configuration error and is surfaced loudly, never disguised as an empty list.
2. **Reads via scoped RLS.** Base tables enforce RLS; reporting views are
   `security_invoker` so they inherit those policies.
3. **Writes via validated command RPCs.** Multi-step submission flows write only
   through `SECURITY DEFINER` command RPCs. Direct `INSERT/UPDATE/DELETE` grants
   are revoked from `authenticated` on those tables.
4. **Anonymous surface is minimal.** `anon` may read public reference data
   (`z_codes`, `z_code_headers`) and insert into `public_referral_intake_events`.
   Everything else requires authentication.
5. **Warehouse/internal data is service-role-only.**

## Critical invariant: invoker views require base-table SELECT grants

`security_invoker` views execute with the *caller's* privileges and RLS context.
Therefore every base table a view reads MUST grant `SELECT` to `authenticated`
(rows are then scoped by the table's RLS policy). If the grant is missing, the
view fails with `42501 permission denied` for the underlying table.

Conversely, a `SECURITY DEFINER` view executes as its owner and **bypasses RLS**.
Definer views must therefore either (a) be confined to `service_role`, or (b)
carry their own internal scoping predicates. Person-level Protected Health
Information (PHI) views were converted to `security_invoker` so base-table RLS
governs them.

## Access scoping helper functions (SECURITY DEFINER)

- `atlas.fn_current_person_id()` — resolves the caller's `people.id` from
  `auth.uid()`.
- `atlas.fn_is_system_admin()` — true when the JavaScript Object Notation (JSON) Web Token (JWT) claim
  `app_metadata.atlas_role` normalizes to `t4plus` (legacy `administrator` is
  accepted) or the caller holds an active `t4plus` assignment. Every admin
  predicate in policies and functions calls this one function
  (`20261104190100_tier_admin_fastpath.sql`).
- `atlas.fn_can_access_enrollment_as_staff(enrollment_id)` — true for a system
  administrator, the assigned navigator, or a supervisor over that navigator. The
  body returns on `fn_is_system_admin()` first so admin callers skip the per-row
  assignment/supervisor lookups.

Staff roles are the seven Residency tiers (`t1` … `t4plus`); `partner` and
`enrollee` remain. "Supervisor" in the functions below is `t4` / `t4plus` and
"navigator" is `t3a` for enrollee work and `t3a` / `t2b` for the people a
supervisor claims (`20261104190200_tier_role_literals.sql`,
`20261115183000_t2b_no_enrollee_access.sql`). Peer Resident (`t2b`) holds no
enrollee access. Keys and tiers are listed in [../tiers.md](../tiers.md).

These are `SECURITY DEFINER` so they can read assignment tables without being
re-subjected to the RLS policies that call them (prevents recursion). They are
declared `STABLE` so the planner can cache argument-free calls
(`fn_current_person_id()`) per statement.

## Layered phases (applied)

- **Phase 1** — `SELECT` grants + staff-scoped RLS on core domain tables
  (`enrollments`, `enrollees`, `people`, `partner_stations`, `enrollee_z_codes`).
- **Phase 2** — revoked `anon` from PHI definer views and config/assessment/
  partner base tables; enabled RLS on config tables.
- **Phase 3** — moved every submission flow behind validated command RPCs and
  locked the tables to RPC-only writes with scoped-read RLS:
  - Enrollee burden survey — `fn_save_enrollee_burden_submission`, `fn_delete_enrollee_burden_draft`
  - Regulation/renewal tests — `fn_save_regulation_test_submission`, `fn_delete_regulation_test_draft`
  - Navigator competency — `fn_save_navigator_competency_assessment` (+ `fn_ensure_staff_person`)
  - Z-code intake — `fn_intake_enrollment_inferred_z_codes`
  - Partner service capacity — `fn_save_partner_service_capacity` (returns the id
    packet so survey-only users need no scoped read-back), `fn_ensure_partner_identifier`,
    `fn_delete_partner_service_capacity_draft`, `fn_set_partner_survey_answer_nullification`
  - Warm-line agent console — `fn_can_access_warmline_agent` (permission
    `warmline_agent.access`; seeded on `t2b`, `t3a`, `t4`, `t4plus`; `t4plus`
    also passes through `fn_is_system_admin()`; other tiers only with an allow
    exception). The Raspberry Pi kiosk is not authenticated through Atlas.
    `atlas.prayphone_inbound_rings` (`20261004200000_prayphone_inbound_rings.sql`)
    is the header call relay: the prayphone-server service role inserts a ringing
    row when a kiosk opens a call, and authenticated warm-line staff may select it.
    Supabase Realtime is enabled on that table and on `atlas.prayphone_devices`
    (`20261009150000_prayphone_devices_realtime.sql`). The header green number
    counts waiting rows on `atlas.prayphone_call_sessions` (`initiated`,
    `dialing`, `ringing`). Authenticated callers have no insert or update.
  - Assignment tables (`navigator_assignments`, `supervisor_navigator_assignments`)
    got scoped-read RLS (writes already flow through assignment RPCs).
- **Phase 4** — locked the data-warehouse export contract (`v_dw_*`) and pipeline
  state (`dw_export_watermarks`, `fn_dw_mark_pipeline_success`) to `service_role`.
  The warehouse/Power BI connects as `service_role` (`rolbypassrls = true`).
- **Phase 5** — frontend fail-loud: `isOptionalSupabaseDataError` no longer
  classifies permission errors (`42501` / 401 / 403) as optional, so they are not
  swallowed; the single-pane bootstrap exposes an `error` surfaced as a loud
  banner instead of an empty workspace.
- **Phase 6** — converted enrollee-PHI definer views
  (`v_singlepane_enrollee_profiles`, `v_singlepane_enrollee_domain_loads`,
  `v_singlepane_enrollee_domain_load_breakdown`, `v_people_directory`) to
  `security_invoker`; enabled RLS on previously unprotected tables
  (`assessment_submissions/answers/participants` scoped to enrollment access;
  `people_role_assignments` directory-read; `counties`/`z_codes` reference read;
  `legacy_decommission_registry` service-role-only; `demo_record_tags` read-only).

- **Phase 7** — bootstrap performance + contract integrity (surfaced once a real
  browser sign-in exercised the fail-loud path):
  - **Admin RLS fast-path** (`20260530130000`): the Phase 6 `people_directory_select`
    policy calls `fn_can_access_enrollment_as_staff` per candidate person row, so
    RLS-heavy bootstrap views (`v_active_enrollment_roster`,
    `v_enrollment_assignment_board`) invoked it O(people × enrollments) times and
    exceeded the `authenticated` role's 8s `statement_timeout` (PostgREST returned
    HTTP 500, Postgres `57014`). The helper now short-circuits administrators via a
    `CASE` branch — semantics-preserving, since admins already have full staff
    access.     Measured admin roster runtime fell from ~2223ms to ~33ms; all four
    pilot roles complete within 8s with correct scope (admin 4 / navigator 2 /
    supervisor 4 / partner 0).
  - **Roster set-scope definer** (`20260720034500`): nested invoker RLS on
    `v_active_enrollment_roster` still timed out for authenticated bootstrap
    (HTTP 500 / `57014`) even after the admin CASE short-circuit. The view now
    wraps `fn_list_active_enrollment_roster()` (SECURITY DEFINER, set-based staff
    scope). Verified ~26ms for admin (11 rows), scoped navigator/supervisor rows,
    and 0 partner rows.
  - **Station-context contract** (`20260530131000`): the single-pane bootstrap
    calls `fn_get_my_navigator_station_context()`, which (with its backing
    `navigator_partner_assignments` table) had never reached this project — the RPC
    404'd (`PGRST202`) and blocked the workspace. Recreated the table (RLS: admin or
    self read; writes via the access-matrix definer RPC only) and the read-only
    `SECURITY DEFINER` resolver. The pre-existing hardened `fn_can_access_partner_scope`
    was intentionally left untouched.

- **Phase 8** — continuity hardening for cross-screen write/read parity:
  - **Config-document write scope tightening**: `app_config_documents` no longer uses
    a blanket authenticated all-write policy. Authenticated writes are constrained to
    explicit single-pane keys/prefixes, while administrators retain full write
    coverage for governed operations.
  - **Canonical referral status updates**: system administrators and `t3a` /
    `t4` / `t4plus` callers (`public_referral_intake_events_update_staff`,
    `20261115183000`) can update `public_referral_intake_events` status payloads
    for `public_landing` referral and partner-inquiry events, so queue state changes
    are persisted in the durable intake source rather than only local/session state.
  - **Regulation command validation**: `fn_save_regulation_test_submission` now
    rejects inconsistent score/threshold/pass payloads and requires score+pass on
    completed submissions, preventing contradictory test records from being stored.
  - **My Wallet task checks** (`20261116090000_wallet_task_checks.sql`,
    `20261116091000_wallet_task_checks_reason_required.sql`):
    `atlas.wallet_task_checks` is read and written directly under RLS, with no
    RPC. All four policies require `person_id = fn_current_person_id()` and
    `fn_has_permission('wallet.access')`; there is no administrator policy, so
    no signed-in user reads another person's checks. `authenticated` is granted
    `select` and `delete` on the table, `insert` on `task_key` and `task` only
    (`person_id` and `done_at` come from column defaults), and `update` on
    `reopened_at` and `reopen_reason` only. The update policy accepts open rows;
    the delete policy accepts open rows whose `done_at` is under 24 hours old. A
    check constraint rejects a reopened row with a null or blank reason.
  - **Form schedules** (`20261124060000_form_schedules.sql`):
    `atlas.form_schedules` holds the repeat rule of each form the My Wallet
    task pad schedules and no personal data. It is read and written directly
    under RLS, with no RPC. The select policy accepts every `authenticated`
    caller; the update policy requires `atlas.fn_is_system_admin()`.
    `authenticated` is granted `select`, and `update` on the nine rule columns
    only (`is_active`, `frequency`, `interval_count`, `weekdays`,
    `monthly_mode`, `month_days`, `nth_week`, `nth_weekday`, `anchor_date`);
    `form_key`, `label`, `updated_at` and `updated_by_person_id` are not
    granted, and there is no insert or delete grant. A trigger writes
    `updated_at` and `updated_by_person_id` on each update. `anon` has no
    grant.
  - **Card aging** (`20261218130000_card_aging_thresholds.sql`):
    `atlas.card_aging_thresholds` holds the event counts that move wallet
    cards `nav-001`, `nav-002`, and `nav-003` from new to used to tattered.
    It holds no personal data. It is read and written directly under RLS,
    with no RPC. The select policy accepts every
    `authenticated` caller; the update policy requires
    `atlas.fn_is_system_admin()`. `authenticated` is granted `select`, and
    `update` on `used_after` and `tattered_after` only. A trigger writes
    `updated_at` and `updated_by_person_id` on each update. `anon` has no
    grant.
  - **Sponsee rows on My Wallet**: the sponsees tab adds no policy and no RPC.
    It reads the caller's own `fn_wallet_overview.sponsorships_given`, then
    `people_tiers` and `tier_designations` (readable by every signed-in user)
    and `navigator_ips_self_assessments` / `navigator_create_sessions` filtered
    by the sponsee's `display_name`. Those two record tables already carry
    `true` read policies for `authenticated`, so the tab reads nothing a
    signed-in user could not read before. A later change that narrows those
    two policies has to keep a read path for the sponsor, or the tab prints
    `records not read`.

## Verified behavior

- Navigator `kchristiansoncallisons@gmail.com` sees their assigned enrollee
  (Elena Rodriguez, ATLAS-EX-003) and only their accessible enrollees
  (e.g. enrollee profiles scoped 4 → 2); an unrelated authenticated user sees
  zero assignment rows and no enrollee PHI.
- Administrators retain full visibility.
- `atlas.wallet_task_checks` (2026-11-16, three temporary people inside a
  transaction that was rolled back): a person with `wallet.access` inserts,
  reads, same-day deletes, and reopens with a reason their own rows only; a
  second open check of the same task, a forged `person_id`, a backdated
  `done_at`, an edit of `done_at`, a reopen with a null or blank reason, an edit
  or delete of a reopened row, and a delete of a two-day-old check are all
  refused or match zero rows; a person without `wallet.access` reads zero rows
  and cannot insert; `anon` is refused.
- `atlas.form_schedules` (2026-11-24, inside a transaction that was rolled
  back): a `t3a` caller reads the four rows, updates zero rows, and is refused
  insert and delete; `anon` is refused select; a system administrator updates
  a weekly, a monthly by day, a monthly by weekday, an hourly and an inactive
  rule, and is refused a weekly rule with no weekday, a weekday of 7, an
  interval of 0 or 100, an unknown frequency, a monthly rule with a null mode,
  with no month day, with day 32, or with a null or out-of-range week or
  weekday, a null start date, an edit of `label`, `form_key` or
  `updated_by_person_id`, and insert and delete.
- Sponsee read path (2026-11-24, three temporary people inside a transaction
  that was rolled back): a `t3a` sponsor's `fn_wallet_overview` returns their
  active and ended sponsorships with the sponsored person's id and name, and
  the sponsor reads the sponsee's `people_tiers` row and the sponsee's saved
  self-reflection and supervisor session by name.

## Known remaining hardening (follow-up)

These are tracked improvements; the app is functional and the high-severity PHI
exposures above are closed. Production go-live reviews this section explicitly —
see [production-go-live-hard-gates.md](./production-go-live-hard-gates.md) gate 3
and the inventory query in `verification/prod_commission_verify.sql` section F.

1. **Remaining `SECURITY DEFINER` reporting/ranking views** (13) — e.g.
   `v_navigator_route_candidates`, `v_county_z_code_heatmap`, `v_admin_data_quality`,
   `v_partner_station_directory`, `v_partners_page_records`,
   `v_supervisor_navigator_competency_rollup`, `v_partner_z_code_burden`,
   `v_navigator_enrollment_requests`, `v_enrollment_station_markers`. Converting
   these to `security_invoker` requires adding base-table `SELECT` grants/RLS for
   their underlying relations and reviewing scoping semantics, because some feed
   cross-partner route ranking and admin dashboards whose result sets would change.
2. **Definer functions executable by `anon`/`PUBLIC`** — command RPCs and trigger/
   sync helpers were created with the Postgres default `EXECUTE` grant to `PUBLIC`.
   Each already self-denies anonymous callers (`auth.uid()` is null), so this is
   defense-in-depth: revoke `EXECUTE` from `PUBLIC`, re-grant only to
   `authenticated` for the functions it needs (taking care to preserve grants for
   functions referenced inside RLS policy `USING` clauses).
3. **Supabase auth/storage toggles** — enable leaked-password protection; keep
   `profile-images` public listing limited to `enrollees/%` and `accounts/%`
   object prefixes (account avatars require the `accounts/%` read path).
4. **Navigator My Profile workflow grants** — tables
   `navigator_ipscc_encounter_submissions`, `navigator_ips_self_assessments`,
   `supervisor_ips_assessments`, and `navigator_create_sessions` require both
   Row-Level Security (RLS) policies **and** `GRANT` to `authenticated`. Missing
   grants surface as HTTP 403 / Postgres `42501` in the browser before RLS runs
   (fixed by `20260720010808_navigator_profile_workflow_authenticated_grants.sql`).
5. **Enrollment roster view timeouts** — `v_active_enrollment_roster` previously
   timed out under nested invoker Row-Level Security (RLS) (HTTP 500 / Postgres
   `57014`). Fixed by `20260720034500_perf_roster_security_definer_setscope.sql`:
   the view now wraps `atlas.fn_list_active_enrollment_roster()`, a STABLE
   SECURITY DEFINER function that applies administrator / navigator / supervisor
   scope set-based once instead of re-evaluating `fn_can_access_enrollment_as_staff`
   per joined row. `20261218200000_pilot_roster.sql` also keeps a roster row only
   when the enrollee's `atlas.people.status` is `active`, so a disabled pilot
   person leaves the roster. Dependent assignment/load views may still need the same pattern
   if they show the same timeout signature.
6. **Remembered workspace loads** — `20261004040625_workspace_record_revisions.sql`
   adds `atlas.fn_workspace_record_revisions()` (same staff scope as the roster,
   ids and revision hashes only) and `atlas.fn_list_active_enrollment_roster(uuid[])`
   for enrollments whose hash changed. The shell keeps the last load for the
   signed-in browser tab and skips a collection when its revisions match. Until
   that migration is applied, a refresh still paints the remembered screen and
   then runs a full reload.

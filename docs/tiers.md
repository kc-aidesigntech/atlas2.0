# Residency Tiers

The seven Residency tiers are the staff `role_key`s in `atlas.roles`. They replaced `navigator`, `supervisor`, and `administrator` in the migration set `supabase/migrations/20261104190000_tier_roles.sql` through `20261104190700_tier_partner_write_rpcs.sql`; `20261114210000_tier_capability_screen_matrix.sql` and `20261115183000_t2b_no_enrollee_access.sql` follow that set. `partner` and `enrollee` remain as non-tier roles. This page is rewritten from those migrations and from the `src/features/atlas2026` files named in each section.

Words used on this page: a **tier holder** is a person with an active `atlas.people_tiers` row. A **tier manager** is a caller for whom `atlas.fn_can_manage_tiers()` is true: a system administrator or an active `t4` / `t4plus`.

## Migrations

| File | What it does |
|------|--------------|
| `20261104190000_tier_roles.sql` | Tier role rows and constraint; remaps `navigator` / `supervisor` / `administrator` assignments to `t3a` / `t4` / `t4plus` and deletes the old rows; `people_tiers`, `tier_designations`; `fn_normalize_role_key`, `fn_tier_rank`, `fn_caller_role_keys`, `fn_is_system_admin`, `fn_can_manage_tiers`, `fn_tier_apply`, `fn_set_person_tier`, `fn_mark_tier_alum`, `fn_grant_designation`, `fn_revoke_designation`, `fn_my_tier`. |
| `20261104190100_tier_admin_fastpath.sql` | `fn_has_permission`, `fn_require_admin_claim`, `fn_access_matrix_save_person_roles`, `fn_can_access_enrollment_as_staff`, roster and revision functions, `fn_can_manage_prayphone_fleet`, `v_dw_rls_principal_scope`, and every `*_admin_*` policy call `fn_is_system_admin()`. |
| `20261104190200_tier_role_literals.sql` | Supervisor / navigator literals become tier sets; `handle_auth_user_people_sync` defaults new sign-ups to `t1`; `navigator_create_sessions.opened_by_role` and the intake-queue policies accept tier keys. |
| `20261104190300_tier_permissions.sql` | Permission keys and `role_permissions` per tier; `fn_my_permissions`. |
| `20261104190400_tier_navigation.sql` | `app_role_navigation` rows for the seven tiers; legacy rows deleted. |
| `20261104190500_tier_feature_tables.sql` | Feature tables, the T1 → T2 trigger, `referrer_person_id`, and the feature RPCs. |
| `20261104190600_tier_followups.sql` | Remaining admin predicates call `fn_is_system_admin()`; the `ends_on` rule below; `search_path` pinned on `fn_normalize_role_key` and `fn_tier_rank`; `enrollee_burden_survey_submissions.respondent_role` accepts `t2b` / `t3a` / `t4` / `t4plus` next to `navigator` / `supervisor`; covering indexes on `ips_cohort_enrollments.enrolled_by`, `people_competency_cards.card_id` / `assessment_id` / `issued_by_person_id`, `secondments.partner_id`, `tier_designations.granted_by`. |
| `20261104190700_tier_partner_write_rpcs.sql` | `fn_update_partner_station` and `fn_set_route_plan_stop_status` (partner writes gated by permission key); `fn_access_matrix_save_person_roles` closes removed assignments with `ends_on = current_date - 1`. |
| `20261114210000_tier_capability_screen_matrix.sql` | `atlas.tiers`, `capabilities`, `tier_capabilities`, `capability_permissions`, `screens`, `screen_capabilities`; `fn_tier_capability_matrix`, `fn_screen_capability_matrix`. |
| `20261115183000_t2b_no_enrollee_access.sql` | Peer Resident (`t2b`) loses enrollee access: deletes its `enrollee_profile.write` and `regulation_variables.write` grants and its `enrollee_profiles_and_regulation` capability row; removes `assigned enrollees` from its menu row; narrows `fn_wallet_caller_is_navigator`, `fn_navigator_assign_enrollment_to_self`, and `fn_navigator_unassign_enrollment_from_self` to `t3a`; narrows `enrollment_requests_staff_select` and the two `public_referral_intake_events` staff policies to `t3a` / `t4` / `t4plus`. The file raises and changes nothing when a person who holds `t2b` without `t3a` / `t4` / `t4plus` still has an open `navigator_assignments` row. |
| `20261116090000_wallet_task_checks.sql` | `atlas.wallet_task_checks`: the tasks a person checked on the My Wallet task pad; own-row Row-Level Security (RLS) policies that require `wallet.access`; column grants. |
| `20261116091000_wallet_task_checks_reason_required.sql` | Replaces the `wallet_task_checks_reopen_reason_check` constraint so a reopened check with a null reason is rejected. |
| `20261124060000_form_schedules.sql` | `atlas.form_schedules`: the repeat rule of each form the My Wallet task pad schedules; read by every signed-in user, updated by a system administrator; four rows seeded, each weekly on Monday. |
| `20261218130000_card_aging_thresholds.sql` | `atlas.card_aging_thresholds`: event counts that move wallet cards `nav-001`, `nav-002`, and `nav-003` from new to used to tattered; read by every signed-in user, updated by a system administrator; seeded at 3 and 10. |
| `20261218120000_lead_coverage_sca.sql` | `atlas.leads` gains `coverage_name`, `insurance_number`, and `sca_status`. A covered plan other than uninsured sets `sca_status` to `needed`. |
| `20261218190000_lead_monitor.sql` | A referral opens an unowned lead through `fn_intake_lead`. `fn_claim_lead` sets the owner. `fn_admit_lead` creates the enrollee after coverage and the single case agreement (SCA) are ready. Open intake events with no matching lead are backfilled. |
| `20261218200000_pilot_roster.sql` | `atlas.people.is_pilot`. Seeds one mock person at each tier and the three traditional enrollees, all marked pilot. `fn_disable_pilot_roster` sets those people inactive and closes their enrollments and assignments. Enrollee roster readers keep only people whose `status` is `active`. |

### `ends_on` rule

Readers treat an assignment as active through its `ends_on` day: `fn_has_permission`, `fn_caller_role_keys`, `fn_is_system_admin`, and `fn_my_tier` all test `ends_on is null or ends_on >= current_date`. Closers therefore write yesterday: `fn_tier_apply` (so `fn_set_person_tier` and the cohort trigger), `fn_mark_tier_alum`, and `fn_access_matrix_save_person_roles` set `ends_on = current_date - 1` on the assignments they end, so a tier closed today stops granting today.

## The seven tiers

`atlas.roles.role_name` is the label column. Purpose and advancement question come from `TIER_DEFINITIONS` in `shared/tiers.ts`.

| Key | Identity | Purpose | Advancement question |
|-----|----------|---------|----------------------|
| `t1` | T1 Candidate | Refers people in and can be sponsored into an Intentional Peer Support (IPS) Core cohort. | Am I curious? |
| `t2` | T2 Apprentice | Learns the practice inside a cohort, holds a wallet, and receives supervision. | Am I learning the practice? |
| `t2b` | T2B Peer Resident | Sits the warm line, takes respite shifts, and engages leads. | Can I hold space for others? |
| `t3` | T3 Travel Peer | Carries the practice to a host organization on a secondment schedule. | Can I carry the practice to another site? |
| `t3a` | T3A Peer Navigator | Claims pickups, plans routes, and resolves Z-code burden with enrollees. | Can I walk a route with an enrollee? |
| `t4` | T4 Supervisor | Supervises navigators and records competency assessments. | Can I grow other peers? |
| `t4plus` | T4+ Coordinator | Stewards partners, the heat map, governance, and the fleet. | Can I steward the Residency itself? |

Ladder order is `t1 < t2 < t2b < t3 < t3a < t4 < t4plus` (`atlas.fn_tier_rank`, `tierRank`).

### Legacy claims and rows

`atlas.fn_normalize_role_key` maps `administrator` → `t4plus`, `supervisor` → `t4`, `navigator` → `t3a`; any other value passes through lower-cased. The client does the same in `normalizeRoleKey` (`singlepane/domain/roles.ts`). The migration moved every `people_role_assignments` row from the three old role rows onto the tier rows, copied their `role_permissions`, and deleted the old rows. The `roles_role_key_check` constraint now allows only the seven tier keys plus `partner` and `enrollee`.

### Tier standing: `atlas.people_tiers`

One row per person: `tier_key`, `tier_status` (`active` | `alum`), `entered_at`, `left_at`, `is_lucid_employee`. Any signed-in user reads the table. Tier managers may update `is_lucid_employee` directly; every other write goes through the Remote Procedure Calls (RPCs) below.

### Pilot roster

`20261218200000_pilot_roster.sql` marks mock people with `atlas.people.is_pilot`. The staff rows are Pilot Candidate (`t1`), Pilot Apprentice (`t2`), Pilot Peer Resident (`t2b`), Pilot Travel Peer (`t3`), Pilot Peer Navigator (`t3a`), Pilot Supervisor (`t4`), and Pilot Coordinator (`t4plus`). The three traditional enrollees are Sandra Morrison, Marcus Thompson, and Elena Rodriguez, assigned to Pilot Peer Navigator and supervised by Pilot Supervisor. These rows are not Authentication (Auth) logins. `fn_disable_pilot_roster()` sets every pilot person `inactive`. `v_people_directory`, the access matrix people read, and the enrollee roster readers keep only `status = 'active'`.

### Designations: `atlas.tier_designations`

One row per `(person_id, designation)`; `designation` is `warmline_operator`, `mentor`, or `group_facilitator`. `fn_grant_designation` requires the target to hold an active tier at `t2b` or higher.

## Who gets to do what

### System administrator

`atlas.fn_is_system_admin()` is true when the JavaScript Object Notation (JSON) Web Token (JWT) claim `app_metadata.atlas_role` normalizes to `t4plus`, or the caller holds an active `t4plus` assignment. `fn_has_permission` returns true for a system administrator before it reads any exception or grant, so `t4plus` passes every key, not only the seeded ones. `fn_require_admin_claim` raises unless `fn_is_system_admin()` is true.

### Permission check order

`atlas.fn_has_permission(key)`: system administrator → true; no person row → false; active `deny` exception in `user_permission_exceptions` → false; active `allow` exception → true; otherwise true when an active `people_role_assignments` row joins to `role_permissions` for that key.

`atlas.fn_my_permissions()` returns every `permission_key` for a system administrator, otherwise each key for which `fn_has_permission` is true. The client calls it once per session (`tierRepository.ts` → `useViewerPermissions.ts`) and falls back to `TIER_PERMISSION_SEED` in `shared/tiers.ts` when the RPC fails or when the pane shows a role other than the account's primary role.

### Permission table (`20261104190300_tier_permissions.sql`, `20261115183000_t2b_no_enrollee_access.sql`)

| Permission key | Tiers |
|----------------|-------|
| `referral.submit` | t1, t2, t2b, t3, t3a, t4, t4plus |
| `sponsorship.receive` | t1, t2 |
| `sponsorship.give` | t2b, t3, t3a, t4, t4plus |
| `wallet.access` | t2, t2b, t3, t3a, t4, t4plus |
| `competency_cards.view` | t2, t2b, t3, t3a, t4, t4plus |
| `supervision.receive` | t2, t2b, t3, t3a, t4, t4plus |
| `supervision.give` | t4, t4plus |
| `leads.engage` | t2b, t3a, t4, t4plus |
| `warmline_agent.access` (name kept) | t2b, t3a, t4, t4plus |
| `respite_shifts.take` | t2b, t3a, t4, t4plus |
| `enrollee_profile.write` | t3a, t4, t4plus |
| `regulation_variables.write` | t3a, t4, t4plus |
| `pickup.claim` | t3a |
| `route_plan.write` | t3a |
| `z_burden.resolve` | t3a |
| `secondment_schedule.view` | t3 |
| `partner_profile.write` | t4plus |
| `partner_milestones.write` | t4plus |
| `heatmap.view` | t4plus |
| `heatmap.toggle` | t4plus |
| `partner_capacity_submissions.read` / `.write` / `.delete` | partner (unchanged), t4plus |

### Tier sets inside rewritten functions (`20261104190200_tier_role_literals.sql`, `20261115183000_t2b_no_enrollee_access.sql`)

Functions that compared `supervisor` or `navigator` now read `atlas.fn_caller_role_keys()` (active assignments plus the `atlas_role` / `atlas_roles` claims, normalized). "Supervisor" is `t4`, `t4plus`. "Navigator" is one of two sets, by what the function opens:

- **Supervised person: `t3a`, `t2b`.** `fn_supervisor_claim_navigator` (its target must hold one of the two) and `fn_wallet_navigator_claim_cards` (the people it lists). The `navigator_create_sessions.opened_by_role` check allows `t2b`, `t3a`, `t4`, `t4plus`, `navigator`, `supervisor`.
- **Enrollee work: `t3a` only.** `fn_wallet_caller_is_navigator` (so `fn_wallet_enrollee_claim_cards`), `fn_navigator_assign_enrollment_to_self` (so `fn_claim_referral_queue_to_enrollment`), and `fn_navigator_unassign_enrollment_from_self`. A `t2b` caller gets `navigator role required` (`42501`). The `enrollment_requests_staff_select` policy and the two `public_referral_intake_events` staff policies accept `t3a`, `t4`, `t4plus`; the public insert policy is unchanged, so a `t2b` still submits a referral.

Peer Resident (`t2b`) holds no enrollee access. `fn_can_access_enrollment_as_staff` is still decided by an open `navigator_assignments` row, and the two administrator functions that write that row (`fn_access_matrix_save_enrollment_navigator`, `fn_assignment_assign_enrollment_navigator`) do not check the target's tier; the administrator pickers list `t3a` people only (see **Role model files**).

## Menus per tier (`20261104190400_tier_navigation.sql`, `20261115183000_t2b_no_enrollee_access.sql`)

`atlas.app_role_navigation` on surface `singlepane`, `top_menus` column. `action_menus` and `metadata` for `t3a`, `t4`, and `t4plus` were copied from the `navigator`, `supervisor`, and `administrator` rows when those existed; `t1`–`t3` have empty `action_menus`.

| Tier | `top_menus` |
|------|-------------|
| `t1` | refer |
| `t2` | refer, my wallet |
| `t2b` | refer, my wallet, leads, warm line, respite shifts, sponsorships |
| `t3` | refer, my wallet, secondment schedule, sponsorships |
| `t3a` | refer, my wallet, assigned enrollees, requests to enroll, leads, warm line, respite shifts, route planning, my station, county commons, scribe, sponsorships |
| `t4` | `t3a` list + assigned navigators, navigator assessments, team burden, cohorts, competency cards, fleet |
| `t4plus` | `t4` list + partners, system operations, governance |

The top bar lists every `t4` menu and partners. System operations and governance stay behind the extra admin controls item. Team burden uses the same supervisor strip for `t4` and `t4plus`.

Fallback `action_menus` when no legacy row existed: `t3a` route planning, log contact, append route step, escalate risk; `t4` record navigator assessment, append route step, confirm milestone; `t4plus` route planning, set policy threshold, approve route template, audit event logs.

## Feature tables (`20261104190500_tier_feature_tables.sql`)

Every table has RLS enabled with the same pattern: the person named on the row reads it; holders of the feature's permission key read and write; `fn_is_system_admin()` does everything. `wallet_task_checks` differs: only the person named on the row reads or writes it. `form_schedules` and `card_aging_thresholds` differ: every signed-in user reads them and only `fn_is_system_admin()` updates them.

| Table | Columns of note | Read | Write |
|-------|-----------------|------|-------|
| `sponsorships` | `sponsor_person_id`, `sponsored_person_id`, `status` (`active` \| `ended`), `started_at`, `ended_at`, `note`. One active row per pair (partial unique index). | sponsor, sponsored, `sponsorship.give` | `sponsorship.give` where the caller is the sponsor |
| `ips_cohorts` | `name`, `starts_on`, `ends_on`, `status` (`planned` \| `active` \| `completed`) | enrolled person, `supervision.give` | `supervision.give` |
| `ips_cohort_enrollments` | `cohort_id`, `person_id`, `enrolled_at`, `enrolled_by`, `status` (`enrolled` \| `completed` \| `withdrawn`); unique `(cohort_id, person_id)` | self, `supervision.give` | `supervision.give` |
| `competency_cards` | catalog: `card_key`, `title`, `description`, `tier_min`. Seeded: `ips_core_complete`, `co_reflection`, `relational_practice` (t2); `hospitality`, `warmline_operator`, `group_facilitation` (t2b); `navigation_systems` (t3a); `supervision_practice` (t4) | any signed-in user | `supervision.give` |
| `people_competency_cards` | `person_id`, `card_id`, `earned_at`, `issued_by_person_id`, `assessment_id` → `navigator_competency_assessments`, `note`; unique `(person_id, card_id)` | self, `competency_cards.view`, `supervision.give` | `supervision.give` |
| `respite_shifts` (compatibility view of `shift_slots`) | `person_id`, `site`, `starts_at`, `ends_at`, legacy `status` (`scheduled` \| `completed` \| `cancelled`) | uses the underlying respite slot policies | read-only |
| `secondments` | `person_id`, `host_organization`, `partner_id`, `starts_on`, `ends_on`, `status` (`planned` \| `active` \| `completed` \| `cancelled`) | self, `secondment_schedule.view`, `supervision.give` | `supervision.give` |
| `secondment_schedule` | `secondment_id`, `day_of_week` (0 Sunday – 6 Saturday), `starts_time`, `ends_time`, `location` | seconded person, `secondment_schedule.view`, `supervision.give` | `supervision.give` |
| `leads` | `person_id` (nullable), `display_name`, `phone`, `email`, `source`, `stage` (`new` \| `contacted` \| `engaged` \| `referred` \| `closed`), `owner_person_id`, `notes`, `last_contact_at`, `coverage_name`, `insurance_number`, `sca_status` (`needed` \| `cleared` \| null), `intake_record_id` | the lead's own person, the owner, `leads.engage` | `leads.engage` |
| `wallet_task_checks` | `person_id` (default `fn_current_person_id()`), `task_key`, `task` (jsonb), `done_at`, `reopened_at`, `reopen_reason` (both set or both null). One open row per `(person_id, task_key)` (partial unique index). | the person on the row, with `wallet.access`. No `supervision.give` read and no `fn_is_system_admin()` policy. | the person on the row, with `wallet.access`: insert `task_key` and `task`; update `reopened_at` and `reopen_reason` on an open row; delete an open row whose `done_at` is under 24 hours old |
| `form_schedules` | `form_key` (primary key: `ipscc_encounter`, `self_reflection`, `create_session`, `supervisor_weekly_review`), `label`, `is_active`, `frequency` (`hourly` \| `daily` \| `weekly` \| `monthly`), `interval_count` (1 – 99), `weekdays` (0 Sunday – 6 Saturday), `monthly_mode` (`day_of_month` \| `nth_weekday`), `month_days` (1 – 31), `nth_week` (1 – 4, -1 last), `nth_weekday`, `anchor_date`, `updated_at`, `updated_by_person_id` (both written by a trigger). A weekly row holds at least one weekday; a monthly row holds its mode and that mode's days. | any signed-in user | `fn_is_system_admin()`: update of the nine rule columns from `is_active` through `anchor_date`. No insert or delete for `authenticated`. |
| `card_aging_thresholds` | `card_number` (`nav-001` \| `nav-002` \| `nav-003`), `label`, `used_after` (≥ 1), `tattered_after` (greater than `used_after`), `updated_at`, `updated_by_person_id` (both written by a trigger). Seeded at 3 and 10. | any signed-in user | `fn_is_system_admin()`: update of `used_after` and `tattered_after`. No insert or delete for `authenticated`. |

`public_referral_intake_events.referrer_person_id` (nullable, → `atlas.people`) records who made the referral so it counts toward that person's sponsorship record. A partner or public referral still writes that intake event, and `fn_intake_lead` also opens an unowned `leads` row from the same submission. Pickup claims the lead. Admission creates the enrollee.

### T1 → T2 cohort trigger

`trg_ips_cohort_enrollments_advance_tier` runs after each insert into `ips_cohort_enrollments`. When the enrolled person's `people_tiers` row is active `t1`, it calls `atlas.fn_tier_apply(person_id, 't2')`. Any other standing (no row, alum, or `t2` and above) is left as is.

### Alum

`fn_mark_tier_alum` sets `tier_status = 'alum'` and `left_at`, keeps `tier_key`, and closes every open tier role assignment with `ends_on = current_date - 1`. Permissions seeded on the tier stop applying the same day; the wallet prints the alum label (`T2 Alum`, `T3A Alum`, …) with a yellow `alum` pill. `fn_set_person_tier` on an alum re-activates them on the given tier.

### Badge and ribbon

From `shared/tiers.ts`: the **badge** is earned by an active tier at or above `t2`. The **ribbon** is earned by an active tier at or above `t2`, or by an active `t1` whose `is_lucid_employee` is true. Alum earns neither.

The circle beside the wallet name uses the [position palette](../src/features/atlas2026/assets/color-coding-of-positions.png): `t1` white, `t2` yellow, `t2b` red, `t3` green, `t3a` blue, `t4` purple, and `t4plus` black. The label is black on white, yellow, and red; it is white on the four darker fills. The palette does not change who earns the badge or the colors of the status and ribbon pills.

## RPCs

All are `security definer`. Most resolve the caller through `atlas.fn_current_person_id()` and are granted to `authenticated`. `fn_intake_lead` is also granted to `anon` and cannot set an owner.

| RPC | Caller | Does |
|-----|--------|------|
| `fn_set_person_tier(target_person_id, tier_key)` | tier manager | Writes the role assignment and the `people_tiers` row together: other open tier assignments close with `ends_on = current_date - 1`, the new tier assignment becomes the only primary, the tier row is created or moved to `active`. |
| `fn_mark_tier_alum(target_person_id)` | tier manager | See **Alum** above. |
| `fn_grant_designation(target_person_id, designation)` | tier manager | Inserts a `tier_designations` row; target must hold an active tier at `t2b` or higher. Duplicate grants are ignored. |
| `fn_revoke_designation(target_person_id, designation)` | tier manager | Deletes that row. |
| `fn_my_tier()` | any signed-in | One row: `tier_key`, `tier_status`, `is_lucid_employee`, `designations text[]`. Falls back to the highest active tier assignment when no `people_tiers` row exists; zero rows when the caller holds no tier. |
| `fn_my_permissions()` | any signed-in | The caller's permission keys (see **Permission check order**). |
| `fn_enroll_in_cohort(cohort_id, target_person_id)` | system admin or `supervision.give` | Inserts the enrollment (returns the existing id when the pair exists); the trigger then advances an active `t1` to `t2`. |
| `fn_create_sponsorship(sponsor_person_id, sponsored_person_id)` | `sponsorship.give` naming self as sponsor; system admin or `supervision.give` naming anyone | Inserts an active sponsorship; returns the existing active row's id when there is one. |
| `fn_issue_competency_card(target_person_id, card_id, assessment_id default null)` | system admin or `supervision.give` | Inserts the `people_competency_cards` row; on an existing pair keeps `earned_at` and refreshes `issued_by_person_id` and `assessment_id`. `assessment_id` must be an assessment of the target. |
| `fn_upsert_lead(payload jsonb)` | system admin or `leads.engage` | Inserts (owner defaults to caller; `display_name` required) or, when `id` is present, updates only the keys present in the payload. `coverage_name` other than `uninsured` sets `sca_status` to `needed` when it is empty. Stage `referred` is rejected; admission writes that stage. |
| `fn_intake_lead(payload jsonb)` | anon or authenticated | Inserts one unowned lead (`display_name` required). A repeated `intake_record_id` returns the lead already opened from that referral. The caller cannot set an owner. |
| `fn_claim_lead(lead_id uuid)` | system admin or `leads.engage` | Sets `owner_person_id` to the caller when the lead is unowned or already owned by the caller. Referred and closed leads are refused. |
| `fn_admit_lead(lead_id uuid)` | lead owner, or system admin | Refuses unless coverage is recorded, an insurance number is present unless the plan is uninsured, and the SCA is cleared unless the plan is uninsured. Creates or reuses the person, enrollee, and active enrollment, sets `person_id` and `stage = 'referred'`, and assigns the enrollment to the owner when the owner's active tier is `t3a`, `t4`, or `t4plus`. A `t2b` owner leaves the enrollment unassigned. |
| `fn_disable_pilot_roster()` | system admin | Sets every `people.is_pilot` row to `inactive`, cancels those enrollees' active enrollments, ends their open navigator and supervisor assignments, closes open role assignments with `ends_on = current_date - 1`, and marks active pilot tiers alum. Returns the number of people newly set inactive. |
| `fn_wallet_overview()` | any signed-in | One JSON document for the caller's own rows; no permission key beyond being signed in. |
| `fn_update_partner_station(target_station_id, payload jsonb)` | system admin or `partner_profile.write` | Updates `station_name`, `capacity_total`, `capacity_available` on one `partner_stations` row from the payload keys present (empty name or negative capacity raises); returns the row as JSON. |
| `fn_set_route_plan_stop_status(target_stop_id, next_status)` | system admin or `partner_milestones.write` | Sets `route_plan_stops.status` to `planned`, `active`, `completed`, or `blocked`; returns the row as JSON. |

`fn_access_matrix_save_person_roles(target_person_id, target_role_keys[])` (system admin via `fn_require_admin_claim`) normalizes legacy literals, closes open assignments not in the request with `ends_on = current_date - 1`, inserts the missing ones, and marks the highest-ranked tier key primary (rank-0 keys `partner` / `enrollee` sort after tiers, then alphabetically).

`fn_wallet_overview()` shape:

```json
{
  "tier": { "tier_key": "t2b", "tier_status": "active", "is_lucid_employee": false, "designations": ["warmline_operator"] },
  "competency_cards": [{ "card_key": "", "title": "", "earned_at": "" }],
  "sponsorships_given": [{ "id": "", "sponsored_person_id": "", "sponsored_display_name": "", "status": "", "started_at": "", "ended_at": null }],
  "sponsorships_received": [{ "id": "", "sponsor_person_id": "", "sponsor_display_name": "", "status": "", "started_at": "", "ended_at": null }],
  "respite_shifts": [{ "id": "", "site": "", "starts_at": "", "ends_at": "", "status": "" }],
  "secondments": [{ "id": "", "host_organization": "", "partner_id": null, "starts_on": "", "ends_on": null, "status": "",
                    "schedule": [{ "day_of_week": 0, "starts_time": "", "ends_time": "", "location": null }] }],
  "leads_owned_count": 0
}
```

`tier` is `null` when `fn_my_tier()` returns no row. Each list is `[]` when empty.

## Client

### Role model files

- `shared/tiers.ts` — tier keys, metadata, `TIER_PERMISSION_SEED`, badge/ribbon rules. Imports nothing else from the feature.
- `singlepane/domain/roles.ts` — legacy alias table, `normalizeRoleKey`, `isSystemAdmin` (`t4plus`), `isSupervisorTier` (`t4`, `t4plus`), `isNavigatorTier` (`t3a`: carries enrollees, renders the navigator shell, and is the list the administrator enrollee pickers offer), `isSupervisorClaimableTier` (`t3a`, `t2b`: the people a supervisor claims, the supervisor-to-navigator matrix rows, and the warm-line toggle a supervisor sets), `workspaceExperience` (`administrator` | `supervisor` | `navigator` | `partner` | `member`; `member` covers `t1`, `t2`, `t2b`, `t3`). These two files are the only places role literals are compared.
- `singlepane/data-access/tierRepository.ts` — every call to the tier RPCs and the `people_tiers` / `tier_designations` reads.
- `singlepane/hooks/useViewerPermissions.ts` — `hasPermission(key)`; `permissionSource` is `rpc` or `tier-defaults`. `hasPermission` returns true for every key when the pane role is `t4plus`.
- `admin/components/TierStandingEditor.tsx` — the tier picker (`fn_set_person_tier`), **mark alum** (`fn_mark_tier_alum`), the Lucid employee checkbox (`people_tiers.is_lucid_employee`), and designation chips (`fn_grant_designation` / `fn_revoke_designation`; chips are enabled only for an active tier at `t2b` or higher). Rendered on the Admin Directory editor and the person-to-tier matrix; rows without a database person id are read-only.

### Menu label → screen id

`TIER_MENU_SCREEN_IDS` in `singlepane/data-access/singlePaneBootstrapRepository.ts` maps each stored `top_menus` label to the `activeMenu` screen id. Tier rows use the screen ids directly; older labels map onto existing screens (`assigned enrollees` → `enrollees`; `requests to enroll`, `assigned navigators`, `navigator assessments`, `my profile` → `my wallet`; `referral portal` → `refer`; `heat map` → `county commons`). The same file hides `warm line` unless the agent origin is configured and `fn_can_access_warmline_agent` is true, and hides `county commons` while the constant `SHOW_COUNTY_COMMONS` is `false` — which it is today, so the heat map menu is not shown for any tier.

### My Wallet (`singlepane/components/MyWalletPanel.tsx`)

One panel for every tier. `MyWalletPanel` builds the data and `myWallet/WalletLayout.tsx` prints it: the top band, then two columns. The dev-only page `/prototype/wallet` (`singlepane/prototypes/walletLayout/`) prints the same `WalletLayout` from fixtures.

**Top band.** The identity header (`myWallet/WalletTierHeader.tsx`) beside the load chart (`RadialLoadChart`). The header prints the avatar, name, `Tier: <identity or alum label>` (or `no tier on record`), the `active` / `alum` pill, the badge (`ZCodeBadge` with the tier code) when `earnsBadge`, a `ribbon` pill when `earnsRibbon`, a `Lucid employee` pill, one pill per designation, the tier purpose line, organization, email, and the meta lines: `Assigned enrollees` count when `enrollee_profile.write`; `Competency cards` count when the viewer holds `competency_cards.view` and either the tier seeds that key or a card has been earned. The tier row from `fn_my_tier` wins; the pane role stands in when the account holds no tier row. `useWalletOverview` (`singlepane/hooks/useWalletOverview.ts`) calls `loadWalletOverview` → `fn_wallet_overview` for the competency card count and `loadWalletPickupCounts` for the two pickup counts below (`singlepane/data-access/walletRepository.ts`).

**Column 1, `load your cards`** (`myWallet/WalletCardsColumn.tsx`). Three cards stay in view; the rest of the list scrolls. The task pad in column 2 stretches to that same height. A press on a card opens its form in an overlay. Card rows come from `myWallet/walletCards.ts`.

The three numbered cards age by use. `nav-001` counts saved Intentional Peer Support Core Competencies (IPSCC) encounters, `nav-002` counts saved self-reflections, and `nav-003` counts saved Connect, Recognize, Encourage, Acknowledge, Train, and Empower (C.R.E.A.T.E.) sessions (seed records are left out). Below `used_after` the face is new, at that count it is used, and at `tattered_after` it is tattered. The faces live in `singlepane/assets/navigation-cards/aging/`. Thresholds are read from `atlas.card_aging_thresholds` (`useCardAgingThresholds`). The wallet prints these three cards only. Weekly review, assessment rollup, and C.R.E.A.T.E. reflection review are pad tasks from the scheduled rhythms, not cards.

| Card | Shown to | Overlay |
|------|----------|---------|
| `enrollee` / `ipscc` — the Intentional Peer Support Core Competencies (IPSCC) point-of-care survey | every wallet | `myWallet/NavigatorCardOverlay.tsx` → `NavigatorIpsccFeedbackSection` |
| `self-reflection` / `ips` | every wallet | `NavigatorCardOverlay` → `NavigatorSelfAwarenessSection` |
| `supervisor c.r.e.a.t.e.` / `sessions` — Connect, Recognize, Encourage, Acknowledge, Train, and Empower (C.R.E.A.T.E.) | every wallet | `NavigatorCardOverlay` → `CreateSessionDesk` with its history |

**Column 2, `advance some routes`** (`myWallet/WalletRoutesColumn.tsx`). A row of person circles (`PersonCircleButton`) for the viewer's assigned enrollees, printed only with `enrollee_profile.write`; a press filters the pad to that person. A plus button beside the circles opens `myWallet/WalletAssignmentsOverlay.tsx`: the enrollee claim circles and weekly regulation review badge (`NavigatorMyProfilePanel`) with `enrollee_profile.write`, and the navigator claim circles (`supervisorProfile/SupervisorNavigatorClaims.tsx`) with `supervision.give`. Below that is the task pad (`myWallet/LegalPad.tsx`) with its tabs.

Tabs and row flags (`WALLET_TABS` in `singlepane/domain/walletTasks.ts`): `all` (white), `enrollees` (green, only with `enrollee_profile.write`), `leads` (blue), `sponsees` (yellow), `supervision` (orange). `tasksForViewer` removes every task whose category tab the viewer is not shown, so a viewer without `enrollee_profile.write` is given no enrollee task. A row whose task has a category prints that category's colour flag at its right end.

Tasks (`buildWalletTasks` in `singlepane/domain/walletTaskBuilder.ts`). Each form reads its repeat rule from `atlas.form_schedules` (see **Form timing** below). A form is due when its rule has an occurrence that has begun and no record was saved at or after the start of the latest such occurrence. Records whose id is written by a seed builder in `singlepane/domain/ipsccSeeds.ts` (`isSeedProgramRecordId`) are left out before the builder runs.

| Task | Built for | Due when | Tab |
|------|-----------|----------|-----|
| IPSCC with one enrollee | `enrollee_profile.write`, one per assigned enrollee | no saved encounter record for that enrollee since the latest `ipscc_encounter` occurrence began | enrollees |
| Mental Health Self-Care Agency (MH-SCA) / Stress Vulnerability Scale (SVS) instrument | `enrollee_profile.write`, one per missing instrument on an open weekly regulation review | the review is open (cadence set under `Forced regulation review` on the admin assessments screen, not in `form_schedules`) | enrollees |
| self-reflection | `enrollee_profile.write` or `supervision.receive` | no saved self-reflection since the latest `self_reflection` occurrence began | none |
| supervisor C.R.E.A.T.E. session | `supervision.receive` without `supervision.give` | no closed session naming the viewer since the latest `create_session` occurrence began | supervision |
| weekly review of one navigator; C.R.E.A.T.E. session with one navigator | `supervision.give`, one each per navigator the viewer has claimed | no saved review by the viewer for that navigator since the latest `supervisor_weekly_review` occurrence began; no closed session by the viewer for that navigator since the latest `create_session` occurrence began | supervision |
| pick up leads | `leads.engage` | `atlas.leads` rows the caller can read with no owner and `stage` not `closed` (count > 0). A press opens the leads screen. | leads |
| follow one owned lead | `leads.engage`, one per lead the viewer owns whose stage is not `closed` or `referred` | coverage is missing, a covered plan still needs an SCA, or the agreement is cleared and the lead is ready to admit | leads |
| pick up respite shift | `respite_shifts.take` | Unassigned, uncompleted `respite` slots the caller can read with `status = 'open'` and `ends_at` in the future (count > 0) | none |

A press on a weekly review row opens `SupervisorProfileOverlay` on that navigator's review, and the overlay also prints the navigator assessment rollup. A press on a supervisor C.R.E.A.T.E. session row opens the session desk and the reflection review for that navigator. A press on a lead follow-up row opens that lead. Saving the record removes the row. After admission the lead leaves the pad. If the viewer is the assigned navigator, the Intentional Peer Support Core Competencies (IPSCC) and regulation-review tasks for that enrollee start from `atlas.form_schedules`.

No task is written for the `sponsees` tab; it prints the viewer's sponsees (see **Sponsees** below), or `nothing on this tab` when there are none. The task kinds `contact_bridgeline` and `follow_up` exist in `walletTasks.ts` and are written only by the prototype fixtures.

A form task's id ends with the key of the occurrence it is due for: the occurrence's local date (`2026-11-23`), or for an hourly rule the Coordinated Universal Time (UTC) hour the occurrence began (`2026-11-23T20`). An instrument task's id ends with the Monday of the current local week and a pickup task's id ends with the current local day. Saving the form's record removes its task from the pad without a check. A check is stored under the task id, so a check made for one occurrence does not check the next.

**Form timing** (`singlepane/domain/formSchedule.ts`, `singlepane/data-access/formScheduleRepository.ts`, `singlepane/hooks/useFormSchedules.ts`). `latestOccurrence(schedule, now)` returns the start of the latest occurrence at or before `now`, in the viewer's local time, and nothing before `anchor_date` or for a row with `is_active` false.

| `frequency` | An occurrence begins |
|-------------|----------------------|
| `hourly` | every `interval_count` hours, counted from local midnight on `anchor_date` |
| `daily` | at local midnight every `interval_count` days, counted from `anchor_date` |
| `weekly` | at local midnight on each day in `weekdays`, in every `interval_count`th week counted from the week of `anchor_date`; a week runs Monday through Sunday |
| `monthly`, `day_of_month` | at local midnight on each day in `month_days`, in every `interval_count`th month counted from the month of `anchor_date`; a day past the month's end falls on its last day |
| `monthly`, `nth_weekday` | at local midnight on the `nth_week` (first – fourth, or last) `nth_weekday` of every `interval_count`th month |

`useFormSchedules` reads the table once when its component mounts. Until the table answers, and when it cannot be read (local mode, or a database without the table), the rules are `DEFAULT_FORM_SCHEDULES`: every form weekly on Monday from `2026-01-05`, the same as the seeded rows. With an hourly rule in the set, `useBusinessDayClock` also re-reads the time at the top of each hour.

The rules are edited on the admin `assessments` screen in the `Form timing` card (`admin/components/AdminFormSchedulesCard.tsx`): the four forms on the left, each with its rule as a sentence (`describeFormSchedule`); on the right the chosen form's `scheduled` checkbox, `repeats every` count and unit, start date, weekday buttons for a weekly rule, and day-of-month buttons or the which-weekday pair for a monthly rule. `save timing` updates the one row; `formScheduleProblem` names an incomplete rule and disables the button. The card prints `The schedule table was not read` and disables saving when the rules came from the defaults. The `Interval assessment rules` and `Forced regulation review` cards on the same screen keep their own cadence settings and do not read `form_schedules`. The `Card aging` card on the same screen (`admin/components/AdminCardAgingCard.tsx`) edits `used_after` and `tattered_after` for `nav-001`, `nav-002`, and `nav-003`. `save thresholds` updates one row. The card prints `The aging table was not read` and disables saving when the numbers came from the defaults.

**Sponsees** (`singlepane/hooks/useWalletSponsees.ts`, `singlepane/domain/walletSponsees.ts`, `myWallet/SponseeDialog.tsx`). The `sponsees` tab prints one row per person with an `active` row in `fn_wallet_overview.sponsorships_given`, above that tab's tasks: an arrow, the person's name and tier, and `<n> due`, `nothing due`, or `records not read`. The person circles do not filter these rows. A press opens `SponseeDialog`: the sponsorship's start date; the identity header (`WalletTierHeader`) with the sponsee's name, tier line, status pill, badge, ribbon, designations and tier purpose, and no organization, email or meta lines; and a pad of the sponsee's due forms. The pad's checkboxes take no press, and the sponsee's own checks are not read (`wallet_task_checks` is own-row only).

For each sponsee the hook reads `people_tiers` and `tier_designations` by person id (`loadPersonTierRecords`) and the saved self-reflections and supervisor sessions by name (`loadSponseeFormRecords`: `navigator_ips_self_assessments` and `navigator_create_sessions` where `navigator_name` is the sponsee's `display_name`; both tables key a record by name). `buildSponseeTasks` then builds the self-reflection and supervisor C.R.E.A.T.E. session tasks under the same `form_schedules` rules, for a sponsee whose active tier seeds `supervision.receive` (`t2` and above). A Candidate (`t1`) has no form, so the pad prints `no form is due`. A record saved under a name that differs from the sponsee's `display_name` is not matched, and that form prints as due.

Checks (`singlepane/domain/walletTaskChecks.ts`, `singlepane/hooks/useWalletTaskChecks.ts`, `singlepane/data-access/walletTaskCheckRepository.ts`). The business day is the local calendar day; `useBusinessDayClock` re-reads the time at local midnight and when the tab becomes visible.

- A press on an unchecked row inserts a row in `atlas.wallet_task_checks` (`task_key` = the task id, `task` = the task as printed). The row stays on the pad, checked, for the rest of that day.
- A press on a row checked the same day deletes that row. No reason is asked.
- From the next day the check is listed in the completed dialog (`myWallet/CompletedTasksDialog.tsx`, opened by the history button at the pad's top right). Unchecking there requires a reason and updates the row's `reopened_at` and `reopen_reason`; the row is kept and no longer listed.
- When the table cannot be read (local mode, or a database without the table) the checks are held in component state and the column prints `checked tasks are kept on this page only, until it reloads`.

**Shift planner** (`singlepane/components/shiftPlanner/`). The notebook and the Respite shifts screen share `atlas.shift_slots`: `open` (nobody holds it), `covered` (scheduled), or `offered` (still held until someone takes it). Release clears the holder immediately. Completion records `completed_at` without removing the holder, notes, or reports; completed shifts remain in respite history but leave the active planner.

`20261218210000_calendar_legacy_roster.sql` keeps each original respite row in the read-only `atlas.respite_shifts_legacy` archive with its `mapped_slot_id`. Matching site (ignoring case and outer spaces), start, end, holder, and state map to one slot; distinct notes are retained. The migration stops on ambiguous groups, conflicting holders, identifier collisions, or conflicting bookings and reports the affected identifiers. Review those records before retrying; run the migration in one transaction. Rehearse on a disposable pre-cutover database with `psql -f verification/calendar_legacy.sql`.

Respite slots use `respite_shifts.take`. Warm-line slots use `warmline_agent.access`. Neither gate reads the `warmline_operator` designation. `supervision.give` publishes slots, logs callouts and no-call no-shows, and reads reports. A huddle flashes red 10 minutes after the shift starts. An end of the day (EOTD) report flashes red 30 minutes before the end and is due 10 minutes before the end. A coordinator (t4plus) does not get the my-shifts tab. The person who offered a shift can take it back while they are still the assignee. Both forms open only while now is inside a shift the viewer holds. `it_sucked` and `confused` set `supervision_flag`.

Three callouts, or one no-call no-show, writes `atlas.shift_schedule_standing.status = schedule_removed`: future slots the person did not source go back to open, and they can publish only a stay sourced by themselves. A no-show on one of those stays writes `separation_recommended`. The account and the tier are not changed. Unavailability hides nothing on the calendar; it blocks a take and skips the notice. Notices land on the offers tab (open shifts, swaps, designation offers, secondment offers). Contracts: [sql-rpc-contracts.md](./sql-rpc-contracts.md).

The wallet no longer prints these sections; each record is read where the table says.

| Former wallet section | Where it is read now |
|-----------------------|----------------------|
| `my sponsor` | `sponsorships` screen |
| `people I sponsor` | the `sponsees` tab of the task pad; the `sponsorships` screen still lists them and holds the start and end actions |
| `secondment schedule` | `secondment schedule` screen |
| `respite shifts` | `respite shifts` screen |
| `leads` owned count and **open leads** button | `leads` screen |
| `competency cards` list | the count stays on the top band; the list is not printed for the holder |
| `my supervisor` | not printed |
| route board, IPSCC strain chart, competency dashboard, supervisor competency panel | not printed; the strain rows still print in the self-reflection overlay and the per-navigator competency in the weekly review overlay |

### Capability screens (`singlepane/components/tierFeaturePanels/`)

`SinglePaneWorkspace.tsx` renders `TierFeatureScreen` when `activeMenu` is one of `TIER_FEATURE_SCREEN_IDS` and the pane role is not `partner`. These screens and My Wallet render without a selected enrollee, so `t1`, `t2`, `t2b`, and `t3` shells open them. Each panel shows `TierFeatureNoAccess` (the message names the key) when its boolean is false. Reads and writes live in `singlepane/data-access/tierFeatureRepository.ts`.

| Screen id | Panel | Permission key(s) | Writes |
|-----------|-------|-------------------|--------|
| `leads` | `LeadsPanel` | `leads.engage` | `fn_upsert_lead` for create and edit; `fn_claim_lead` to pick up an unowned lead; `fn_admit_lead` for refer for scheduling |
| `respite shifts` | `RespiteShiftsPanel` | `respite_shifts.take` | `fn_respite_self_schedule` schedules the caller, `fn_shift_take` claims an open or offered slot, and `fn_respite_finish_or_release` completes or releases a slot the caller holds |
| `secondment schedule` | `SecondmentSchedulePanel` | `secondment_schedule.view` | none (read-only) |
| `partners` | `PartnersPanel` | `partner_profile.write` (station name and capacities), `partner_milestones.write` (stop status); no-access when neither | `fn_update_partner_station`; `fn_set_route_plan_stop_status`. Station list is `v_partner_station_directory`; stops are `route_plan_stops` for the station. **open organizations** jumps to the admin `system operations` screen (administrator experience only). |
| `cohorts` | `CohortsPanel` | `supervision.give` | insert into `ips_cohorts` under RLS; `fn_enroll_in_cohort` (trigger advances `t1` → `t2`) |
| `sponsorships` | `SponsorshipsPanel` | `sponsorship.give` (create as self, end own) or `sponsorship.receive` (view rows where sponsored); no-access when neither | `fn_create_sponsorship`; update `sponsorships.status` to `ended` with `ended_at` under RLS |
| `competency cards` | `CompetencyCardsPanel` | `supervision.give` | `fn_issue_competency_card`, optionally linked to one of the person's `navigator_competency_assessments` |

### Other gating points

All in `singlepane/shell/SinglePaneWorkspace.tsx` unless noted; `hasPermission` comes from `useViewerPermissions`.

| Key | Where | Effect |
|-----|-------|--------|
| `referral.submit` | `canUseReferralPortal` | The `refer` screen opens for any tier holding the key; `partner` keeps its own referral screen. |
| `pickup.claim` | `canClaimPickup` (also requires `viewerCanUseAssignmentActions`) | The wallet's pickup claim toggles and the enrollee assignment board toggles stay read-only without it. |
| `route_plan.write` | `canWriteRoutePlan`, `handleAssignCandidate` | Without the key a route candidate is highlighted but no assignment is saved. |
| `z_burden.resolve` | `canResolveZBurden` | The Z-code resolution overlay's `onToggleResolution` rejects with a message instead of writing; `EnrolleeZCodeOverridePanel.canEdit` is false. |
| `heatmap.view`, `heatmap.toggle` | passed to `ContextPanels.tsx` as `canViewHeatmap` / `canToggleHeatmap` | `CountyCommonsHeatmap` renders only when `canViewHeatmap` **and** `isCountyCommonsMenuEnabled()`; the toggle follows `canToggleHeatmap`. With `SHOW_COUNTY_COMMONS = false` the heat map is hidden for every tier, including `t4plus`. |
| `partner_profile.write`, `partner_milestones.write` | `TierFeatureScreen.tsx` → `PartnersPanel` | See the capability table. |
| `enrollee_profile.write`, `supervision.give`, `supervision.receive`, `leads.engage`, `respite_shifts.take`, `competency_cards.view` | `MyWalletPanel.tsx` | See the My Wallet tables. |

## Operational notes

1. **A `t1` has no `my wallet` menu.** The `t1` row in `app_role_navigation` is `["refer"]`, so a Candidate never opens My Wallet. Their sponsorship is visible only on the sponsor's `sponsorships` screen. `t2` is the first tier with `my wallet`.
2. **Partner self-service does not read `partner_profile.write`.** That key is seeded to `t4plus` only and is checked in `fn_update_partner_station` and the Partners panel. A partner's own screens (station view, service-capacity survey through `fn_save_partner_service_capacity`, `partner_capacity_submissions.*` keys, `fn_can_access_partner_scope`) keep their existing RLS and RPC path; `partner_stations` and `route_plan_stops` grant no direct insert or update to `authenticated`.

### Deployment notes

1. **New sign-ups default to `t1`.** `atlas.handle_auth_user_people_sync` inserts a `t1` assignment on `auth.users` insert when the person has no open assignment. Before `20261104190200` the default was `partner` (`20260510000500_signup_default_partner_role.sql`). A new account therefore lands on the `t1` menu (refer only) until a tier manager moves it.
2. **The external JWT hook must emit tier keys.** `app_metadata.atlas_role` is written outside this repository; no hook or trigger here sets it. Until that hook emits `t1` … `t4plus`, legacy values keep working through `fn_normalize_role_key` (Structured Query Language (SQL)) and `normalizeRoleKey` (client). Update the hook, then the aliases can be retired.

## Related

- Warm-line gate: [it/prayphone.md](./it/prayphone.md)
- Permission and RLS model: [it/security-model.md](./it/security-model.md)
- RPC inventory: [sql-rpc-contracts.md](./sql-rpc-contracts.md)
- Rule: `.cursor/rules/tier-hierarchy.mdc`

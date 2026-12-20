# Atlas database model

Atlas keeps operational records in the PostgreSQL `atlas` schema. This map identifies the joins and write paths used by the app. For exact columns, constraints and grants, read the [active migrations](../supabase/migrations/) in version order; a later definition can replace an earlier one. For installation prerequisites see [Supabase setup](../supabase/README.md).

## Identity, permission and scope

- Supabase authentication (Auth) identifies the account. The signup trigger creates its `people` row and, when there is no open role assignment, a Candidate (`t1`) assignment. `people_role_assignments` links people to `roles`; `people_tiers` records Residency standing. `partner` and `enrollee` are non-tier roles. See [auth and identity](./it/auth-and-identity.md) and [tiers](./tiers.md).
- `permissions`, `role_permissions` and `user_permission_exceptions` determine permission keys. Relational scope is separate: `navigator_assignments` connects a person to an enrollment; `supervisor_navigator_assignments` connects a supervisor to a navigator; `partner_contact_assignments` connects a person to an organization. Tier changes and changes to these relationships use different [command functions](./sql-rpc-contracts.md).
- User Interface (UI) menus are not grants. `app_role_navigation` supplies menu settings. `app_config_documents` stores shared configuration, including account settings and survey defaults. Enrollee intakes, route assignments, timelines, route logs and per-enrollee regulation settings live on the [case-record tables](../supabase/migrations/20261220200834_privacy_case_records.sql). Row-Level Security (RLS), database privileges and function bodies govern the actual request. See the [security model](./it/security-model.md).

## Operational joins

| Start with | Follow the record |
|---|---|
| An enrollee | `people.id` → `enrollees.person_id` → `enrollments.enrollee_id`. Use the **enrollment** identifier, not the person or enrollee identifier, for assignments, `enrollee_z_codes`, route plans and journey logs. `enrollments.expected_end_date` is maintained from `start_date` and `target_duration_months`. |
| An assigned caseload | `v_active_enrollment_roster` calls `fn_list_active_enrollment_roster()` with staff scope. `v_enrollment_assignment_board` supplies assignment edges and labels. `v_singlepane_enrollee_profiles` and `v_navigator_assigned_enrollees` are also defined over active enrollees; they are not aliases to drop after a release. See the [roster definitions](../supabase/migrations/20261218200000_pilot_roster.sql). |
| A station | `partner_stations.partner_id` → `partners.id`; stations can reference `counties` and `addresses`. `station_metric_snapshots` records measures by station and time. Join to a **station** for route stops, and to an **organization** for capacity surveys. |
| A route or resolution | `route_plans.enrollment_id` → `route_plan_stops.route_plan_id`; stops can reference a station and a Z-code. `journey_logs` can refer to a stop. `enrollee_z_codes` stores active and historical burdens (`ended_at is null` for active rows); `z_code_category_map` joins the taxonomy to weighted burden categories. |
| A lead | Public referrals open unowned `leads`; `fn_claim_lead` sets the owner. `fn_admit_lead` is a separate operation: it checks coverage and any required single case agreement, then creates or reuses the person's enrollee record and active enrollment. It assigns the owner only if their active tier can hold an enrollee. |
| A competency trend | `navigator_competency_assessments` → `navigator_competency_assessment_answers`. Per supervisor/navigator pair, `v_supervisor_navigator_competency_rollup` averages answers per assessment, then weights the three newest averages 3, 2 and 1, dividing by the sum of the weights present. |
| A shift | `shift_slots` holds published shifts. A scheduler edits a separate private draft before publication. `respite_shifts` preserves the old read shape; it is not the write target. See [scheduling and subscriptions](./it/calendar-subscriptions.md). |
| An enrollee case record | `enrollee_case_intakes`, `enrollee_route_assignments`, `enrollee_timeline_configs`, `enrollee_route_log_events` and `enrollee_regulation_review_settings` are keyed by enrollee identifier. Mixed-person configuration keys from older builds stay stored and unread. The [persistence reference](./SINGLEPANE_PERSISTENCE_MATRIX.md) names the live write path. |

Core table definitions and indexes: [care and routing](../supabase/migrations/20260413030025_make_app_alive.sql), [partner survey](../supabase/migrations/20260413030249_partner_service_capacity_surveys.sql), [supervision](../supabase/migrations/20260413030309_supervisor_navigator_competency.sql), and [unified assessments](../supabase/migrations/20260503235500_phase4_unified_assessment_model.sql).

## From a survey answer to a routing signal

1. The signed-in survey calls [`fn_save_partner_service_capacity`](../supabase/migrations/20260530132000_fix_partner_capacity_completed_sync_perform.sql). `draft_key` identifies the save; `partner_service_capacity_submissions` stores the envelope and status. Answers are replaced by `(submission_id, prompt_id)`. The command returns the submission and partner identifiers without requiring a second read.
2. The classic capacity form scores 1–9. The domain-spectrum form uses the broader 1–99 range. “Not encountered” is stored as a flag with a null score, not a score of zero. See the [answer constraint](../supabase/migrations/20260510013000_partner_service_capacity_domain_spectrum_range.sql).
3. Completing a **non-domain-spectrum** survey for a partner updates `partner_z_code_burden_scores` by `(partner_id, z_code_id)`. Multiple scored prompts for the same normalized Z-code contribute their maximum score. The corresponding survey-sourced `partner_z_code_capabilities` rows are active for `specialize` at 7–9 and `interfere` at 1–3. Drafts and domain-spectrum completions do not perform that synchronization.

## Where to look for a particular contract

- The [web data-access modules](../src/features/atlas2026/singlepane/data-access/) and [shared package](../packages/shared/src/) name the objects actually called. For raw PostgREST requests use `Accept-Profile: atlas` on reads and `Content-Profile: atlas` on writes; the project must expose that schema. A local draft, cached workspace or demonstration screen is not evidence that a write reached the database.
- [Command contracts](./sql-rpc-contracts.md) cover assignment, tier, lead, warm-line and schedule operations. [Database verification](./it/rls-inventory.md) shows how to inspect installed policies rather than relying on a table-count snapshot.
- The [warehouse runbook](./it/warehouse-and-powerbi.md) lists the export views, assessment parity checks, watermark and reporting grains. Warehouse facts are not a browser write interface.

# Atlas database command contracts

Selected Structured Query Language (SQL) Remote Procedure Calls (RPCs) in the `atlas` schema. The [active migrations](../supabase/migrations/) define the exact named arguments, overloads and grants. “System administrator” means `atlas.fn_is_system_admin()`: a `t4plus` claim or active assignment, including the legacy `administrator` claim. `fn_require_admin_claim()` uses this same check.

## Assignment RPCs

| RPC | Inputs | Side Effects | Permissions |
| --- | --- | --- | --- |
| `atlas.fn_access_matrix_save_enrollment_navigators` | `target_enrollment_id`, `target_navigator_person_ids[]` | Reconciles the open navigator assignments for an enrollment | System administrator |
| `atlas.fn_access_matrix_save_navigator_supervisors` | `target_navigator_person_id`, `target_supervisor_person_ids[]` | Reconciles the open supervisor assignments for a navigator | System administrator |
| `atlas.fn_access_matrix_save_partner_contacts` | `target_partner_id`, `target_primary_contact_person_ids[]` | Reconciles partner contact edges, selects a primary and syncs `partners.primary_contact_*` | System administrator |
| `atlas.fn_access_matrix_save_navigator_partner_assignment` | `target_navigator_person_id`, `target_partner_id` (nullable) | Sets the navigator's partner affiliation; null closes it | System administrator |
| `atlas.fn_assignment_assign_enrollment_navigator`, `atlas.fn_assignment_unassign_enrollment_navigator` | `target_enrollment_id`, `target_navigator_person_id` | Adds or ends one enrollment–navigator edge, leaving other open edges alone | System administrator |
| `atlas.fn_assignment_assign_supervisor_navigator`, `atlas.fn_assignment_unassign_supervisor_navigator` | `target_navigator_person_id`, `target_supervisor_person_id` | Adds or ends one navigator–supervisor edge | System administrator |
| `atlas.fn_assignment_assign_partner_contact`, `atlas.fn_assignment_unassign_partner_contact` | `target_partner_id`, `target_contact_person_id` | Adds or removes one contact and reconciles the remaining set | System administrator |
| `atlas.fn_navigator_assign_enrollment_to_self` | `target_enrollment_id` | Adds caller's navigator assignment for enrollment if missing | `authenticated`; system admin or `t3a` by assignment or claim (`20261115183000_t2b_no_enrollee_access.sql`) |
| `atlas.fn_navigator_unassign_enrollment_from_self` | `target_enrollment_id` | Ends caller's navigator assignment for enrollment | `authenticated`; system admin or `t3a` by assignment or claim (`20261115183000_t2b_no_enrollee_access.sql`) |

These relationship readers use open edges (`ends_on is null`); ending an edge dated today removes it from that set. **Tier assignment** readers instead include the `ends_on` day; the tier closers write yesterday. See [how to set or end a tier](./tiers.md#set-or-end-a-tier).

## Non-assignment operational RPCs (active usage)

| RPC | Inputs | Side Effects | Permissions |
| --- | --- | --- | --- |
| `atlas.fn_access_matrix_save_person_roles` | `target_person_id`, `target_role_keys[]` | Reconciles open role assignments, normalizes legacy literals and selects a primary. Use `fn_set_person_tier` for Residency standing. | System administrator |
| `atlas.fn_can_access_warmline_agent` | none | none (read-only) | `authenticated`; `fn_has_permission('warmline_agent.access')` — seeded on `t2b`, `t3a`, `t4`, `t4plus`; other tiers only with an allow exception |
| `atlas.fn_create_prayphone_handoff` | none | inserts a 60-second single-use code | `authenticated`; caller must pass `fn_can_access_warmline_agent` |
| `atlas.fn_consume_prayphone_handoff` | `target_code` | marks that code used and returns the user id | `service_role` only |
| `atlas.fn_admin_set_warmline_access` | `target_person_id`, `next_effect` (`allow`/`deny`/`clear`) | Sets or clears a warm-line entry in `user_permission_exceptions` | System administrator |
| `atlas.fn_supervisor_set_navigator_warmline_access` | `target_navigator_person_id`, `enabled` | allow/clear exception on roster navigator | `authenticated`; system admin, or `t4` / `t4plus` with the target on their open roster |
| `atlas.fn_list_warmline_access` | `target_person_ids[]` | none (read-only) | `authenticated`; system admin sees all, everyone sees own row, `t4` / `t4plus` see roster navigators |
| `atlas.fn_can_use_processor` | `target_permission_key` | none (read-only) | `authenticated`; signed-in active person bound to the authentication (Auth) identifier, then `fn_has_permission` for `pickup.claim`, `supervision.give`, `scribe.process` or `alayacare.read` |
| `atlas.fn_admitted_referral_inference` | `p_lead_id` | none (read-only). Returns enrollment identifier, situation categories and background notes for a referred, owned lead that still lacks referral-sourced Z-codes. | `authenticated`; `fn_can_use_processor('pickup.claim')`, lead owner or system administrator, and staff access to the enrollment |
| `atlas.fn_admin_portal_registry` | none | none (read-only). Returns the administrator registry payload. | `authenticated`; system administrator |
| `atlas.fn_save_admin_portal_registry` | `p_payload jsonb` | Upserts the `admin_portal_registry` configuration document and returns the payload. | `authenticated`; system administrator |
| `atlas.fn_workspace_role_policies` | none | none (read-only). Returns `rolePolicies` only. People emails and custom enrollee rows stay unread. | `authenticated`; signed-in caller |

## Tier RPCs

The [tier reference](./tiers.md) lists the permission keys. The [wallet overview definition](../supabase/migrations/20261104190500_tier_feature_tables.sql) specifies the JavaScript Object Notation (JSON) fields returned by `fn_wallet_overview`.

| RPC | Inputs | Side Effects | Permissions |
| --- | --- | --- | --- |
| `atlas.fn_set_person_tier` | `target_person_id`, `tier_key` | Ends other open tier assignments, makes the tier assignment primary, upserts `people_tiers` as `active` | `authenticated`; `fn_can_manage_tiers()` (system administrator or a `t4`/`t4plus` caller role) |
| `atlas.fn_mark_tier_alum` | `target_person_id` | Ends active tier assignments; `people_tiers.tier_status = 'alum'`, `tier_key` kept | `authenticated`; `fn_can_manage_tiers()` |
| `atlas.fn_grant_designation` | `target_person_id`, `designation` | Inserts `tier_designations` row; target must be active `t2b` or higher | `authenticated`; `fn_can_manage_tiers()` |
| `atlas.fn_revoke_designation` | `target_person_id`, `designation` | Deletes that `tier_designations` row | `authenticated`; `fn_can_manage_tiers()` |
| `atlas.fn_my_tier` | none | none (read-only) | `authenticated` |
| `atlas.fn_my_permissions` | none | none (read-only) | `authenticated` |
| `atlas.fn_enroll_in_cohort` | `cohort_id`, `target_person_id` | Inserts `ips_cohort_enrollments` row; trigger moves active `t1` to `t2` | `authenticated`; system admin or `supervision.give` |
| `atlas.fn_create_sponsorship` | `sponsor_person_id`, `sponsored_person_id` | Inserts active `sponsorships` row (existing active pair returned) | `authenticated`; `sponsorship.give` as the sponsor, or system admin / `supervision.give` for any sponsor |
| `atlas.fn_issue_competency_card` | `target_person_id`, `card_id`, `assessment_id?` | Upserts `people_competency_cards` row | `authenticated`; system admin or `supervision.give` |
| `atlas.fn_upsert_lead` | `payload jsonb` | Saves a lead, including coverage, insurance number and single case agreement (SCA) status. Stage `referred` is reserved for admission. | Mapped caller with `leads.engage`; an existing lead also requires ownership or system-administrator status |
| `atlas.fn_claim_lead` | `lead_id uuid` | Claims an open lead for the caller; synchronizes the associated intake claim where present | Mapped caller with `leads.engage` |
| `atlas.fn_admit_lead` | `lead_id uuid` | After coverage and the SCA are ready, creates the enrollee, links the lead, and assigns the owner when that owner can hold an enrollee | `authenticated`; lead owner or system admin, with `leads.engage` |
| `atlas.fn_disable_pilot_roster` | none | Sets every `people.is_pilot` row inactive and closes those enrollments and assignments | `authenticated`; `fn_is_system_admin()` |
| `atlas.fn_wallet_overview` | none | none (read-only) | `authenticated`; caller's own rows only |
| `atlas.fn_update_partner_station` | `target_station_id`, `payload jsonb` (`station_name`, `capacity_total`, `capacity_available`) | Updates the keys present on one `partner_stations` row; returns the row as JSON | `authenticated`; system admin or `partner_profile.write` |
| `atlas.fn_set_route_plan_stop_status` | `target_stop_id`, `next_status` (`planned` / `active` / `completed` / `blocked`) | Sets `route_plan_stops.status`; returns the row as JSON | `authenticated`; system admin or `partner_milestones.write` |

My Wallet's task checks have no RPC: the client reads and writes `atlas.wallet_task_checks` directly under Row-Level Security (RLS), requiring ownership and `wallet.access`; see [tiers](./tiers.md) and the [security model](./it/security-model.md). Priority lines on the pad are the caller's `atlas.shift_day_notes` rows, read under the same author-only select policy; create, update and delete go through the day-note RPCs below.

## Referral, navigator and media contracts

- [Referral intake](../supabase/migrations/20261220194814_privacy_referral_intake.sql): `fn_submit_public_referral(p_kind, p_record)` is callable by `anon` and `authenticated`. It returns confirmation, not the intake or lead. `referral` opens an unowned lead; `partner_inquiry` does not. The same receipt and unchanged payload are accepted again; a changed payload or a different account on that receipt is rejected. App callers no longer write the raw event or call `fn_intake_lead`. `fn_referral_pickup_cards()` and `fn_lead_pickup_cards()` return limited fields according to scope; `fn_set_referral_pickup_status(p_record_id, p_status)` is the guarded status change. `fn_my_wallet_leads()` reads the caller's open leads. `fn_confirm_legacy_referral(p_record_id, p_digest)` lets a system administrator confirm that one stored payload matches a Secure Hash Algorithm 256-bit (SHA-256) digest. Device-only repair is not an application Remote Procedure Call (RPC).
- [Navigator records](../supabase/migrations/20261220194810_privacy_navigator_records.sql): `fn_my_navigator_record_edges()` returns the caller's current supervision relationships. `fn_submit_navigator_encounter` and `fn_my_navigator_encounters()` are the encounter write and scoped read. `fn_my_sponsee_form_activity(person_ids)` returns recent activity timestamps for active sponsorships, not form text.
- [Profile media](../supabase/migrations/20261220194821_privacy_profile_media.sql): `fn_set_primary_profile_image(p_enrollee_id, p_storage_path, p_mime_type, p_file_size_bytes)` records an authorized private upload as an enrollee's primary picture. Account pictures instead use an owner-scoped `account_profile_images` row; neither path writes a public picture address into the roster.
- [Case records](../supabase/migrations/20261220200834_privacy_case_records.sql): enrollee intakes, route assignments, timelines, route logs and per-enrollee regulation settings have no command Remote Procedure Call (RPC). The client reads and writes `enrollee_case_intakes`, `enrollee_route_assignments`, `enrollee_timeline_configs`, `enrollee_route_log_events` and `enrollee_regulation_review_settings` under Row-Level Security (RLS). Shared regulation defaults remain the `regulation_review_settings` configuration document. Account settings use `account_settings:<signed-in user id>`.

## Shift planner

The notebook under My Wallet reads `atlas.fn_calendar_planner_load`, which extends `atlas.fn_shift_planner_load` with the viewer's blocked time and visible assignment conflicts. Each slot includes `assignee_name` and `assignee_tier_key` so Team schedule can print initials in the assignee’s position color. End of the day (EOTD) is the report filed near the end of a shift. Respite slots require `respite_shifts.take`. Warm-line slots require `warmline_agent.access`. Publishing the open board and logging attendance require `supervision.give`. A person taken off the open schedule (`schedule_removed`) may still publish a stay they source for themselves.

In **Schedule settings → Team scheduling**, `atlas.fn_calendar_week_open`, `atlas.fn_calendar_week_edit` and `atlas.fn_calendar_week_publish` operate on a scheduler's private, versioned draft. `atlas.fn_calendar_batch` previews or stages a selection in that same draft; `atlas.fn_calendar_batch_undo` reverses a staged batch. Publication rechecks the affected weeks and assignments before changing any shifts. A batch produces a summary per affected holder, alongside actionable open-coverage notices. `atlas.fn_calendar_roster_facets` and `atlas.fn_calendar_set_roster_facets` read and change scheduler-managed staff location and group assignments.

`atlas.fn_calendar_preview_availability` checks the caller’s proposed pattern against held shifts over an inclusive date range, without saving it. `atlas.fn_calendar_save_availability` saves the caller's set and local recurrence rules; the editor also supplies the set’s effective start date. `atlas.fn_calendar_busy` returns busy intervals without set names. `atlas.fn_calendar_request_time_off` creates a pending dated request, not a block. `atlas.fn_calendar_decide_time_off` requires scheduling permission; approval blocks the dates and either decision notifies the requester without changing their assigned shifts. The scheduler’s `atlas.fn_calendar_team_attention` result excludes private labels and request notes. See [personal calendar contracts](./it/calendar-subscriptions.md#endpoint-and-deployment) for snapshots, feed access and link management.

| RPC | Inputs | Side Effects | Permissions |
| --- | --- | --- | --- |
| `atlas.fn_shift_planner_load` | `range_start`, `range_end` | none (read-only) | `authenticated`; slots for the caller's kinds, slots they hold, and every slot when `supervision.give` |
| `atlas.fn_shift_eligible_staff` | `slot_kind` (`respite`, `warmline`, or `travel`) | none (read-only) | `authenticated`; `supervision.give` |
| `atlas.fn_shift_publish` | slot id or null, kind, label, start, end, note, assignee, sourced-by | Inserts a slot, or edits an open one. An open insert notifies eligible staff. | `authenticated`; `supervision.give`, or `schedule_removed` sourcing a stay for themselves |
| `atlas.fn_shift_take` | `target_slot_id` | Covers an open or offered slot. The previous assignee is off the hook. | `authenticated`; the kind permission, not unavailable, and not the person already on the hook |
| `atlas.fn_respite_self_schedule` | `slot_label`, `slot_starts`, `slot_ends`, `slot_note` | Creates a covered respite slot for the caller. | `authenticated`; may hold an unsourced respite shift |
| `atlas.fn_respite_finish_or_release` | `target_slot_id`, `complete_shift` | True records completion and keeps the holder; false opens the slot, clears the holder, and notifies eligible staff. Both close pending offers and swaps. | `authenticated`; `respite_shifts.take` and current holder of the active respite slot |
| `atlas.fn_shift_offer` | `target_slot_id` | Marks the caller's covered slot offered and notifies everyone else who can take it. The caller stays assigned. | `authenticated`; assignee of a covered slot |
| `atlas.fn_shift_reclaim` | `target_slot_id` | Puts an offered slot back to covered and marks its availability notices read. | `authenticated`; the assignee who offered it |
| `atlas.fn_shift_swap_propose` | `target_slot_id`, `counter_slot_id` | Inserts a proposed swap and a notice for the other assignee | `authenticated`; assignee of a covered slot |
| `atlas.fn_shift_swap_respond` | `target_swap_id`, `accept` | Accept exchanges the two assignees. Decline or cancel closes the proposal. | `authenticated`; the counterparty accepts; either party can close it |
| `atlas.fn_shift_set_unavailability` | start, end, note | Inserts the caller's window | `authenticated` |
| `atlas.fn_shift_clear_unavailability` | `target_id` | Deletes the caller's window | `authenticated` |
| `atlas.fn_shift_save_report` | slot id, `huddle` or `eotd`, payload | Upserts one report. `it_sucked` and `confused` set `supervision_flag`. | `authenticated`; the assignee, and only while the shift window contains now |
| `atlas.fn_shift_save_day_note` | `on_date`, `body` | Inserts one priority line for the caller on that day. An empty body is rejected. | `authenticated` |
| `atlas.fn_shift_update_day_note` | `target_id`, `body` | Rewrites the caller's priority line. An empty body is rejected. Another person's line is not found. | `authenticated`; the author |
| `atlas.fn_shift_delete_day_note` | `target_id` | Deletes the caller's priority line. Another person's line is not found. | `authenticated`; the author |
| `atlas.fn_shift_log_attendance` | slot id, person id, `callout` or `no_call_no_show`, note | Inserts the row and recomputes standing. Three callouts or one no-call no-show sets `schedule_removed`. A no-show on a sourced stay sets `separation_recommended`. Future slots they did not source return to open. | `authenticated`; `supervision.give` |
| `atlas.fn_shift_offer_designation` | person id, designation | Inserts a designation notice | `authenticated`; `fn_can_manage_tiers()` |
| `atlas.fn_shift_offer_secondment` | person id, host, start, end | Inserts a secondment (Travel Peer) notice | `authenticated`; `supervision.give` |
| `atlas.fn_shift_respond_notice` | notice id, `accept` | Takes the shift, answers the swap, grants the designation, or inserts the secondment. Decline marks the notice read. | `authenticated`; the recipient. A designation or secondment applies only because a manager created the notice. |

Form timing has no RPC: all signed-in users can read `atlas.form_schedules`; the admin **Form timing** control updates rule columns only. Card aging follows the same pattern on `atlas.card_aging_thresholds`: only a system administrator updates `used_after` and `tattered_after`.

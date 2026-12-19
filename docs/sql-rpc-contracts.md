# ATLAS SQL RPC Contracts

Structured Query Language (SQL) Remote Procedure Calls (RPCs) in the `atlas` schema, with inputs, side effects, and the permission each one checks.

## Assignment RPCs

| RPC | Inputs | Side Effects | Permissions |
| --- | --- | --- | --- |
| `atlas.fn_access_matrix_save_enrollment_navigators` | `target_enrollment_id`, `target_navigator_person_ids[]` | Ends removed active navigator assignments and inserts missing active rows for enrollment | `authenticated`, admin claim enforced by `fn_require_admin_claim()` |
| `atlas.fn_access_matrix_save_navigator_supervisors` | `target_navigator_person_id`, `target_supervisor_person_ids[]` | Ends removed active supervisor assignments and inserts missing active rows for navigator | `authenticated`, admin claim enforced |
| `atlas.fn_access_matrix_save_partner_contacts` | `target_partner_id`, `target_primary_contact_person_ids[]` | Reconciles active partner contact edge set, sets primary contact edge, syncs legacy `partners.primary_contact_*` | `authenticated`, admin claim enforced |
| `atlas.fn_assignment_assign_enrollment_navigator` | `target_enrollment_id`, `target_navigator_person_id` | Adds navigator to active enrollment edge set while preserving existing assignments | `authenticated`, admin claim enforced |
| `atlas.fn_assignment_unassign_enrollment_navigator` | `target_enrollment_id`, `target_navigator_person_id` | Ends one active enrollment<->navigator edge row (`ends_on = current_date`) | `authenticated`, admin claim enforced |
| `atlas.fn_assignment_assign_supervisor_navigator` | `target_navigator_person_id`, `target_supervisor_person_id` | Adds supervisor to active navigator edge set while preserving existing assignments | `authenticated`, admin claim enforced |
| `atlas.fn_assignment_unassign_supervisor_navigator` | `target_navigator_person_id`, `target_supervisor_person_id` | Ends one active supervisor<->navigator edge row (`ends_on = current_date`) | `authenticated`, admin claim enforced |
| `atlas.fn_assignment_assign_partner_contact` | `target_partner_id`, `target_contact_person_id` | Adds contact to partner edge set while preserving existing assignments | `authenticated`, admin claim enforced |
| `atlas.fn_assignment_unassign_partner_contact` | `target_partner_id`, `target_contact_person_id` | Removes contact from partner edge set and reapplies contact reconciliation | `authenticated`, admin claim enforced |
| `atlas.fn_navigator_assign_enrollment_to_self` | `target_enrollment_id` | Adds caller's navigator assignment for enrollment if missing | `authenticated`; system admin or `t3a` by assignment or claim (`20261115183000_t2b_no_enrollee_access.sql`) |
| `atlas.fn_navigator_unassign_enrollment_from_self` | `target_enrollment_id` | Ends caller's navigator assignment for enrollment | `authenticated`; system admin or `t3a` by assignment or claim (`20261115183000_t2b_no_enrollee_access.sql`) |

"Admin claim enforced" means `fn_require_admin_claim()`, which raises unless `atlas.fn_is_system_admin()` is true (`t4plus` claim or active assignment; legacy `administrator` claim accepted). Role keys are the Residency tiers; see [tiers.md](./tiers.md).

## Non-assignment operational RPCs (active usage)

| RPC | Inputs | Side Effects | Permissions |
| --- | --- | --- | --- |
| `atlas.fn_access_matrix_save_person_roles` | `target_person_id`, `target_role_keys[]` | Normalizes legacy literals, closes open assignments not requested (`ends_on = current_date - 1`), inserts missing ones, marks the highest-ranked tier primary (`20261104190700`) | `authenticated`, admin claim enforced |
| `atlas.fn_can_access_warmline_agent` | none | none (read-only) | `authenticated`; `fn_has_permission('warmline_agent.access')` — seeded on `t2b`, `t3a`, `t4`, `t4plus`; other tiers only with an allow exception |
| `atlas.fn_create_prayphone_handoff` | none | inserts a 60-second single-use code | `authenticated`; caller must pass `fn_can_access_warmline_agent` |
| `atlas.fn_consume_prayphone_handoff` | `target_code` | marks that code used and returns the user id | `service_role` only |
| `atlas.fn_admin_set_warmline_access` | `target_person_id`, `next_effect` (`allow`/`deny`/`clear`) | writes `permission_exceptions` | `authenticated`, admin claim |
| `atlas.fn_supervisor_set_navigator_warmline_access` | `target_navigator_person_id`, `enabled` | allow/clear exception on roster navigator | `authenticated`; system admin, or `t4` / `t4plus` with the target on their open roster |
| `atlas.fn_list_warmline_access` | `target_person_ids[]` | none (read-only) | `authenticated`; system admin sees all, everyone sees own row, `t4` / `t4plus` see roster navigators |

## Tier RPCs

Full descriptions, the permission table, and the `fn_wallet_overview` JavaScript Object Notation (JSON) shape are in [tiers.md](./tiers.md).

| RPC | Inputs | Side Effects | Permissions |
| --- | --- | --- | --- |
| `atlas.fn_set_person_tier` | `target_person_id`, `tier_key` | Ends other active tier assignments, makes the tier assignment primary, upserts `people_tiers` as `active` | `authenticated`; `fn_can_manage_tiers()` (system admin or active `t4` / `t4plus`) |
| `atlas.fn_mark_tier_alum` | `target_person_id` | Ends active tier assignments; `people_tiers.tier_status = 'alum'`, `tier_key` kept | `authenticated`; `fn_can_manage_tiers()` |
| `atlas.fn_grant_designation` | `target_person_id`, `designation` | Inserts `tier_designations` row; target must be active `t2b` or higher | `authenticated`; `fn_can_manage_tiers()` |
| `atlas.fn_revoke_designation` | `target_person_id`, `designation` | Deletes that `tier_designations` row | `authenticated`; `fn_can_manage_tiers()` |
| `atlas.fn_my_tier` | none | none (read-only) | `authenticated` |
| `atlas.fn_my_permissions` | none | none (read-only) | `authenticated` |
| `atlas.fn_enroll_in_cohort` | `cohort_id`, `target_person_id` | Inserts `ips_cohort_enrollments` row; trigger moves active `t1` to `t2` | `authenticated`; system admin or `supervision.give` |
| `atlas.fn_create_sponsorship` | `sponsor_person_id`, `sponsored_person_id` | Inserts active `sponsorships` row (existing active pair returned) | `authenticated`; `sponsorship.give` as the sponsor, or system admin / `supervision.give` for any sponsor |
| `atlas.fn_issue_competency_card` | `target_person_id`, `card_id`, `assessment_id?` | Upserts `people_competency_cards` row | `authenticated`; system admin or `supervision.give` |
| `atlas.fn_upsert_lead` | `payload jsonb` | Inserts or updates one `leads` row, including coverage, insurance number, and single case agreement (SCA) status. Stage `referred` is rejected. | `authenticated`; system admin or `leads.engage` |
| `atlas.fn_intake_lead` | `payload jsonb` | Inserts one unowned lead from a referral. A repeated `intake_record_id` returns the existing lead. | `anon`, `authenticated`; cannot set an owner |
| `atlas.fn_claim_lead` | `lead_id uuid` | Sets the caller as owner of an unowned lead | `authenticated`; system admin or `leads.engage` |
| `atlas.fn_admit_lead` | `lead_id uuid` | After coverage and the SCA are ready, creates the enrollee, links the lead, and assigns the owner when that owner can hold an enrollee | `authenticated`; lead owner or system admin, with `leads.engage` |
| `atlas.fn_disable_pilot_roster` | none | Sets every `people.is_pilot` row inactive and closes those enrollments and assignments | `authenticated`; `fn_is_system_admin()` |
| `atlas.fn_wallet_overview` | none | none (read-only) | `authenticated`; caller's own rows only |
| `atlas.fn_update_partner_station` | `target_station_id`, `payload jsonb` (`station_name`, `capacity_total`, `capacity_available`) | Updates the keys present on one `partner_stations` row; returns the row as JSON | `authenticated`; system admin or `partner_profile.write` |
| `atlas.fn_set_route_plan_stop_status` | `target_stop_id`, `next_status` (`planned` / `active` / `completed` / `blocked`) | Sets `route_plan_stops.status`; returns the row as JSON | `authenticated`; system admin or `partner_milestones.write` |

My Wallet's task checks have no RPC: the client reads and writes `atlas.wallet_task_checks` directly under Row-Level Security (own rows, `wallet.access`); see [tiers.md](./tiers.md) and [it/security-model.md](./it/security-model.md).

## Shift planner

The notebook under My Wallet reads `atlas.fn_calendar_planner_load`, which extends `atlas.fn_shift_planner_load` with the viewer's blocked time and visible assignment conflicts. End of the day (EOTD) is the report filed near the end of a shift. Respite slots require `respite_shifts.take`. Warm-line slots require `warmline_agent.access`. Publishing the open board and logging attendance require `supervision.give`. A person taken off the open schedule (`schedule_removed`) may still publish a stay they source for themselves.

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
| `atlas.fn_shift_log_attendance` | slot id, person id, `callout` or `no_call_no_show`, note | Inserts the row and recomputes standing. Three callouts or one no-call no-show sets `schedule_removed`. A no-show on a sourced stay sets `separation_recommended`. Future slots they did not source return to open. | `authenticated`; `supervision.give` |
| `atlas.fn_shift_offer_designation` | person id, designation | Inserts a designation notice | `authenticated`; `fn_can_manage_tiers()` |
| `atlas.fn_shift_offer_secondment` | person id, host, start, end | Inserts a secondment (Travel Peer) notice | `authenticated`; `supervision.give` |
| `atlas.fn_shift_respond_notice` | notice id, `accept` | Takes the shift, answers the swap, grants the designation, or inserts the secondment. Decline marks the notice read. | `authenticated`; the recipient. A designation or secondment applies only because a manager created the notice. |

Form timing has no RPC: the client reads `atlas.form_schedules` (every signed-in user) and the admin `Form timing` card updates one row's rule columns (system administrator only). Card aging has no RPC: the client reads `atlas.card_aging_thresholds` and the admin `Card aging` card updates `used_after` and `tattered_after` (system administrator only). The My Wallet sponsees tab has no RPC of its own: it reads `fn_wallet_overview.sponsorships_given`, then `people_tiers`, `tier_designations`, `navigator_ips_self_assessments` and `navigator_create_sessions` directly.

Assignment closers (`fn_set_person_tier`, `fn_mark_tier_alum`, `fn_access_matrix_save_person_roles`) write `ends_on = current_date - 1`; readers (`fn_has_permission`, `fn_caller_role_keys`, `fn_is_system_admin`, `fn_my_tier`) count an assignment through its `ends_on` day (`20261104190600_tier_followups.sql`).

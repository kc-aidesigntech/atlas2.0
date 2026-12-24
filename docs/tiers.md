# Residency tiers

Atlas has seven staff tiers. `partner` and `enrollee` are separate roles, not levels in the ladder. A tier gives a set of permission keys; it is **not** a rule that each higher tier can do everything a lower tier can. For example, Travel Peer is above Peer Resident but has no warm-line grant by default.

| Tier key | Staff role | Usual work |
|---|---|---|
| `t1` | T1 Candidate | Refer people and receive sponsorship into an Intentional Peer Support (IPS) Core cohort. The seeded menu is **refer**, not **my wallet**. |
| `t2` | T2 Apprentice | Open My Wallet, receive supervision and competency cards, and participate in a cohort. |
| `t2b` | T2B Peer Resident | Engage leads, sit the warm line, take respite shifts and sponsor peers. Can be supervised but does **not** carry enrollees. |
| `t3` | T3 Travel Peer | View the secondment schedule at a host organization and sponsor peers. |
| `t3a` | T3A Peer Navigator | Carry assigned enrollees, claim enrollment pickups, plan routes and resolve Z-code burden. Can also work leads, the warm line and respite shifts. |
| `t4` | T4 Supervisor | Supervise peers, review their caseloads, record assessments, manage cohorts, issue competency cards and manage fleet. |
| `t4plus` | T4+ Coordinator | System administration, including staff standing, partner station edits, governance and fleet. |

For the menu labels and their order, see the [navigation seed](../supabase/migrations/20261104190400_tier_navigation.sql) and the [Peer Resident update](../supabase/migrations/20261115183000_t2b_no_enrollee_access.sql). SQL `atlas.app_role_navigation` is the live menu source. The client [screen registry](../src/features/atlas2026/shell/screenRegistry.ts) only maps a stored menu label to a path and screen. Neither list overrides permissions. The Coordinator workspace unions every role menu, then the client orders that list into caseload, practice, shifts, supervision, and partners. System operations and governance stay behind **admin controls**.

## What controls access

- The database checks `atlas.fn_has_permission(key)`. A system administrator passes first. For other callers, an active deny exception takes precedence over an active allow, then Atlas looks for a grant on an active role assignment. Without a linked person, there is no non-admin grant. Row-Level Security (RLS) and command-specific checks still determine **which records** a caller can read or change.
- A system administrator is identified by `atlas.fn_is_system_admin()`: `app_metadata.atlas_role` normalizes to `t4plus`, or the person holds an active `t4plus` assignment. This is not a service-role credential: warehouse exports and another user's owner-only records are not generally available to staff administrators.
- **Legacy sign-in works:** the JavaScript Object Notation (JSON) Web Token (JWT) values `administrator`, `supervisor`, and `navigator` map to `t4plus`, `t4`, and `t3a` in both the [client](../src/features/atlas2026/singlepane/domain/roles.ts) and database. These are claim aliases, **not** rows to create in `atlas.roles`. The claim writer lives outside this repository. A normalized non-admin claim alone does not seed a person's role-permission grants.
- `atlas.fn_my_tier()` returns the person's standing, or falls back to the highest active tier assignment when there is no standing row. The workspace uses the returned tier in preference to a provisional claim. `atlas.fn_my_permissions()` supplies the caller's effective keys. A Coordinator preview, troubleshooting view, or failed permission read can use the [client defaults](../src/features/atlas2026/shared/tiers.ts) for presentation; it does not change the database caller.

## Permission reference

These are **seeded** grants. The system-administrator bypass above also applies to keys not explicitly seeded to `t4plus`.

| Permission keys | Roles seeded |
|---|---|
| `referral.submit` | All seven tiers |
| `sponsorship.receive` | `t1`, `t2` |
| `sponsorship.give` | `t2b`, `t3`, `t3a`, `t4`, `t4plus` |
| `wallet.access`, `competency_cards.view`, `supervision.receive` | `t2`, `t2b`, `t3`, `t3a`, `t4`, `t4plus` |
| `leads.engage`, `warmline_agent.access`, `respite_shifts.take` | `t2b`, `t3a`, `t4`, `t4plus` |
| `enrollee_profile.write`, `regulation_variables.write` | `t3a`, `t4`, `t4plus` |
| `pickup.claim`, `route_plan.write`, `z_burden.resolve` | `t3a` |
| `supervision.give` | `t4`, `t4plus` |
| `secondment_schedule.view` | `t3` |
| `partner_profile.write`, `partner_milestones.write`, `heatmap.view`, `heatmap.toggle` | `t4plus` |
| `partner_capacity_submissions.read`, `partner_capacity_submissions.write`, `partner_capacity_submissions.delete` | `t4plus` for all three; the tier seed also names `partner` for read/write. Earlier grants can remain (see below). |
| `scribe.process`, `alayacare.read` | No ordinary tier is seeded. The [processor](it/mcp-consumer.md) also requires the operation to be enabled and configured. |

Sources: [tier grants](../supabase/migrations/20261104190300_tier_permissions.sql), [Peer Resident scope correction](../supabase/migrations/20261115183000_t2b_no_enrollee_access.sql), and [processor permission keys](../supabase/migrations/20261220194914_processor_permissions.sql). A menu is not a permission: **County Commons** is hidden even for a Coordinator, **My Station** has a [partner commissioning gate](users/partner-guide.md), and **warm line** requires [the agent capability](it/prayphone.md). Changing Scribe menu visibility grants neither recording access nor another person's encounter history.

**Partner capacity compatibility:** the [earlier authorization seed](../supabase/migrations/20260411041933_authorization_foundation.sql) granted all three capacity keys to the partner, navigator and administrator rows when present. The [tier migration](../supabase/migrations/20261104190000_tier_roles.sql) copied existing navigator grants to `t3a`; it did not remove the partner's delete key. Check effective grants on the target rather than inferring them from the later seed. These keys do not confer direct table writes or the administrator action to delete a completed survey.

## Set or end a tier

Use the tier standing editor on an existing person in Admin Directory or the person-to-tier matrix. Admin Records reads live people, and a person's role is the active `atlas.people_role_assignments` row. `atlas.fn_can_manage_tiers()` recognizes a system administrator or the `t4`/`t4plus` caller roles (from normalized claims or active assignments). New sign-ups with no open assignment get `t1`; an ordinary sign-up is not automatically a commissioned partner.

- Set the tier with the `atlas.fn_set_person_tier` Remote Procedure Call (RPC). It keeps the tier row and role assignments together. Do not edit `people_tiers.tier_key` or a tier role assignment by hand. The Lucid employee flag (`is_lucid_employee`) is the one field a tier manager updates directly.
- Inserting a cohort enrollment advances an **active Candidate standing** to Apprentice. A missing standing row, an alum or a higher tier is not promoted by that trigger.
- **Mark alum** (`atlas.fn_mark_tier_alum`) retains the tier label and closes the tier assignments. Readers count an assignment through its `ends_on` day; a tier closed today is therefore written with `ends_on = current_date - 1`. Tier-based grants stop that day. Setting a tier again reactivates the standing. An independently issued administrator claim is a separate access path.
- Grant or revoke `warmline_operator`, `mentor` or `group_facilitator` with `atlas.fn_grant_designation` / `atlas.fn_revoke_designation`. A grant requires an active `t2b` or higher. A designation is not the permission to take a warm-line shift or answer a call.
- An active Apprentice or higher earns the wallet badge and ribbon; an active Candidate earns the ribbon only with the Lucid employee flag. Alum earns neither. The [position colors](./atlas-branding-style-specification.md#color-has-a-context) identify a tier, not a permission.

## Assignments, shifts and follow-up

- **Caseload versus supervision:** Peer Navigators self-claim enrollments; supervisors can claim T2B Peer Residents and T3A Peer Navigators onto their own roster. A supervisory relationship does not give the supervisee a caseload. Admission assigns the new enrollment to its lead owner only if their active standing is `t3a`, `t4` or `t4plus`. Use the [wallet and lead procedures](users/navigator-guide.md).
- **Form timing:** Under Admin controls → Assessments, select encounter feedback, self-reflection, supervision sessions or supervisor weekly reviews. Choose whether it is scheduled, its start and repeat interval, then **save timing**. A weekly rule requires a weekday; a monthly rule uses days of the month or an ordinal weekday. Each form starts with a weekly Monday rule. The [form schedule definition](../supabase/migrations/20261124060000_form_schedules.sql) lists the editable columns. **Forced regulation review** and **Interval assessment rules** are separate settings.
- **Card aging:** In the same screen, select one of the three numbered wallet cards and **save thresholds**. A card becomes used at `used_after` (at least 1), then tattered at `tattered_after` (strictly greater); the [seed values](../supabase/migrations/20261218130000_card_aging_thresholds.sql) are 3 and 10. Changing these counts does not change when a form is due. If the editor shows fallback schedules or thresholds because its table was not read, saving is disabled.
- **Shifts:** `respite_shifts.take` and `warmline_agent.access` apply to their respective shift kinds. `supervision.give` enables scheduling and reviewing reports. Use the [planner and calendar runbook](it/calendar-subscriptions.md) for coverage, attendance and subscriptions. A shift or a designation does not replace the warm-line authorization check.
- **Pilot records:** Mock tier holders in the directory are not sign-in accounts. See the [pilot fixture and teardown instructions](../PILOT.md).

For table and command contracts, see the [database command reference](sql-rpc-contracts.md). For sign-in and enforcement, see [identity](it/auth-and-identity.md) and the [security model](it/security-model.md).

# Database Row-Level Security (RLS) inventory

A historic policy count cannot tell you what protects a particular installation. Use these **read-only** catalog queries with an operator account on the environment being reviewed. They report metadata, not client records. The [security model](./security-model.md) explains the expected paths.

## Tables and policies

The first query includes ordinary and partitioned tables and retains tables with **zero** policies. Zero policies with RLS enabled means default deny for normal roles; it does not mean table privileges were revoked or a privileged function cannot access the table.

```sql
select n.nspname as schema_name, c.relname as table_name,
       c.relrowsecurity as rls_enabled, c.relforcerowsecurity as rls_forced,
       count(p.oid) as policy_count
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
left join pg_policy p on p.polrelid = c.oid
where n.nspname = 'atlas' and c.relkind in ('r', 'p')
group by n.nspname, c.relname, c.relrowsecurity, c.relforcerowsecurity
order by n.nspname, c.relname;

select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_policies
where schemaname = 'atlas' or (schemaname = 'storage' and tablename = 'objects')
order by schemaname, tablename, policyname;
```

Check grants as well. A `SELECT` policy alone does not grant a read, and some writes use column-only privileges. Schema exposure and grants for a view or function are separate again.

```sql
select grantee, table_name, privilege_type
from information_schema.table_privileges
where table_schema = 'atlas' and grantee in ('PUBLIC', 'anon', 'authenticated', 'service_role')
order by table_name, grantee, privilege_type;

select grantee, table_name, column_name, privilege_type
from information_schema.column_privileges
where table_schema = 'atlas' and table_name in ('wallet_task_checks', 'form_schedules', 'card_aging_thresholds')
  and grantee = 'authenticated'
order by table_name, privilege_type, column_name;
```

## How to interpret selected results

- **Reference tables:** `roles`, `permissions` and `role_permissions` have authenticated read policies. This is different from the public Z-code reference data. Do not copy reference policies onto person records.
- **Default-deny examples:** `dw_export_watermarks`, `legacy_decommission_registry`, `prayphone_auth_handoffs` and `personal_calendar_links` have no direct app read path. Warehouse, handoff and [calendar](./calendar-subscriptions.md) access use different service grants; do not grant an app role access to the underlying tables to make a client call succeed.
- **Personal and operational records:** `scribe_encounters` checks `created_by = auth.uid()`. Wallet checks combine the caller's `person_id` with `wallet.access`. `form_schedules` and `card_aging_thresholds` instead allow authenticated reads and limited system-administrator updates. Use [tiers](../tiers.md) for their columns and constraints.
- **Referral intake:** the [referral privacy migration](../../supabase/migrations/20261220194814_privacy_referral_intake.sql) revokes app table grants and drops the former public-insert/staff-read/update policies. An installation on that version accepts submissions through `fn_submit_public_referral`, not a public table grant. Direct `leads` reads require a mapped person, `leads.engage`, and either ownership or system-administrator status. Unowned pickup uses the limited card functions.
- **Navigator records:** the [navigator privacy migration](../../supabase/migrations/20261220194810_privacy_navigator_records.sql) binds records to verified people and relationships. A text display name or a sponsorship is not permission to read another person's assessment or session text.
- **Object storage:** the [profile media migration](../../supabase/migrations/20261220194821_privacy_profile_media.sql) makes `profile-images` private. Inspect both `storage.objects` policies **and** `storage.buckets.public`; a metadata policy alone is not protection for a public object.
- **Case records:** the [case-record migration](../../supabase/migrations/20261220200834_privacy_case_records.sql) enables Row-Level Security (RLS) on `enrollee_case_intakes`, `enrollee_route_assignments`, `enrollee_timeline_configs`, `enrollee_route_log_events` and `enrollee_regulation_review_settings`. Staff access follows an active enrollment; writes also require `enrollee_profile.write` or `regulation_variables.write`.
- **Other managed schemas:** `auth`, `realtime`, `storage`, `supabase_migrations` and `vault` belong to Supabase. An Atlas table inventory is not a reason to bulk-change their policies.

For view modes use section F of the [production preflight](../../verification/prod_commission_verify.sql); section D checks RLS flags on **selected** tables, not all tables. Sections I/J check the five navigator workflows, the scoped case-record tables, `app_config_documents`, `profile_images`, Storage object policies and the bucket flag. The effective-grant probes include `PUBLIC`, inherited roles, column-level writes, `ALL` policies, an omitted `WITH CHECK`, owner/bypass and `TRUNCATE`. These are not just policy-name checks. A broad predicate without today's command grant is reported separately from a broad predicate on a granted command.

The mixed-person keys `route_logs`, `navigator_program_state`, the unsuffixed `account_settings`, `admin_portal_registry`, `enrollee_intake:`, `route_assignment:` and `timeline_config:` are not ordinary global preferences. The navigator migration quarantines `navigator_program_state`. The [case-record migration](../../supabase/migrations/20261220200834_privacy_case_records.sql) copies mapped intakes, assignments, timelines, route logs and per-enrollee review settings into scoped tables, then quarantines the leftover mixed documents. Section I combines known permissive and restrictive clauses per synthetic key and command side, without executing policy helpers or fetching payloads. Caller-dependent predicates, including another account's `account_settings:` key, need the populated synthetic tests. An unfamiliar or caller-dependent predicate needs a **populated synthetic** allowed/denied test through the same command/view the app uses. Test the five workflows individually, including reflections and an old ambiguous row. A `profile_images` policy that calls a helper can pass the broad-predicate screen while the bucket remains public; check `storage.objects` and the bucket flag as well. Validate media access using a real synthetic file, not just its metadata. See [target checks](./privacy-evidence-and-recovery.md#target-checks-without-collecting-clinical-records) and the [site smoke tests](../partner-go-live-checklist.md); do not run the behavior tests as the database owner.

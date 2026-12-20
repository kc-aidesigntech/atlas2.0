-- =============================================================================
-- Atlas production commissioning pre-flight (read-only).
--
-- Purpose:
-- - Fail loud if pilot/demo Auth users are present (must not ship to production)
-- - Confirm Row-Level Security (RLS) is enabled on core domain tables
-- - Confirm legacy public partner-capacity authorization toggles are off
-- - Inventory remaining SECURITY DEFINER views for the security residual packet
-- - Spot-check identity bridge and required command Remote Procedure Calls (RPCs)
-- - Inspect effective client grants/policies, media visibility, Transport Layer
--   Security (TLS) and logging configuration without returning records or file paths
--
-- SELECT only. A-C count account/setting data; D-F and I-L are catalog or
-- infrastructure metadata only. Read ALL results: an exit code of zero means
-- the queries ran, not that every gate passed.
--
-- Companion docs:
--   docs/production-go-live-hard-gates.md
--   docs/partner-go-live-checklist.md
--   docs/it/security-model.md
--   PILOT.md
-- =============================================================================

-- ---------------------------------------------------------------------------
-- A) Pilot / demo Auth users must be ABSENT in production.
--    The count includes fixed seed identities even if someone renamed a login.
-- ---------------------------------------------------------------------------
select count(*) as pilot_user_count, count(*) = 0 as gate_1_no_pilot_auth_users_ok
from auth.users u
where
  lower(u.email) like 'pilot.%@atlas.test'
  or lower(u.email) like 'demo.%@atlas.test'
  or u.id in (
    'a11ce000-0000-0000-0000-000000000001',
    'a11ce000-0000-0000-0000-000000000002',
    'a11ce000-0000-0000-0000-000000000003',
    'a11ce000-0000-0000-0000-000000000004',
    'de300000-0000-0000-0000-0000000000c1'
  );

-- ---------------------------------------------------------------------------
-- B) Identity bridge snapshot (every Auth user should map to atlas.people).
--    Investigate missing or ambiguous mappings before go-live.
-- ---------------------------------------------------------------------------
select count(*) as auth_user_count,
       count(*) filter (where matches = 1) as uniquely_mapped_count,
       count(*) filter (where matches = 0) as missing_bridge_count,
       count(*) filter (where matches > 1) as ambiguous_bridge_count
from auth.users u
cross join lateral (
  select count(*) as matches from atlas.people p
  where p.id = u.id or p.external_ref = u.id::text
) bridge;

-- ---------------------------------------------------------------------------
-- C) Legacy public partner-capacity toggles — expect enabled = false in prod.
-- ---------------------------------------------------------------------------
select
  setting_key,
  enabled,
  case
    when enabled is distinct from true then 'ok'
    else 'FAIL: disable before production traffic'
  end as gate_result
from atlas.authorization_settings
where setting_key in (
  'allow_legacy_public_partner_capacity_read',
  'allow_legacy_public_partner_capacity_write',
  'allow_legacy_public_partner_capacity_delete'
)
order by setting_key;

-- If the settings rows are missing entirely, surface that — missing is safer than
-- an implicit public write path, but ops should confirm the foundation migration ran.
select
  count(*) as legacy_capacity_setting_rows
from atlas.authorization_settings
where setting_key in (
  'allow_legacy_public_partner_capacity_read',
  'allow_legacy_public_partner_capacity_write',
  'allow_legacy_public_partner_capacity_delete'
);

-- ---------------------------------------------------------------------------
-- D) RLS enabled on core domain tables (expected: relrowsecurity = true).
-- ---------------------------------------------------------------------------
with required(table_name) as (select unnest(array[
    'enrollments',
    'enrollees',
    'people',
    'partner_stations',
    'enrollee_z_codes',
    'navigator_assignments',
    'supervisor_navigator_assignments',
    'assessment_submissions',
    'partner_service_capacity_submissions',
    'public_referral_intake_events',
    'people_role_assignments',
    'app_config_documents',
    'enrollee_case_intakes',
    'enrollee_route_assignments',
    'enrollee_timeline_configs',
    'enrollee_route_log_events',
    'enrollee_regulation_review_settings'
]))
select table_name, c.relrowsecurity as rls_enabled, c.relforcerowsecurity as rls_forced,
       case when c.oid is null then 'FAIL: missing table'
            when c.relrowsecurity then 'ok' else 'FAIL: enable RLS' end as gate_result
from required
left join pg_class c on c.oid = to_regclass(format('atlas.%I', table_name)) and c.relkind in ('r','p')
order by table_name;

-- ---------------------------------------------------------------------------
-- E) Required command RPCs present (existence check only).
-- ---------------------------------------------------------------------------
select
  function_name,
  to_regprocedure(signature) is not null as exists_with_signature,
  case
    when to_regprocedure(signature) is not null then 'ok'
    else 'FAIL: missing RPC — apply migrations'
  end as gate_result
from (
  values
    ('fn_current_person_id', 'atlas.fn_current_person_id()'),
    ('fn_can_access_enrollment_as_staff', 'atlas.fn_can_access_enrollment_as_staff(uuid)'),
    ('fn_save_partner_service_capacity', 'atlas.fn_save_partner_service_capacity(jsonb)'),
    ('fn_save_regulation_test_submission', 'atlas.fn_save_regulation_test_submission(jsonb)'),
    ('fn_navigator_assign_enrollment_to_self', 'atlas.fn_navigator_assign_enrollment_to_self(uuid)'),
    ('fn_access_matrix_save_partner_contacts', 'atlas.fn_access_matrix_save_partner_contacts(uuid,uuid[])'),
    ('fn_submit_navigator_encounter', 'atlas.fn_submit_navigator_encounter(uuid,uuid,uuid,jsonb,text,text)'),
    ('fn_submit_public_referral', 'atlas.fn_submit_public_referral(text,jsonb)'),
    ('fn_admin_portal_registry', 'atlas.fn_admin_portal_registry()'),
    ('fn_workspace_role_policies', 'atlas.fn_workspace_role_policies()')
) as required(function_name, signature);

-- ---------------------------------------------------------------------------
-- F) Security residual inventory (informational — does not auto-fail).
--    Postgres 15+ stores security_invoker on view reloptions; absent option
--    means classic SECURITY DEFINER view semantics (owner privileges).
-- ---------------------------------------------------------------------------
select
  n.nspname as schema_name,
  c.relname as view_name,
  pg_get_userbyid(c.relowner) as owner,
  case
    when coalesce(
      (
        select option_value
        from pg_options_to_table(c.reloptions)
        where option_name = 'security_invoker'
        limit 1
      ),
      'false'
    ) = 'true' then 'security_invoker'
    else 'security_definer_or_default'
  end as security_mode
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'atlas'
  and c.relkind = 'v'
  and c.relname in (
    'v_navigator_route_candidates',
    'v_county_z_code_heatmap',
    'v_admin_data_quality',
    'v_partner_station_directory',
    'v_partners_page_records',
    'v_supervisor_navigator_competency_rollup',
    'v_partner_z_code_burden',
    'v_navigator_enrollment_requests',
    'v_enrollment_station_markers',
    'v_singlepane_enrollee_profiles',
    'v_singlepane_enrollee_domain_loads',
    'v_people_directory'
  )
order by c.relname;

-- Broad count of atlas views still on definer/default (residual signal only).
select
  count(*) filter (
    where coalesce(
      (
        select option_value
        from pg_options_to_table(c.reloptions)
        where option_name = 'security_invoker'
        limit 1
      ),
      'false'
    ) <> 'true'
  ) as atlas_views_not_marked_security_invoker,
  count(*) as atlas_view_total
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'atlas'
  and c.relkind = 'v';

-- ---------------------------------------------------------------------------
-- G) Per-site commissioning is recorded separately; this packet contains no
--    partner names, account identifiers, file paths or capacity survey rows.
-- ---------------------------------------------------------------------------
-- ---------------------------------------------------------------------------
-- H) A-D report their own results, including missing tables and fixed pilot
--    identities. The remaining probes are independent; none supersedes another.
-- ---------------------------------------------------------------------------

-- I) Direct access to navigator records, case records, mixed-person configuration and media.
-- The grant functions include PUBLIC, inherited privileges and column grants.
-- ALL applies to each command; PostgreSQL inherits USING for an omitted WITH
-- CHECK. For mixed configuration, restrictive and permissive policies are
-- combined per command, policy side, client role and synthetic document key.
-- This screens known unsafe shapes; arbitrary helper bodies, views and command
-- RPCs need the synthetic cross-person behavior tests. A clean screen is not
-- proof against every possible predicate.
with targets(schema_name, table_name, family) as (values
  ('atlas','navigator_ipscc_encounter_submissions','command-only encounter'),
  ('atlas','navigator_ips_self_assessments','workflow'),
  ('atlas','supervisor_ips_assessments','workflow'),
  ('atlas','navigator_create_sessions','workflow'),
  ('atlas','navigator_create_reflections','workflow'),
  ('atlas','app_config_documents','config'),
  ('atlas','profile_images','image metadata'),
  ('atlas','account_profile_images','image metadata'),
  ('atlas','enrollee_case_intakes','case record'),
  ('atlas','enrollee_route_assignments','case record'),
  ('atlas','enrollee_timeline_configs','case record'),
  ('atlas','enrollee_route_log_events','case record'),
  ('atlas','enrollee_regulation_review_settings','case record'),
  ('storage','objects','object')
), clients(role_name) as (values ('anon'),('authenticated')),
commands(command, code, privilege) as (values
  ('SELECT','r','SELECT'),('INSERT','a','INSERT'),('UPDATE','w','UPDATE'),('DELETE','d','DELETE')
), access as (
  select t.*, k.role_name, cmd.*, c.oid as relation_id, c.relrowsecurity,
         r.oid as role_id, has_schema_privilege(r.oid,c.relnamespace,'USAGE') as schema_usage,
         r.rolsuper or r.rolbypassrls or
           (pg_has_role(r.oid,c.relowner,'USAGE') and not c.relforcerowsecurity) as bypass,
         has_table_privilege(r.oid,c.oid,'TRUNCATE') as can_truncate,
         case when command='DELETE' then has_table_privilege(r.oid,c.oid,privilege)
              else has_any_column_privilege(r.oid,c.oid,privilege) end as granted
  from targets t cross join clients k cross join commands cmd
  left join pg_class c on c.oid = to_regclass(format('%I.%I',schema_name,table_name)) and c.relkind in ('r','p')
  left join pg_roles r on r.rolname = role_name
), sides as (
  select a.*, p.polname, p.polpermissive, expr.side, expr.predicate
  from access a
  left join pg_policy p on p.polrelid=relation_id and p.polcmd::text in ('*',code) and exists (
    select from unnest(p.polroles) member where case when member=0 then true else pg_has_role(role_id,member,'USAGE') end
  )
  cross join lateral (values
    ('existing', coalesce(pg_get_expr(p.polqual,p.polrelid),'true')),
    ('new', coalesce(pg_get_expr(p.polwithcheck,p.polrelid),pg_get_expr(p.polqual,p.polrelid),'true'))
  ) expr(side,predicate)
  where (side='existing' and command <> 'INSERT') or (side='new' and command in ('INSERT','UPDATE'))
), classified as (
  select s.*, case
    when polname is null or not polpermissive then null
    when regexp_replace(lower(predicate),'[()[:space:]]','','g') in
      ('true','auth.uidisnotnull','auth.role=''authenticated''::text','1=1') then 'unconditional or login-only'
    when family='object' and predicate ~* 'bucket_id *= *''profile-images'''
      and predicate !~* '(auth\.|atlas[_a-z0-9]*\.(fn_|can_)|current_user|session_user|current_setting)' then 'media bucket/prefix without caller scope'
  end as broad
  from sides s where family <> 'config'
), config_keys(label, sample_key) as (values
  ('global route logs','route_logs'),('global navigator snapshot','navigator_program_state'),
  ('global account settings','account_settings'),('other account','account_settings:00000000-0000-4000-8000-000000000001'),
  ('other intake','enrollee_intake:synthetic'),('other route assignment','route_assignment:synthetic'),
  ('other timeline','timeline_config:enrollment:synthetic'),('other troubleshooting grant','partner_troubleshooting_grant:synthetic'),
  ('admin registry','admin_portal_registry')
), config_expressions as (
  select s.*, k.*,
         case when not exists (
           select from regexp_matches(predicate, $re$'([^']*)'$re$, 'g') literal
           where literal[1] !~ '^[a-zA-Z0-9_:%.-]+$'
         ) then regexp_replace(replace(predicate,'::text',''),'[()[:space:]]','','g') end as compact
  from sides s cross join config_keys k where family='config'
), config_atoms as (
  select x.*, regexp_replace(compact, $re$^surface='singlepane'ANDversion='runtime-v1'AND$re$, '') as atoms
  from config_expressions x
), config_truth as (
  -- Evaluate only constants, exact exclusions and the historic OR-of-key tests
  -- on synthetic singlepane/runtime-v1 keys. No policy code or function is
  -- executed. Arbitrary caller-dependent or unfamiliar predicates remain unknown.
  select x.*, case
    when polname is null then null
    when compact in ('true','false') then compact='true'
    when compact ~ $re$^config_key<>'[a-zA-Z0-9_:%.-]+'$$re$
      then sample_key <> substring(compact from $re$^config_key<>'([^']+)'$$re$)
    when atoms ~ $re$^config_key(=|~~)'[a-zA-Z0-9_:%.-]+'(ORconfig_key(=|~~)'[a-zA-Z0-9_:%.-]+')*$$re$
      then exists (
        select from regexp_matches(atoms, $re$config_key(=|~~)'([^']+)'$re$, 'g') term
        where case when term[1]='=' then sample_key=term[2] else sample_key like term[2] end
      )
  end as admits from config_atoms x
), config_sides as (
  select schema_name,table_name,role_name,label,command,side,
         relation_id,role_id,relrowsecurity,schema_usage,granted,bypass,can_truncate,
         count(*) filter (where polpermissive and admits is true)>0 as any_allow,
         count(*) filter (where polpermissive and admits is null)>0 as uncertain_allow,
         count(*) filter (where not polpermissive and admits is false)>0 as any_deny,
         count(*) filter (where not polpermissive and admits is null)>0 as uncertain_deny
  from config_truth
  group by schema_name,table_name,role_name,label,command,side,relation_id,role_id,relrowsecurity,schema_usage,granted,bypass,can_truncate
), config_access as (
  select c.*, schema_usage and granted and any_allow and not any_deny and not uncertain_deny as open_side,
         schema_usage and granted and not any_deny and (any_allow or uncertain_allow)
           and (uncertain_allow or uncertain_deny) as needs_test
  from config_sides c
)
select schema_name, table_name, role_name,
       coalesce(string_agg(distinct command, ',' order by command) filter (where schema_usage and granted), 'none') as direct_grants,
       coalesce(string_agg(distinct (command||'/'||side||': '||broad), '; ') filter (where broad is not null), 'none') as flagged_predicates,
       case when bool_or(relation_id is null or role_id is null) then 'FAIL: missing relation or client role'
            when not bool_and(relrowsecurity) then 'FAIL: RLS disabled'
            when bool_or(schema_usage and can_truncate) then 'FAIL: effective TRUNCATE bypasses row policies'
            when bool_or(schema_usage and granted and bypass) then 'FAIL: client can bypass row policies'
            when bool_or(schema_usage and granted and broad is not null) then 'FAIL: broad policy on granted command'
            when bool_or(schema_usage and granted and (family='command-only encounter'
              or (family='workflow' and (role_name='anon' or command='DELETE')))) then 'FAIL: direct grant outside workflow contract'
            when bool_or(broad is not null) then 'REVIEW: broad policy without current command grant'
            else 'ok: no known broad direct path; run role tests' end as gate_result
from classified group by schema_name,table_name,role_name
union all
select schema_name, table_name||' / '||label, role_name,
       coalesce(string_agg(distinct command, ',' order by command) filter (where schema_usage and granted),'none'),
       coalesce(string_agg(command||'/'||side, '; ' order by command,side) filter (where open_side),'none'),
       case when bool_or(relation_id is null or role_id is null) then 'FAIL: missing relation or client role'
            when not bool_and(relrowsecurity) then 'FAIL: RLS disabled'
            when bool_or(schema_usage and can_truncate) then 'FAIL: effective TRUNCATE bypasses row policies'
            when bool_or(schema_usage and granted and bypass) then 'FAIL: client can bypass row policies'
            when bool_or(open_side) then 'FAIL: sensitive config key without caller scope on granted policy side'
            when bool_or(needs_test) then 'REVIEW: caller-dependent or unrecognized config predicate; run role tests'
            else 'ok: sample key denied by policies or grants' end
from config_access group by schema_name,table_name,role_name,label order by 1,2,3;

-- J) Bucket visibility is independent of Storage object policies. It is
-- possible for anonymous listing to be denied while public downloads succeed.
select 'profile-images' as bucket,
       case when count(*)<>1 then 'FAIL: required bucket missing'
            when bool_and(public is false) then 'ok: private bucket flag'
            else 'FAIL: public bucket' end as gate_result
from storage.buckets where id='profile-images';

-- K) TLS support and this single connection, not host-wide enforcement or
-- certificate verification. A local socket/management proxy is not a test of
-- the application's external connection. No addresses or certificates emitted.
select current_setting('ssl',true) as server_ssl, current_setting('ssl_min_protocol_version',true) as minimum_protocol,
       s.ssl as backend_session_tls, s.version as backend_session_protocol,
       case when current_setting('ssl',true) is distinct from 'on'
              or coalesce(current_setting('ssl_min_protocol_version',true),'') not in ('TLSv1.2','TLSv1.3')
              then 'FAIL: server TLS disabled or minimum below 1.2'
            when inet_client_addr() is null or s.ssl is distinct from true then 'REVIEW: session does not demonstrate external TLS'
            else 'ok: encrypted backend session; verify provider enforcement separately' end as gate_result
from (select pg_backend_pid() as pid) backend left join pg_stat_ssl s using (pid);

-- L) Only the listed logging settings are returned, never statements, arguments,
-- request headers, log bodies or arbitrary role settings. Settings seen by this
-- session need not be the settings inherited by the application connection.
with wanted(name) as (values
  ('log_statement'),('log_min_error_statement'),('log_min_duration_statement'),
  ('log_min_duration_sample'),('log_statement_sample_rate'),('log_transaction_sample_rate'),
  ('log_parameter_max_length'),('log_parameter_max_length_on_error'),
  ('log_connections'),('log_disconnections'),('pgaudit.log'),('pgaudit.log_parameter'),('pgaudit.log_statement')
), settings as (
  select 'current session' as scope, w.name, s.setting from wanted w left join pg_settings s using(name)
  union all
  select case when d.setdatabase=0 then 'all databases' else 'this database' end||' / '||
         coalesce(r.rolname::text,'all roles'), w.name, substring(v from position('=' in v)+1)
  from pg_db_role_setting d
  join pg_database db on db.datname=current_database() and d.setdatabase in (0,db.oid)
  left join pg_roles r on r.oid=d.setrole
  cross join lateral unnest(d.setconfig) v
  join wanted w on w.name=split_part(v,'=',1)
  where d.setrole=0 or r.rolname in ('anon','authenticated','authenticator','service_role')
)
select scope, name, setting, case
  when setting is null then 'REVIEW: not visible or not installed'
  when name='log_statement' and lower(setting) in ('all','mod') then 'REVIEW: writes or statements may contain payloads'
  when name='log_min_error_statement' and lower(setting) not in ('fatal','panic') then 'REVIEW: errors can include the failing statement'
  when name in ('log_min_duration_statement','log_min_duration_sample') and setting<>'-1' then 'REVIEW: slow or sampled statements may include text'
  when name='log_transaction_sample_rate' and setting::numeric>0 then 'REVIEW: transaction statements sampled'
  when name in ('log_parameter_max_length','log_parameter_max_length_on_error') and setting<>'0' then 'REVIEW: parameters can be included'
  when name='pgaudit.log_parameter' and lower(setting)='on' then 'REVIEW: audit parameters enabled'
  when name='pgaudit.log' and lower(setting)<>'none' then 'REVIEW: check enabled classes and statement text'
  else 'observed; verify audit coverage and sink redaction separately' end as gate_result
from settings order by scope,name;

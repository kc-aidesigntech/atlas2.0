-- Run through scripts/test-case-record-privacy.py; all identities and text below are synthetic.
-- These checks use Row-Level Security (RLS) as the authenticated caller, not as the database owner.
\if :{?seed_legacy}
insert into atlas.people(id,external_ref,email,display_name) select
  ('aaaaaaaa-0000-4000-8000-' || lpad(n::text,12,'0'))::uuid,
  ('aaaaaaaa-0000-4000-8000-' || lpad((n+100)::text,12,'0')),
  'synthetic-'||n||'@example.invalid',case when n in (1,2) then 'Shared label' else 'Synthetic '||n end
from generate_series(1,12) n;
insert into atlas.people_role_assignments(person_id,role_id)
select ('aaaaaaaa-0000-4000-8000-' || lpad(n::text,12,'0'))::uuid, r.id
from (values (1,'t3a'),(2,'t3a'),(3,'t4'),(4,'t4'),(5,'t2b'),(6,'t2b'),
  (7,'partner'),(8,'enrollee'),(9,'t4plus'),(10,'t2'),(11,'t4')) a(n,key)
join atlas.roles r on r.role_key=a.key;
insert into atlas.enrollees(id,person_id) values
  ('aaaaaaaa-0000-4000-8000-000000000031','aaaaaaaa-0000-4000-8000-000000000008'),
  ('aaaaaaaa-0000-4000-8000-000000000032','aaaaaaaa-0000-4000-8000-000000000012');
insert into atlas.enrollments(id,enrollee_id,start_date) values
  ('aaaaaaaa-0000-4000-8000-000000000041','aaaaaaaa-0000-4000-8000-000000000031',current_date),
  ('aaaaaaaa-0000-4000-8000-000000000042','aaaaaaaa-0000-4000-8000-000000000032',current_date);
insert into atlas.navigator_assignments(id,enrollment_id,navigator_person_id) values
  ('aaaaaaaa-0000-4000-8000-000000000051','aaaaaaaa-0000-4000-8000-000000000041','aaaaaaaa-0000-4000-8000-000000000001'),
  ('aaaaaaaa-0000-4000-8000-000000000052','aaaaaaaa-0000-4000-8000-000000000042','aaaaaaaa-0000-4000-8000-000000000002');
insert into atlas.supervisor_navigator_assignments(supervisor_person_id,navigator_person_id) values
  ('aaaaaaaa-0000-4000-8000-000000000003','aaaaaaaa-0000-4000-8000-000000000001'),
  ('aaaaaaaa-0000-4000-8000-000000000004','aaaaaaaa-0000-4000-8000-000000000002');
insert into atlas.app_config_documents(surface,config_key,version,payload) values
('singlepane','enrollee_intake:aaaaaaaa-0000-4000-8000-000000000031','runtime-v1','{"enrolleeId":"aaaaaaaa-0000-4000-8000-000000000031","fullName":"Synthetic Intake","dob":"2000-01-01","caseId":"CASE-31","email":"intake-31@example.invalid","assignedNavigator":"Shared label","enrollmentStartIso":"2026-01-01","zCodeTags":[]}'),
('singlepane','enrollee_intake:unmapped','runtime-v1','{"fullName":"Unmapped intake"}'),
('singlepane','route_assignment:aaaaaaaa-0000-4000-8000-000000000031','runtime-v1','{"enrolleeId":"aaaaaaaa-0000-4000-8000-000000000031","stationId":"station-1","stationName":"Synthetic station","assignedAtIso":"2026-01-02","phase":"regulation","matchedZCodes":[]}'),
('singlepane','timeline_config:enrollee:aaaaaaaa-0000-4000-8000-000000000031','runtime-v1','{"planStartIso":"2026-01-01","durationMonths":9,"maxDurationMonths":12,"gates":[]}'),
('singlepane','route_logs','runtime-v1','[{"id":"log-31","enrolleeId":"aaaaaaaa-0000-4000-8000-000000000031","label":"Synthetic milestone","timestampIso":"2026-01-03T00:00:00.000Z","status":"completed","phase":"regulation","milestoneType":"intervention","domainsRelieved":["social"],"stationIcon":"check","timelinePositionRatio":null},{"id":"log-unmapped","enrolleeId":"not-an-enrollee","label":"Unmapped log","timestampIso":"2026-01-03T00:00:00.000Z","status":"completed","phase":"regulation","milestoneType":"intervention","domainsRelieved":["social"]}]'),
('singlepane','regulation_review_settings','runtime-v1','{"defaultCadence":"weekly","isActiveForNewEnrollees":true,"enrolleeSettings":{"aaaaaaaa-0000-4000-8000-000000000031":{"enrolleeId":"aaaaaaaa-0000-4000-8000-000000000031","enrolleeName":"Synthetic Intake","isActive":true,"cadence":null,"updatedAtIso":"2026-01-04T00:00:00.000Z"},"missing":{"enrolleeName":"Unmapped review"}},"updatedAtIso":"2026-01-04T00:00:00.000Z"}'),
('singlepane','admin_portal_registry','runtime-v1','{"people":[{"id":"person-1","email":"directory@example.invalid"}],"rolePolicies":{"t3a":{"screenToggles":{}}},"customEnrollees":[{"fullName":"Custom synthetic"}]}'),
('singlepane','account_settings','runtime-v1','{"fullName":"Legacy shared account"}'),
('singlepane','account_settings:aaaaaaaa-0000-4000-8000-000000000101','runtime-v1','{"fullName":"Navigator one"}'),
('singlepane','account_settings:aaaaaaaa-0000-4000-8000-000000000102','runtime-v1','{"fullName":"Navigator two"}'),
('singlepane','service_capacity_survey','2026-z-burden-v2','{"scale":[],"sections":[]}'),
('singlepane','partner_troubleshooting_grant:aaaaaaaa-0000-4000-8000-000000000071','runtime-v1','{"partnerId":"aaaaaaaa-0000-4000-8000-000000000071","organizationName":"Synthetic partner","allowedMenus":[],"allowWrite":false}');
\else
create function pg_temp.k(n int) returns uuid language sql immutable as $$
  select ('aaaaaaaa-0000-4000-8000-' || lpad(n::text,12,'0'))::uuid
$$;
create function pg_temp.ok(pass boolean, label text) returns void language plpgsql as $$
begin
  if pass is distinct from true then raise exception 'FAILED: %',label; end if;
  raise notice 'PASS: %',label;
end $$;
create function pg_temp.deny(command text) returns void language plpgsql as $$
begin
  execute command;
  raise exception 'Expected insufficient privilege or hidden row';
exception when insufficient_privilege then return;
         when check_violation then return;
end $$;
create function pg_temp.login(n int) returns void language sql as $$
  select set_config('request.jwt.claims',jsonb_build_object('sub',pg_temp.k(n+100),
    'email','synthetic-'||n||'@example.invalid','app_metadata','{}'::jsonb)::text,false)::text is not null
$$;

-- The migration copied mapped legacy rows and retained unmapped payloads privately.
select pg_temp.ok((select count(*)=1 from atlas.enrollee_case_intakes where enrollee_id=pg_temp.k(31)
  and payload->>'caseId'='CASE-31'),'mapped intake copied');
select pg_temp.ok((select count(*)=1 from atlas.enrollee_route_log_events where id='log-31'),'mapped route log copied');
select pg_temp.ok((select payload->'enrolleeSettings'='{}'::jsonb from atlas.app_config_documents
  where config_key='regulation_review_settings'),'shared regulation document no longer stores enrollee names');
select pg_temp.ok(exists(select from atlas.app_config_documents where config_key='enrollee_intake:unmapped'
  and payload->>'fullName'='Unmapped intake'),'unmapped intake retained in the original document');

set role anon;
select pg_temp.deny('select * from atlas.enrollee_case_intakes');
select pg_temp.deny('select * from atlas.enrollee_route_log_events');
select pg_temp.deny('select atlas.fn_admin_portal_registry()');
\echo PASS anonymous access denied

reset role; set role authenticated;
select pg_temp.login(1);
select pg_temp.ok((select count(*)=1 from atlas.enrollee_case_intakes),'assigned navigator reads only the assigned intake');
select pg_temp.ok((select payload->>'caseId'='CASE-31' from atlas.enrollee_case_intakes),'assigned intake contents remain available to the assignee');
select pg_temp.ok((select count(*)=1 from atlas.enrollee_route_assignments),'assigned navigator reads the assigned route');
select pg_temp.ok((select count(*)=1 from atlas.enrollee_timeline_configs),'assigned navigator reads the assigned timeline');
select pg_temp.ok((select count(*)=1 from atlas.enrollee_route_log_events),'assigned navigator reads the assigned route log');
select pg_temp.ok((select count(*)=1 from atlas.enrollee_regulation_review_settings),'assigned navigator reads the assigned review setting');
select pg_temp.ok(not exists(select from atlas.app_config_documents where config_key in
  ('route_logs','account_settings','admin_portal_registry') or config_key like 'enrollee_intake:%'
  or config_key like 'route_assignment:%' or config_key like 'timeline_config:%'),
  'mixed-person configuration keys stay hidden');
select pg_temp.ok(exists(select from atlas.app_config_documents where config_key='service_capacity_survey'),
  'shared survey configuration remains readable');
select pg_temp.ok(exists(select from atlas.app_config_documents where config_key='account_settings:'||pg_temp.k(101)::text)
  and not exists(select from atlas.app_config_documents where config_key='account_settings:'||pg_temp.k(102)::text),
  'account settings stay with the signed-in account');
select pg_temp.ok(atlas.fn_admin_portal_registry() is null,'navigator cannot read the administrator registry');
select pg_temp.ok(atlas.fn_workspace_role_policies() ? 't3a','navigator receives role overlays without directory emails');
select pg_temp.deny($c$insert into atlas.enrollee_case_intakes(enrollee_id,payload)
  values (pg_temp.k(32), jsonb_build_object('enrolleeId', pg_temp.k(32)::text, 'caseId', 'CASE-32'))$c$);
insert into atlas.enrollee_case_intakes(enrollee_id,payload)
  values (pg_temp.k(31), jsonb_build_object('enrolleeId', pg_temp.k(31)::text, 'fullName', 'Synthetic Intake',
    'dob', '2000-01-01', 'caseId', 'CASE-31-B', 'email', 'intake-31@example.invalid',
    'assignedNavigator', 'Shared label', 'enrollmentStartIso', '2026-01-01', 'zCodeTags', '[]'::jsonb))
  on conflict (enrollee_id) do update set payload = excluded.payload;
select pg_temp.ok((select payload->>'caseId'='CASE-31-B' from atlas.enrollee_case_intakes where enrollee_id=pg_temp.k(31)),
  'assigned navigator can update the assigned intake');
\echo PASS assigned navigator scope

select pg_temp.login(2);
select pg_temp.ok(not exists(select from atlas.enrollee_case_intakes where enrollee_id=pg_temp.k(31))
  and not exists(select from atlas.enrollee_route_log_events where enrollee_id=pg_temp.k(31)),
  'unrelated navigator cannot read another caseload');
update atlas.enrollee_case_intakes set payload = payload || '{"caseId":"CHANGED"}' where enrollee_id=pg_temp.k(31);
reset role;
select pg_temp.ok((select payload->>'caseId'='CASE-31-B' from atlas.enrollee_case_intakes where enrollee_id=pg_temp.k(31)),
  'unrelated navigator cannot change another intake');
set role authenticated;
\echo PASS unrelated navigator denied

select pg_temp.login(3);
select pg_temp.ok((select count(*)=1 from atlas.enrollee_case_intakes where enrollee_id=pg_temp.k(31)),
  'supervisor reads the supervised navigator caseload');
select pg_temp.login(4);
select pg_temp.ok(not exists(select from atlas.enrollee_case_intakes where enrollee_id=pg_temp.k(31)),
  'unrelated supervisor cannot read the other caseload');
select pg_temp.login(7);
select pg_temp.ok(not exists(select from atlas.enrollee_case_intakes)
  and not exists(select from atlas.app_config_documents where config_key='admin_portal_registry'),
  'partner cannot read case records or the administrator registry');
select pg_temp.login(8);
select pg_temp.ok((select count(*)=1 from atlas.enrollee_case_intakes where enrollee_id=pg_temp.k(31)),
  'enrollee reads their own intake');
update atlas.enrollee_case_intakes set payload = payload || '{"caseId":"SELF"}' where enrollee_id=pg_temp.k(31);
select pg_temp.ok((select payload->>'caseId'='CASE-31-B' from atlas.enrollee_case_intakes where enrollee_id=pg_temp.k(31)),
  'enrollee cannot rewrite the intake');
select pg_temp.login(9);
select pg_temp.ok((select count(*)=1 from atlas.enrollee_case_intakes),'system administrator reads mapped intakes');
select pg_temp.ok(atlas.fn_admin_portal_registry()->'people'->0->>'email'='directory@example.invalid',
  'system administrator reads the registry through the dedicated reader');
select pg_temp.ok(not exists(select from atlas.app_config_documents where config_key='admin_portal_registry'),
  'administrator table read still cannot open the quarantined registry document');
\echo PASS supervisor, partner, enrollee and administrator boundaries

reset role;
update atlas.navigator_assignments set ends_on=current_date-1 where id=pg_temp.k(51);
set role authenticated;
select pg_temp.login(1);
select pg_temp.ok(not exists(select from atlas.enrollee_case_intakes where enrollee_id=pg_temp.k(31)),
  'ended assignment withdraws intake access');
select pg_temp.login(3);
select pg_temp.ok(not exists(select from atlas.enrollee_case_intakes where enrollee_id=pg_temp.k(31)),
  'ended navigator assignment withdraws supervisor access');
reset role;
select pg_temp.ok(exists(select from atlas_case_private.unmapped_legacy_records where source_key='enrollee_intake:unmapped')
  and exists(select from atlas.app_config_documents where config_key='route_logs'),
  'unmapped legacy payloads remain stored for controlled reconciliation');
\echo PASS reassignment withdrawal and retained legacy history
\endif

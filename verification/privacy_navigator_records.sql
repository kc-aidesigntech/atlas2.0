-- Run through scripts/test-navigator-record-privacy.py; all identities and text below are synthetic.
-- These checks use Row-Level Security (RLS) and Remote Procedure Calls (RPCs)
-- as the authenticated caller, not as the database owner.
\if :{?seed_legacy}
insert into atlas.navigator_ipscc_encounter_submissions(navigator_name,enrollee_id,enrollee_name,note)
values ('Shared label','unmapped','Test subject','legacy encounter');
insert into atlas.navigator_ips_self_assessments(navigator_name,week_start_iso,note) values ('Shared label',now(),'legacy self');
insert into atlas.supervisor_ips_assessments(navigator_name,supervisor_name,week_start_iso,note)
values ('Shared label','Test supervisor',now(),'legacy review');
insert into atlas.navigator_create_sessions(navigator_name,supervisor_name,supervisor_submission)
values ('Shared label','Test supervisor','legacy session');
insert into atlas.navigator_create_reflections(navigator_name,reflection_text) values ('Shared label','legacy reflection');
insert into atlas.app_config_documents(surface,config_key,version,payload) values
('singlepane','navigator_program_state','runtime-v1','{"ipsccEncounterSubmissions":[{"note":"legacy snapshot"}],"intervalAssessmentRules":[]}'),
('singlepane','unrelated','runtime-v1','{"visible":true}');
\else
create function pg_temp.k(n int) returns uuid language sql immutable as $$
  select ('76543210-0000-4000-8000-' || lpad(n::text,12,'0'))::uuid
$$;
create function pg_temp.ok(pass boolean, label text) returns void language plpgsql as $$
begin
  if pass is distinct from true then raise exception 'FAILED: %',label; end if;
  raise notice 'PASS: %',label;
end $$;
create function pg_temp.deny(command text) returns void language plpgsql as $$
begin
  execute command;
  raise exception 'Expected insufficient privilege';
exception when insufficient_privilege then return;
end $$;
create function pg_temp.login(n int) returns void language sql as $$
  select set_config('request.jwt.claims',jsonb_build_object('sub',pg_temp.k(n+100),
    'email','synthetic-'||n||'@example.invalid','app_metadata','{}'::jsonb)::text,false)::text is not null
$$;
create function pg_temp.submit(n int, subject int, enrollment int default null) returns uuid language sql as $$
  select atlas.fn_submit_navigator_encounter(pg_temp.k(n), pg_temp.k(subject), pg_temp.k(enrollment),
    '[4,3,2,1,5,4,3,2,1,5]', 'ips-competency-scale-v1', 'synthetic navigator note')
$$;

insert into atlas.people(id,external_ref,email,display_name) select pg_temp.k(n),pg_temp.k(100+n)::text,
  'synthetic-'||n||'@example.invalid',case when n in (1,2) then 'Shared label' else 'Synthetic '||n end
from generate_series(1,12) n;
insert into atlas.people_role_assignments(person_id,role_id)
select pg_temp.k(n),r.id from (values (1,'t3a'),(2,'t3a'),(3,'t4'),(4,'t4'),(5,'t2b'),(6,'t2b'),
  (7,'partner'),(8,'enrollee'),(9,'t4plus'),(10,'t2'),(11,'t4')) a(n,key)
join atlas.roles r on r.role_key=a.key;
insert into atlas.enrollees(id,person_id) values (pg_temp.k(31),pg_temp.k(8)),(pg_temp.k(32),pg_temp.k(12));
insert into atlas.enrollments(id,enrollee_id,start_date) values
  (pg_temp.k(41),pg_temp.k(31),current_date),(pg_temp.k(42),pg_temp.k(32),current_date);
insert into atlas.navigator_assignments(id,enrollment_id,navigator_person_id) values
  (pg_temp.k(51),pg_temp.k(41),pg_temp.k(1)),(pg_temp.k(52),pg_temp.k(42),pg_temp.k(2));
insert into atlas.supervisor_navigator_assignments(supervisor_person_id,navigator_person_id) values
  (pg_temp.k(3),pg_temp.k(1)),(pg_temp.k(3),pg_temp.k(2)),(pg_temp.k(3),pg_temp.k(10)),(pg_temp.k(4),pg_temp.k(2));
insert into atlas.sponsorships(sponsor_person_id,sponsored_person_id,status) values
  (pg_temp.k(5),pg_temp.k(10),'active'),(pg_temp.k(5),pg_temp.k(2),'ended'),(pg_temp.k(6),pg_temp.k(1),'active');

set role anon;
select pg_temp.deny('select * from atlas.fn_my_navigator_encounters()');
select pg_temp.deny('select * from atlas.fn_my_sponsee_form_activity(array[pg_temp.k(10)])');
select pg_temp.deny('select * from atlas.navigator_create_sessions');
\echo PASS anonymous access denied

reset role; set role authenticated;
select pg_temp.login(1);
select pg_temp.ok(not exists(select from atlas.navigator_ips_self_assessments),'name-only self records hidden');
select pg_temp.ok((select count(*)=1 from atlas.app_config_documents),'only unrelated config is readable');
select pg_temp.deny($c$insert into atlas.app_config_documents(surface,config_key,version) values ('singlepane','navigator_program_state','other')$c$);
select pg_temp.deny('select item_scores from atlas.navigator_ipscc_encounter_submissions');
select pg_temp.deny('delete from atlas.navigator_ipscc_encounter_submissions');
select pg_temp.deny('select pg_temp.submit(201,32,42)');
select pg_temp.deny('select pg_temp.submit(201,32,41)');
select pg_temp.deny('select pg_temp.submit(201,31,42)');
select pg_temp.ok((select count(*)=9 from (select pg_temp.submit(n,31) from generate_series(201,209) n) submitted),'nine assigned encounter writes');
select pg_temp.ok((select count(*)=9 and bool_and(item_scores='[]' and instrument_item_means is null
  and note='synthetic navigator note' and navigator_person_id=pg_temp.k(1)) from atlas.fn_my_navigator_encounters()),'nine receipts, no individual or aggregate scores');
select pg_temp.submit(210,31,41);
select pg_temp.submit(210,31,41);
select pg_temp.ok((select count(*)=10 and bool_and(item_scores='[]' and instrument_item_means->>0='4.000')
  from atlas.fn_my_navigator_encounters()),'ten scoped receipts unlock only item means; retry is idempotent');
insert into atlas.navigator_ips_self_assessments(id,navigator_name,week_start_iso,note)
values (pg_temp.k(61),'Not the identity',now(),'self one');
select pg_temp.ok((select count(*)=1 and bool_and(navigator_name='Shared label') from atlas.navigator_ips_self_assessments),'canonical self identity');
select pg_temp.deny($c$insert into atlas.navigator_ips_self_assessments(navigator_person_id,week_start_iso) values(pg_temp.k(2),now())$c$);
select pg_temp.deny($c$update atlas.navigator_ips_self_assessments set navigator_person_id=pg_temp.k(2) where id=pg_temp.k(61)$c$);
insert into atlas.navigator_personal_program_state(self_assessments) values ('[{"note":"private one"}]');
insert into atlas.navigator_create_sessions(id,navigator_person_id,supervisor_person_id,status)
values(pg_temp.k(71),pg_temp.k(1),pg_temp.k(3),'open');
update atlas.navigator_create_sessions set supervisee_submission='nav one',peer_specialist_signature='signed' where id=pg_temp.k(71);
select pg_temp.deny($c$update atlas.navigator_create_sessions set supervisor_submission='wrong side' where id=pg_temp.k(71)$c$);
select pg_temp.deny($c$update atlas.navigator_create_sessions set status='closed' where id=pg_temp.k(71)$c$);
select pg_temp.deny($c$insert into atlas.supervisor_ips_assessments(navigator_person_id,supervisor_person_id,week_start_iso)
  values(pg_temp.k(1),pg_temp.k(3),now())$c$);
select pg_temp.deny($c$insert into atlas.navigator_create_sessions(navigator_person_id,supervisor_person_id,status) values(pg_temp.k(1),pg_temp.k(4),'open')$c$);
insert into atlas.navigator_create_reflections(navigator_person_id,supervisor_person_id,reflection_text,source_session_ids,source_latest_session_id)
values (pg_temp.k(1),pg_temp.k(3),'reflection one',jsonb_build_array(pg_temp.k(71)),pg_temp.k(71)::text);
\echo PASS assigned navigator writes, assignment consistency, feedback floor, private self and participant write rules

select pg_temp.login(2);
select pg_temp.ok(not exists(select from atlas.fn_my_navigator_encounters()) and not exists(select from atlas.navigator_ips_self_assessments)
  and not exists(select from atlas.navigator_create_sessions) and not exists(select from atlas.navigator_create_reflections)
  and not exists(select from atlas.navigator_personal_program_state),'same-label navigator cannot read other navigator');
select pg_temp.deny($c$insert into atlas.navigator_ips_self_assessments(id,week_start_iso,note) values(pg_temp.k(61),now(),'collision')
  on conflict(id) do update set note=excluded.note$c$);
select pg_temp.submit(220,32,42);
insert into atlas.navigator_create_sessions(id,navigator_person_id,supervisor_person_id,status) values
  (pg_temp.k(72),pg_temp.k(2),pg_temp.k(3),'open'),(pg_temp.k(73),pg_temp.k(2),pg_temp.k(4),'open');
insert into atlas.navigator_ips_self_assessments(id,week_start_iso,note) values(pg_temp.k(62),now(),'self two');
select pg_temp.deny($c$insert into atlas.navigator_create_reflections(navigator_person_id,supervisor_person_id,source_session_ids,source_latest_session_id)
values(pg_temp.k(2),pg_temp.k(3),jsonb_build_array(pg_temp.k(73)),pg_temp.k(73)::text)$c$);
select pg_temp.ok((select count(*)=1 and bool_and(instrument_item_means is null) from atlas.fn_my_navigator_encounters()),'same label does not share aggregate floor');
\echo PASS identical display names and distinct supervision pairs stay separate

select pg_temp.login(3);
select pg_temp.ok((select count(*)=2 from atlas.navigator_create_sessions) and
  (select count(*)=1 from atlas.navigator_create_reflections) and not exists(select from atlas.navigator_ips_self_assessments)
  and not exists(select from atlas.fn_my_navigator_encounters()),'supervisor reads paired supervision only');
insert into atlas.supervisor_ips_assessments(id,navigator_person_id,week_start_iso,note)
values(pg_temp.k(81),pg_temp.k(1),now(),'supervision one');
select pg_temp.deny($c$update atlas.supervisor_ips_assessments set navigator_person_id=pg_temp.k(2) where id=pg_temp.k(81)$c$);
select pg_temp.deny($c$update atlas.navigator_create_sessions set navigator_person_id=pg_temp.k(2) where id=pg_temp.k(71)$c$);
select pg_temp.deny($c$update atlas.navigator_create_sessions set supervisee_submission='wrong side' where id=pg_temp.k(71)$c$);
update atlas.navigator_create_sessions set supervisor_submission='sup one',status='closed' where id=pg_temp.k(71);
select pg_temp.ok((select status='closed' and closed_at is not null and closed_by_name='Synthetic 3'
  from atlas.navigator_create_sessions where id=pg_temp.k(71)), 'supervisor closes and stamps the session');
select pg_temp.deny($c$update atlas.navigator_create_sessions set status='open' where id=pg_temp.k(71)$c$);
insert into atlas.navigator_create_reflections(navigator_person_id,supervisor_person_id,reflection_text,source_session_ids,source_latest_session_id,supervisor_overridden_at)
values (pg_temp.k(1),pg_temp.k(3),'override one',jsonb_build_array(pg_temp.k(71)),pg_temp.k(71)::text,now())
on conflict(navigator_person_id,supervisor_person_id) do update set reflection_text=excluded.reflection_text, supervisor_overridden_at=excluded.supervisor_overridden_at;
insert into atlas.navigator_create_sessions(id,navigator_person_id,supervisor_person_id,status) values (pg_temp.k(74),pg_temp.k(10),pg_temp.k(3),'open');
update atlas.navigator_create_sessions set status='closed',supervisor_submission='not for sponsor' where id=pg_temp.k(74);
select pg_temp.login(4);
select pg_temp.ok((select count(*)=1 from atlas.navigator_create_sessions) and not exists(select from atlas.supervisor_ips_assessments)
  and not exists(select from atlas.navigator_create_reflections),'another supervisor reads only their own pairs');
select pg_temp.login(1);
select pg_temp.ok((select note='supervision one' from atlas.supervisor_ips_assessments),'navigator receives own supervision');
with changed as (update atlas.supervisor_ips_assessments set note='not author' returning id) select pg_temp.ok(not exists(select from changed),'navigator cannot edit supervisor assessment');
\echo PASS supervisor submission, closed history, scoped narrative and nontransferable records

select pg_temp.login(10);
insert into atlas.navigator_ips_self_assessments(week_start_iso,note) values(now(),'not for sponsor');
select pg_temp.login(5);
select pg_temp.ok((select count(*)=1 and bool_and(person_id=pg_temp.k(10) and latest_self_at is not null and latest_closed_session_at is not null)
  from atlas.fn_my_sponsee_form_activity(array[pg_temp.k(1), pg_temp.k(2), pg_temp.k(10)])),'only active sponsor sees completion timestamps');
select pg_temp.ok(not exists(select from atlas.navigator_create_sessions) and not exists(select from atlas.navigator_ips_self_assessments)
  and not exists(select from atlas.navigator_create_reflections), 'sponsor cannot read forms');
select pg_temp.ok(not exists(select from atlas.fn_my_sponsee_form_activity(array[pg_temp.k(2)])), 'ended sponsorship is invisible');
select pg_temp.login(7);
select pg_temp.ok(not exists(select from atlas.fn_my_navigator_record_edges()) and not exists(select from atlas.fn_my_navigator_encounters())
  and not exists(select from atlas.fn_my_sponsee_form_activity(array[pg_temp.k(10)])), 'partner sees no navigator or sponsor data');
select pg_temp.deny('select pg_temp.submit(230,31,41)');
select pg_temp.login(8);
select pg_temp.ok(not exists(select from atlas.fn_my_navigator_encounters()) and not exists(select from atlas.supervisor_ips_assessments),'enrollee sees no free text');
select pg_temp.login(9);
select pg_temp.ok((select count(*)=11 and bool_and(jsonb_array_length(item_scores)=10) from atlas.fn_my_navigator_encounters()),'bound raw responses available in admin ledger');
select pg_temp.ok(not exists(select from atlas.navigator_ips_self_assessments) and not exists(select from atlas.navigator_create_reflections)
  and not exists(select from atlas.app_config_documents where config_key='navigator_program_state'),'admin ledger does not unlock unowned notes or private reflections');
\echo PASS limited sponsor metadata, ended and unrelated roles, separate administrative ledger

reset role;
update atlas.navigator_assignments set ends_on=current_date where id=pg_temp.k(51);
update atlas.supervisor_navigator_assignments set ends_on=current_date where navigator_person_id=pg_temp.k(1);
update atlas.sponsorships set status='ended' where sponsor_person_id=pg_temp.k(5);
insert into atlas.user_permission_exceptions(person_id,permission_id,effect)
  select pg_temp.k(2),p.id,'deny' from atlas.permissions p where p.permission_key='enrollee_profile.write';
set role authenticated;
select pg_temp.login(1);
select pg_temp.deny('select pg_temp.submit(231,31,41)');
select pg_temp.ok(not exists(select from atlas.fn_my_navigator_encounters()) and not exists(select from atlas.navigator_create_sessions),'ended assignments revoke reads');
select pg_temp.login(2);
select pg_temp.deny('select pg_temp.submit(232,32,42)');
select pg_temp.ok(not exists(select from atlas.fn_my_navigator_encounters()),'explicit permission denial revokes reads');
select pg_temp.login(5);
select pg_temp.ok(not exists(select from atlas.fn_my_sponsee_form_activity(array[pg_temp.k(10)])), 'ending sponsorship revokes activity');
select set_config('request.jwt.claims', jsonb_build_object('sub',pg_temp.k(999),'email','synthetic-2@example.invalid',
  'app_metadata',jsonb_build_object('atlas_role','administrator'))::text,false);
select pg_temp.ok(not exists(select from atlas.fn_my_navigator_encounters()) and not exists(select from atlas.navigator_ips_self_assessments),
  'unbound account cannot inherit a person record from a matching email');
reset role;
select pg_temp.ok(exists(select from atlas.navigator_ips_self_assessments where note='legacy self' and navigator_person_id is null)
  and exists(select from atlas.navigator_create_reflections where reflection_text='legacy reflection' and supervisor_person_id is null)
  and exists(select from atlas.app_config_documents where payload#>>'{ipsccEncounterSubmissions,0,note}'='legacy snapshot'),
  'unowned legacy history retained for controlled reconciliation');
\echo PASS revocation, unbound identity and retained legacy data
\endif

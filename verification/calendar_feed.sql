-- Run in a migrated local test database as its owner. All fixture writes roll back.
\set ON_ERROR_STOP on
begin;
create function pg_temp.check_feed(ok boolean, expected text) returns void language plpgsql as $$
begin
  if ok is distinct from true then raise exception 'Calendar check failed: %', expected; end if;
end $$;

insert into auth.users(id, email, raw_app_meta_data) values
 ('ca1e0000-0000-4000-8000-000000000001', 'one@calendar.invalid', '{}'),
 ('ca1e0000-0000-4000-8000-000000000002', 'two@calendar.invalid', '{}');
insert into atlas.user_permission_exceptions(person_id, permission_id, effect)
select u.id,p.id,'allow' from auth.users u cross join atlas.permissions p
where u.email in ('one@calendar.invalid','two@calendar.invalid')
  and p.permission_key in ('respite_shifts.take','warmline_agent.access');

insert into atlas.shift_slots(id, kind, label, note, starts_at, ends_at, status, assignee_person_id) values
 ('ca1e0000-0000-4000-8000-000000000010','respite','Sensitive label','Private note','2034-01-03T08:00Z','2034-01-03T12:00Z','covered','ca1e0000-0000-4000-8000-000000000001'),
 ('ca1e0000-0000-4000-8000-000000000011','warmline','Sensitive label',null,'2034-06-03T08:00Z','2034-06-03T12:00Z','covered','ca1e0000-0000-4000-8000-000000000001'),
 ('ca1e0000-0000-4000-8000-000000000012','respite','Not assigned',null,'2034-06-05T08:00Z','2034-06-05T12:00Z','open',null),
 ('ca1e0000-0000-4000-8000-000000000013','respite','Other person',null,'2034-06-04T08:00Z','2034-06-04T12:00Z','covered','ca1e0000-0000-4000-8000-000000000002');
update atlas.shift_slots set status='offered', offered_by_person_id=assignee_person_id
  where id='ca1e0000-0000-4000-8000-000000000011';
insert into atlas.calendar_week_drafts(owner_id,week_of,zone,range_start,range_end,baseline,edits)
values ('ca1e0000-0000-4000-8000-000000000002',date '2034-01-01','UTC','2034-01-01T00:00Z','2034-01-08T00:00Z',
  '{}'::jsonb, '{"ca1e0000-0000-4000-8000-000000000010":{"kind":"warmline","starts_at":"2034-01-03T19:00Z"}}'::jsonb);

select pg_temp.check_feed(not has_table_privilege('authenticated','atlas.personal_calendar_links','select')
  and not has_function_privilege('authenticated','atlas.fn_read_calendar_feed(text)','execute')
  and not has_function_privilege('authenticated','atlas.fn_person_for_identity(uuid,text)','execute')
  and not has_function_privilege('authenticated','atlas.fn_is_system_admin(uuid,text)','execute')
  and not has_function_privilege('anon','atlas.fn_my_calendar_snapshot()','execute')
  and not has_function_privilege('authenticated','atlas.fn_calendar_scope(uuid)','execute'), 'private grants');
set local role authenticated;
set local request.jwt.claims = '{"sub":"ca1e0000-0000-4000-8000-000000000001","role":"authenticated"}';
select pg_temp.check_feed(jsonb_array_length(atlas.fn_my_calendar_snapshot()) = 2,
  'snapshot spans January and June, including offered but not open or another person');
select pg_temp.check_feed(atlas.fn_my_calendar_snapshot()#>>'{0,kind}'='respite',
  'an unpublished edit does not change the snapshot');
select pg_temp.check_feed(atlas.fn_my_calendar_link() is null, 'snapshot does not create a subscription');
select set_config('calendar_test.first_link', atlas.fn_set_my_calendar_link(repeat('1',64),null)::text, true);
select pg_temp.check_feed(atlas.fn_my_calendar_link()::text = current_setting('calendar_test.first_link'), 'active generation');
set local request.jwt.claims = '{"sub":"ca1e0000-0000-4000-8000-000000000002","role":"authenticated"}';
select pg_temp.check_feed(atlas.fn_my_calendar_link() is null, 'other account has no link');
select atlas.fn_set_my_calendar_link(repeat('2',64),null);
set local role service_role;
select pg_temp.check_feed(jsonb_array_length(atlas.fn_read_calendar_feed(repeat('1',64))) = 2
  and jsonb_array_length(atlas.fn_read_calendar_feed(repeat('2',64))) = 1, 'reader follows digest owner, not request claims');
select pg_temp.check_feed(current_setting('request.jwt.claims')::jsonb->>'sub'='ca1e0000-0000-4000-8000-000000000002',
  'reader leaves outer claims unchanged');
select pg_temp.check_feed((select array_agg(k order by k) from jsonb_object_keys(atlas.fn_read_calendar_feed(repeat('1',64))->0) k)
  = array['ends_at','id','kind','revised_at','sequence','starts_at'], 'exact event fields');
select pg_temp.check_feed(atlas.fn_read_calendar_feed(repeat('1',64))#>>'{1,sequence}'='0','offering leaves event unchanged');

reset role;
update atlas.shift_slots set ends_at=ends_at + interval '30 minutes' where id='ca1e0000-0000-4000-8000-000000000010';
update atlas.shift_slots set note='New private note' where id='ca1e0000-0000-4000-8000-000000000010';
select pg_temp.check_feed(atlas.fn_read_calendar_feed(repeat('1',64))#>>'{0,sequence}'='1'
  and atlas.fn_read_calendar_feed(repeat('1',64))#>>'{0,id}'='ca1e0000-0000-4000-8000-000000000010',
  'time change increments same event, private text does not');
update atlas.shift_slots set status='covered', assignee_person_id='ca1e0000-0000-4000-8000-000000000002',
  offered_by_person_id=null where id='ca1e0000-0000-4000-8000-000000000011';
select pg_temp.check_feed(jsonb_array_length(atlas.fn_read_calendar_feed(repeat('1',64)))=1
  and jsonb_array_length(atlas.fn_read_calendar_feed(repeat('2',64)))=2,'transfer changes both feeds');
update atlas.user_permission_exceptions set effect='deny' where person_id='ca1e0000-0000-4000-8000-000000000002'
  and permission_id=(select id from atlas.permissions where permission_key='warmline_agent.access');
select pg_temp.check_feed(jsonb_array_length(atlas.fn_read_calendar_feed(repeat('2',64)))=1
  and atlas.fn_read_calendar_feed(repeat('2',64))#>>'{0,kind}'='respite','per-kind loss removes only that kind');
update atlas.user_permission_exceptions set effect='allow' where person_id='ca1e0000-0000-4000-8000-000000000002';
update atlas.shift_slots set cancelled_at=now() where id='ca1e0000-0000-4000-8000-000000000010';
update atlas.shift_slots set completed_at=now() where id='ca1e0000-0000-4000-8000-000000000013';
select pg_temp.check_feed(atlas.fn_read_calendar_feed(repeat('1',64))='[]'::jsonb
  and jsonb_array_length(atlas.fn_read_calendar_feed(repeat('2',64)))=1,'cancellation and completion remove held events');

update auth.users set banned_until=now()+ interval '1 day' where email='two@calendar.invalid';
select pg_temp.check_feed(atlas.fn_read_calendar_feed(repeat('2',64)) is null,'disabled account cannot fetch');
update atlas.user_permission_exceptions set effect='deny' where person_id='ca1e0000-0000-4000-8000-000000000001';
select pg_temp.check_feed(atlas.fn_read_calendar_feed(repeat('1',64)) is null,'permission loss prevents fetching');
set local request.jwt.claims = '{"sub":"ca1e0000-0000-4000-8000-000000000002","app_metadata":{"atlas_role":"t4plus"}}';
select pg_temp.check_feed(atlas.fn_read_calendar_feed(repeat('1',64)) is null,
  'a privileged outer request cannot confer access on a different link owner');
update auth.users set raw_app_meta_data='{"atlas_role":"administrator"}' where email='one@calendar.invalid';
select pg_temp.check_feed(atlas.fn_read_calendar_feed(repeat('1',64))='[]'::jsonb,'current coordinator claim uses canonical permissions');
update atlas.people set status='inactive' where id='ca1e0000-0000-4000-8000-000000000001';
select pg_temp.check_feed(atlas.fn_read_calendar_feed(repeat('1',64)) is null,'inactive person cannot fetch even with a coordinator claim');
update atlas.people set status='active' where id='ca1e0000-0000-4000-8000-000000000001';
update auth.users set raw_app_meta_data='{}' where email='one@calendar.invalid';
update atlas.user_permission_exceptions set effect='allow' where person_id='ca1e0000-0000-4000-8000-000000000001';
set local role authenticated;
set local request.jwt.claims = '{"sub":"ca1e0000-0000-4000-8000-000000000001","role":"authenticated"}';
select set_config('calendar_test.next_link',atlas.fn_set_my_calendar_link(repeat('3',64),atlas.fn_my_calendar_link())::text,true);
do $$ begin
  begin
    perform atlas.fn_revoke_my_calendar_link(current_setting('calendar_test.first_link')::uuid);
    raise exception 'Stale revocation succeeded';
  exception when serialization_failure then null;
  end;
end $$;
set local role service_role;
select pg_temp.check_feed(atlas.fn_read_calendar_feed(repeat('1',64)) is null
  and atlas.fn_read_calendar_feed(repeat('3',64))='[]'::jsonb,'replacement invalidates precisely the old address');
set local role authenticated;
select atlas.fn_revoke_my_calendar_link(current_setting('calendar_test.next_link')::uuid);
select pg_temp.check_feed(atlas.fn_my_calendar_link() is null,'revocation clears status');
set local role service_role;
select pg_temp.check_feed(atlas.fn_read_calendar_feed(repeat('3',64)) is null,'revoked link cannot fetch');
rollback;

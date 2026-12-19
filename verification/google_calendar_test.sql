-- Synthetic accounts and the sample subscription are rolled back with the transaction.
\set ON_ERROR_STOP on
begin;
set local timezone = 'Asia/Kathmandu';
create function pg_temp.check_test(ok boolean, expectation text) returns void language plpgsql as $$
begin
  if ok is distinct from true then raise exception 'Calendar test failed: %', expectation; end if;
end $$;
create function pg_temp.expect_stale(action text, generation uuid, revision integer) returns void language plpgsql as $$
begin
  perform atlas.fn_admin_google_calendar_test(action, generation, revision);
  raise exception 'Stale % accepted', action;
exception when serialization_failure then null;
end $$;

select pg_temp.check_test(not has_table_privilege(r, 'atlas.google_calendar_test', 'select, insert, update, delete, truncate')
  and has_function_privilege(r, 'atlas.fn_admin_google_calendar_test(text,uuid,integer)', 'execute') = (r = 'authenticated')
  and has_function_privilege(r, 'atlas.fn_read_google_calendar_test(uuid)', 'execute') = (r = 'service_role'),
  'only gated administration or service reads are granted to ' || r)
from unnest(array['anon', 'authenticated', 'service_role']) r;

set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","app_metadata":{"atlas_role":"supervisor"}}';
do $$ declare action text; begin
  foreach action in array array['status','enable','revise','confirm','disable'] loop
    begin
      perform atlas.fn_admin_google_calendar_test(action);
      raise exception 'Non-administrator could call %', action;
    exception when insufficient_privilege then null;
    end;
  end loop;
end $$;

reset role;
insert into auth.users(id, email, raw_app_meta_data) values
  ('ca1e0000-0000-4000-8000-000000000101','fixture@calendar.invalid','{"atlas_role":"t4plus"}');
insert into atlas.shift_slots(id, kind, label, starts_at, ends_at, status, assignee_person_id) values
  ('ca1e0000-0000-4000-8000-000000000102','respite','Personal fixture label','2034-01-03T08:00Z','2034-01-03T12:00Z',
   'covered','ca1e0000-0000-4000-8000-000000000101');
set local role authenticated;
set local request.jwt.claims = '{"sub":"ca1e0000-0000-4000-8000-000000000101","role":"authenticated","app_metadata":{"atlas_role":"t4plus"}}';
select atlas.fn_set_my_calendar_link(repeat('5',64),null);
select set_config('sample_test.personal', atlas.fn_my_calendar_snapshot()::text, true);
select pg_temp.check_test(jsonb_array_length(current_setting('sample_test.personal')::jsonb) = 1, 'personal feed has a shift');
select set_config('sample_test.off', atlas.fn_admin_google_calendar_test('status')::text, true);
select pg_temp.check_test(current_setting('sample_test.off')::jsonb =
  '{"enabled":false,"generation":null,"revision":0,"starts_at":null,"ends_at":null,"confirmed_revision":null}', 'default off contract');
select pg_temp.expect_stale('revise', null, 0), pg_temp.expect_stale('confirm', null, 0);
select set_config('sample_test.on', atlas.fn_admin_google_calendar_test('enable')::text, true);
select (current_setting('sample_test.on')::jsonb->>'generation') as first_gen \gset
select pg_temp.check_test(j = atlas.fn_admin_google_calendar_test('status')
  and (select array_agg(k order by k) from jsonb_object_keys(j) k) =
    array['confirmed_revision','enabled','ends_at','generation','revision','starts_at']
  and j @> '{"enabled":true,"revision":1,"confirmed_revision":null}'
  and (j->>'ends_at')::timestamptz - (j->>'starts_at')::timestamptz = interval '1 hour', 'enabled contract')
from (select current_setting('sample_test.on')::jsonb j) state;
select pg_temp.expect_stale('enable', null, null), pg_temp.expect_stale('revise', null, 1),
  pg_temp.expect_stale('revise', :'first_gen', null), pg_temp.expect_stale('disable', :'first_gen', 0);

set local role service_role;
select set_config('sample_test.first_read', atlas.fn_read_google_calendar_test(:'first_gen')::text, true);
select pg_temp.check_test((select array_agg(k order by k) from jsonb_object_keys(e) k) =
    array['ends_at','id','revised_at','sequence','starts_at']
  and e->>'id' not in (:'first_gen','ca1e0000-0000-4000-8000-000000000102')
  and (e->>'starts_at')::timestamptz = date_trunc('hour', (e->>'revised_at')::timestamptz, 'UTC') + interval '1 hour'
  and e->>'sequence' = '1', 'bounded synthetic event at the next Coordinated Universal Time (UTC) hour')
from (select current_setting('sample_test.first_read')::jsonb e) event;
select pg_temp.check_test(atlas.fn_read_google_calendar_test(null) is null
  and atlas.fn_read_google_calendar_test(gen_random_uuid()) is null, 'no event for unknown generations');

set local role authenticated;
select pg_temp.check_test(atlas.fn_admin_google_calendar_test('status') = current_setting('sample_test.on')::jsonb,
  'reading does not record an observation');
select pg_temp.check_test(atlas.fn_admin_google_calendar_test('confirm', :'first_gen', 1)->>'confirmed_revision' = '1',
  'administrator confirms the observed revision');
select pg_temp.check_test(atlas.fn_admin_google_calendar_test('confirm', :'first_gen', 1)->>'confirmed_revision' = '1',
  'confirm retry is idempotent');
select set_config('sample_test.revised', atlas.fn_admin_google_calendar_test('revise', :'first_gen', 1)::text, true);
select pg_temp.check_test(r @> '{"enabled":true,"revision":2,"confirmed_revision":null}' and r->'generation' = o->'generation'
  and (r->>'starts_at')::timestamptz - (o->>'starts_at')::timestamptz = interval '1 hour'
  and (r->>'ends_at')::timestamptz - (o->>'ends_at')::timestamptz = interval '1 hour', 'revise moves only one hour')
from (select current_setting('sample_test.revised')::jsonb r, current_setting('sample_test.on')::jsonb o) state;
select pg_temp.expect_stale('revise', :'first_gen', 1), pg_temp.expect_stale('confirm', :'first_gen', 1),
  pg_temp.expect_stale('disable', :'first_gen', 1);
set local role service_role;
select pg_temp.check_test(e->'id' = original->'id' and e->>'sequence' = '2'
  and e->'starts_at' = state->'starts_at' and e->'ends_at' = state->'ends_at', 'published edit keeps its event identifier')
from (select atlas.fn_read_google_calendar_test(:'first_gen') e, current_setting('sample_test.first_read')::jsonb original,
  current_setting('sample_test.revised')::jsonb state) event;
select pg_temp.check_test(atlas.fn_read_calendar_feed(repeat('5',64)) = current_setting('sample_test.personal')::jsonb,
  'the personal feed contains the same shift while the test changes');

set local role authenticated;
select pg_temp.check_test(atlas.fn_admin_google_calendar_test('disable', :'first_gen', 2) =
  (current_setting('sample_test.off')::jsonb || '{"revision":1}'::jsonb), 'disable clears the sample and advances the off revision');
select pg_temp.expect_stale('disable', :'first_gen', 2);
select pg_temp.expect_stale('enable', null, 0), pg_temp.expect_stale('enable', null, null);
set local role service_role;
select pg_temp.check_test(atlas.fn_read_google_calendar_test(:'first_gen') is null, 'disabled address is invalid');
set local role authenticated;
select atlas.fn_admin_google_calendar_test('enable', null, 1)->>'generation' as next_gen \gset
select pg_temp.check_test(:'next_gen'::uuid <> :'first_gen'::uuid, 're-enable rotates generation');
select pg_temp.expect_stale('disable', :'first_gen', 1), pg_temp.expect_stale('confirm', :'first_gen', 1),
  pg_temp.expect_stale('revise', :'first_gen', 1);
set local role service_role;
select pg_temp.check_test(atlas.fn_read_google_calendar_test(:'first_gen') is null and e->>'sequence' = '1'
  and e->'id' <> current_setting('sample_test.first_read')::jsonb->'id', 'new activation has a different event')
from (select atlas.fn_read_google_calendar_test(:'next_gen') e) event;
select pg_temp.check_test(atlas.fn_read_calendar_feed(repeat('5',64)) = current_setting('sample_test.personal')::jsonb,
  'toggling the test never replaces or revokes the personal address');
rollback;

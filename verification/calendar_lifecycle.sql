-- Run as the owner of a disposable migrated local Atlas database with psql.
\set ON_ERROR_STOP on
begin;
set local timezone = 'UTC';
create function pg_temp.expect(ok boolean, scenario text) returns void language plpgsql as $$
begin
  if ok is distinct from true then raise exception 'Calendar lifecycle: %', scenario; end if;
end $$;
create function pg_temp.sign_in(account uuid) returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object('sub',account,'role','authenticated')::text, true);
$$;
create function pg_temp.shift_fields(holder uuid, lo timestamptz, hi timestamptz) returns jsonb language sql as $$
  select jsonb_build_object('kind','respite','label','Fixture roster label','starts_at',lo,'ends_at',hi,'assignee_person_id',holder);
$$;

-- The installed catalogs distinguish the read-only roster projection from the private backing tables.
select pg_temp.expect((select relkind='v' and 'security_invoker=true'=any(reloptions)
    from pg_class where oid='atlas.respite_shifts'::regclass)
  and (select bool_and(relrowsecurity and not has_table_privilege('authenticated',oid,'SELECT,INSERT,UPDATE,DELETE'))
    from pg_class where oid in ('atlas.calendar_week_drafts'::regclass,'atlas.calendar_availability_sets'::regclass,
      'atlas.calendar_availability_blocks'::regclass,'atlas.personal_calendar_links'::regclass))
  and has_function_privilege('service_role','atlas.fn_read_calendar_feed(text)','execute')
  and not has_function_privilege('authenticated','atlas.fn_read_calendar_feed(text)','execute')
  and not has_function_privilege('anon','atlas.fn_read_calendar_feed(text)','execute'), 'installed roster and feed grants');

do $$
declare
  scheduler uuid := gen_random_uuid(); a uuid := gen_random_uuid(); b uuid := gen_random_uuid();
  first_slot uuid := gen_random_uuid(); second_slot uuid := gen_random_uuid();
  a_digest text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  b_digest text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  a_link uuid; b_link uuid; a_private uuid; draft uuid;
  wk date := date_trunc('week', current_date)::date + 27;
  mon date := wk + 1;
  lo timestamptz := mon + time '10:00'; hi timestamptz := mon + time '12:00';
  board jsonb; first_event jsonb; second_event jsonb; b_feed jsonb;
begin
  insert into auth.users(id,email,raw_app_meta_data)
    select p, p::text || '@calendar.invalid', '{}' from unnest(array[scheduler,a,b]) p;
  insert into atlas.user_permission_exceptions(person_id,permission_id,effect)
    select person, k.id, 'allow' from unnest(array[scheduler,a,b]) person cross join atlas.permissions k
    where k.permission_key = 'respite_shifts.take' or (person=scheduler and k.permission_key='supervision.give');
  perform pg_temp.expect((select count(*)=3 from atlas.people where id in (scheduler,a,b) and person_type='staff' and status='active'),
    'identity bridge provisioned the three local accounts');

  set local role authenticated;
  perform pg_temp.sign_in(a);
  a_link := atlas.fn_set_my_calendar_link(a_digest,null);
  a_private := atlas.fn_calendar_save_availability(null,'Private A','UTC',true,mon,
    jsonb_build_array(jsonb_build_object('local_date',mon-7,'start_minute',600,'end_minute',720,'all_day',false)));
  perform pg_temp.sign_in(b);
  b_link := atlas.fn_set_my_calendar_link(b_digest,null);
  perform atlas.fn_calendar_save_availability(null,'Private B','UTC',false,null,
    jsonb_build_array(jsonb_build_object('local_date',mon,'start_minute',450,'end_minute',540,'all_day',false)));
  perform pg_temp.expect(not exists(select from atlas.fn_calendar_my_availability() where id=a_private)
    and not exists(select from atlas.fn_calendar_busy(wk,wk+7) where person_id=a),'peers cannot read each other’s availability');

  perform pg_temp.sign_in(scheduler);
  board := atlas.fn_calendar_week_open(wk,'UTC');
  draft := (board->>'id')::uuid;
  perform pg_temp.expect((board->'busy') @> jsonb_build_array(jsonb_build_object('person_id',a,'starts_at',lo,'ends_at',hi))
    and (board->'busy') @> jsonb_build_array(jsonb_build_object('person_id',b,'starts_at',(mon + time '07:30')::timestamptz,
      'ends_at',(mon + time '09:00')::timestamptz))
    and position('Private A' in board::text)=0 and position('Private B' in board::text)=0,
    'scheduler sees both busy windows but neither private label');
  board := atlas.fn_calendar_week_edit(draft,0,'save',first_slot,pg_temp.shift_fields(a,lo,hi));
  perform pg_temp.expect(exists(select from jsonb_array_elements(board->'rows') r where r->>'id'=first_slot::text
    and r->'conflicts'='["Unavailable"]'::jsonb),'saved private draft flags the recurring conflict');
  begin
    perform atlas.fn_calendar_week_publish(draft,1);
    raise exception 'Conflicting draft published';
  exception when check_violation then null; end;
  reset role;
  perform pg_temp.expect(not exists(select from atlas.shift_slots where id=first_slot)
    and not exists(select from atlas.staff_notices where subject_id=first_slot),'rejected publish did not write coverage or notices');

  set local role authenticated;
  board := atlas.fn_calendar_week_edit(draft,1,'save',first_slot,pg_temp.shift_fields(a,hi,hi+interval '2 hours'));
  board := atlas.fn_calendar_week_edit(draft,2,'save',second_slot,pg_temp.shift_fields(b,hi+interval '2 hours',hi+interval '4 hours'));
  perform pg_temp.expect((select count(*)=2 from jsonb_array_elements(board->'rows') r where r->>'id' in
    (first_slot::text, second_slot::text) and r->'conflicts'='[]'::jsonb),'both corrected draft assignments have no conflict');
  perform pg_temp.sign_in(a);
  begin
    perform atlas.fn_calendar_week_open(wk,'UTC');
    raise exception 'Ordinary staff opened the scheduling board';
  exception when insufficient_privilege then null; end;
  board := atlas.fn_calendar_planner_load(wk,wk+7);
  perform pg_temp.expect(not exists(select from jsonb_array_elements(board->'slots') r where r->>'id' in
     (first_slot::text,second_slot::text)) and atlas.fn_my_calendar_snapshot()='[]','staff roster and snapshot omit private edits');
  set local role service_role;
  perform pg_temp.expect(atlas.fn_read_calendar_feed(a_digest)='[]' and atlas.fn_read_calendar_feed(b_digest)='[]',
    'both subscriptions are valid and empty while edits are private');

  set local role authenticated;
  perform pg_temp.sign_in(scheduler);
  perform atlas.fn_calendar_week_publish(draft,3);
  set constraints all immediate;
  perform atlas.fn_calendar_week_publish(draft,3);
  reset role;
  perform pg_temp.expect((select count(*)=2 from atlas.staff_notices where kind='shift_changed' and subject_id in (first_slot,second_slot))
    and (select count(*)=2 from atlas.respite_shifts where id in (first_slot,second_slot) and status='scheduled'),
    'publish retry left one notice and one legacy booking per assignment');
  set local role service_role;
  first_event := atlas.fn_read_calendar_feed(a_digest)->0;
  second_event := atlas.fn_read_calendar_feed(b_digest)->0;
  perform pg_temp.expect(atlas.fn_read_calendar_feed(a_digest)=jsonb_build_array(first_event)
    and atlas.fn_read_calendar_feed(b_digest)=jsonb_build_array(second_event) and first_event->>'id'=first_slot::text
    and second_event->>'id'=second_slot::text and (first_event->>'starts_at')::timestamptz=hi
    and (first_event->>'ends_at')::timestamptz=hi+interval '2 hours'
    and (select array_agg(k order by k) from jsonb_object_keys(first_event) k)
      = array['ends_at','id','kind','revised_at','sequence','starts_at'],
    'each feed returns only its own published event and no private fields');

  set local role authenticated;
  perform pg_temp.sign_in(a);
  perform pg_temp.expect(atlas.fn_my_calendar_snapshot()=jsonb_build_array(first_event),'holder snapshot matches subscription');
  perform atlas.fn_shift_offer(first_slot);
  perform pg_temp.expect(exists(select from atlas.shift_slots where id=first_slot and status='offered'
    and assignee_person_id=a and offered_by_person_id=a),'an offer retains the original holder');
  set local role service_role;
  perform pg_temp.expect(atlas.fn_read_calendar_feed(a_digest)=jsonb_build_array(first_event)
    and atlas.fn_read_calendar_feed(b_digest)=jsonb_build_array(second_event),'offer alone changes neither subscription');

  set local role authenticated;
  perform pg_temp.sign_in(b);
  perform atlas.fn_shift_take(first_slot);
  begin
    perform atlas.fn_shift_take(first_slot);
    raise exception 'Duplicate take succeeded';
  exception when insufficient_privilege then null; end;
  perform pg_temp.expect(exists(select from atlas.shift_slots where id=first_slot and assignee_person_id=b
    and status='covered' and offered_by_person_id is null),'take transfers the canonical slot');
  set local role service_role;
  b_feed := atlas.fn_read_calendar_feed(b_digest);
  perform pg_temp.expect(atlas.fn_read_calendar_feed(a_digest)='[]' and jsonb_array_length(b_feed)=2
    and b_feed->1=second_event and ((b_feed->0) - 'sequence' - 'revised_at')=(first_event - 'sequence' - 'revised_at')
    and (b_feed#>>'{0,sequence}')::int=(first_event->>'sequence')::int+1,
    'transfer removes the old event, preserves its identifier and increments its revision exactly once');
  set local role authenticated;
  perform pg_temp.expect(atlas.fn_my_calendar_snapshot()=b_feed,'new holder snapshot matches the updated subscription');
  perform atlas.fn_revoke_my_calendar_link(b_link);
  perform pg_temp.expect(atlas.fn_my_calendar_link() is null and atlas.fn_my_calendar_snapshot()=b_feed,
    'revocation disables subscriptions but not authenticated downloads');
  set local role service_role;
  perform pg_temp.expect(atlas.fn_read_calendar_feed(b_digest) is null and atlas.fn_read_calendar_feed(a_digest)='[]',
    'revocation invalidates only the transferred-to account’s link');
  set local role authenticated;
  perform pg_temp.sign_in(a);
  perform atlas.fn_revoke_my_calendar_link(a_link);
  set local role service_role;
  perform pg_temp.expect(atlas.fn_read_calendar_feed(a_digest) is null,'both test subscriptions are revoked');
end $$;

-- A private class schedule conflicts with two published shifts. One reviewed reassignment resolves both.
reset role;
do $$
declare
  admin_id uuid := gen_random_uuid(); holder uuid := gen_random_uuid(); relief uuid := gen_random_uuid();
  monday_shift uuid := gen_random_uuid(); wednesday_shift uuid := gen_random_uuid();
  wk date := date_trunc('week', current_date)::date + 34;
  mon date := wk + 1; wed date := wk + 3;
  pattern jsonb; preview jsonb; queue jsonb; d jsonb; batch jsonb; id uuid; old_feed jsonb;
begin
  insert into auth.users(id,email,raw_app_meta_data)
    select p, p::text || '@calendar.invalid', '{}' from unnest(array[admin_id,holder,relief]) p;
  insert into atlas.user_permission_exceptions(person_id,permission_id,effect)
    select p,k.id,'allow' from unnest(array[admin_id,holder,relief]) p cross join atlas.permissions k
    where k.permission_key='respite_shifts.take' or (p=admin_id and k.permission_key='supervision.give');
  set local role authenticated;
  perform pg_temp.sign_in(admin_id);
  d := atlas.fn_calendar_week_open(wk,'UTC'); id := (d->>'id')::uuid;
  d := atlas.fn_calendar_week_edit(id,(d->>'version')::int,'save',monday_shift,
    pg_temp.shift_fields(holder,mon + time '09:00', mon + time '11:00'));
  d := atlas.fn_calendar_week_edit(id,(d->>'version')::int,'save',wednesday_shift,
    pg_temp.shift_fields(holder,wed + time '10:00', wed + time '14:00'));
  perform atlas.fn_calendar_week_publish(id,(d->>'version')::int);
  set constraints all immediate;
  perform pg_temp.sign_in(holder);
  old_feed := atlas.fn_my_calendar_snapshot();
  pattern := (select jsonb_agg(jsonb_build_object('local_date',dt,'start_minute',480,'end_minute',720,'all_day',false))
              from unnest(array[mon-7,wed-7]) dt);
  preview := atlas.fn_calendar_preview_availability('UTC',true,wed+60,pattern,mon-7,wed+60);
  perform pg_temp.expect(jsonb_array_length(preview)=2 and preview @> jsonb_build_array(
    jsonb_build_object('id',monday_shift),jsonb_build_object('id',wednesday_shift)), 'preview identifies both future class conflicts');
  perform atlas.fn_calendar_save_availability(null,'Private class name','UTC',true,wed+60,pattern,mon-10);
  perform pg_temp.expect((select effective_from=mon-10 from atlas.fn_calendar_my_availability()
    where label='Private class name'), 'set start survives reopening before its first blocked weekday');
  perform pg_temp.expect(atlas.fn_my_calendar_snapshot()=old_feed,'new blocks did not edit or release published work');
  perform pg_temp.sign_in(admin_id);
  queue := atlas.fn_calendar_team_attention();
  perform pg_temp.expect(position('Private class name' in queue::text)=0 and exists(
    select from jsonb_array_elements(queue->'availability') a where a->>'personId'=holder::text
      and jsonb_array_length(a->'shifts')=2), 'attention links to both shifts, not private reasons');
  d := atlas.fn_calendar_week_open(wk,'UTC'); id := (d->>'id')::uuid;
  batch := jsonb_build_object('requestId',gen_random_uuid(),'operation','assign','slotIds',array[monday_shift,wednesday_shift],
    'assigneePersonId',relief,'dayOffset',0,'minuteOffset',0);
  preview := atlas.fn_calendar_batch(id,(d->>'version')::int,batch,false);
  perform pg_temp.expect(jsonb_array_length(preview->'rows')=2 and not exists(
    select from jsonb_array_elements(preview->'rows') r where r->>'beforePerson'<>holder::text
      or r->>'afterPerson'<>relief::text or jsonb_array_length(r->'conflicts')<>0), 'batch compares both assignments');
  d := atlas.fn_calendar_batch(id,(d->>'version')::int,batch,true);
  perform pg_temp.sign_in(holder);
  perform pg_temp.expect(atlas.fn_my_calendar_snapshot()=old_feed,'saved batch does not change the published calendar');
  perform pg_temp.sign_in(admin_id);
  perform atlas.fn_calendar_week_publish(id,(d->>'version')::int);
  perform atlas.fn_calendar_week_publish(id,(d->>'version')::int);
  queue := atlas.fn_calendar_team_attention();
  perform pg_temp.expect(not exists(select from jsonb_array_elements(queue->'availability') a
    where a->>'personId'=holder::text and a->'shifts'<>'[]'), 'resolved conflicts leave the attention queue');
  perform pg_temp.sign_in(holder);
  perform pg_temp.expect(atlas.fn_my_calendar_snapshot()='[]','old holder no longer receives the moved assignments');
  perform pg_temp.sign_in(relief);
  preview := atlas.fn_my_calendar_snapshot();
  perform pg_temp.expect(jsonb_array_length(preview)=2 and preview @> jsonb_build_array(
    jsonb_build_object('id',monday_shift),jsonb_build_object('id',wednesday_shift)), 'both original event identities transfer once');
end $$;
rollback;

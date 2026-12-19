-- Run against a local migrated Atlas database as its owner. All fixture writes roll back.
begin;
set local timezone = 'Asia/Tokyo';

create function pg_temp.week_login(person uuid) returns void language sql as $$
  select set_config('request.jwt.claims',jsonb_build_object('sub',person,'role','authenticated')::text,true)::text;
$$;
create function pg_temp.week_expect(ok boolean, scenario text) returns void language plpgsql as $$
begin if ok is distinct from true then raise exception 'Week verification failed: %', scenario; end if; end $$;
create function pg_temp.week_fields(title text, lo timestamptz, hi timestamptz, holder uuid) returns jsonb language sql as $$
  select jsonb_build_object('label',title,'kind','respite','starts_at',lo,'ends_at',hi,'assignee_person_id',holder)
$$;

do $$
declare
  scheduler uuid := gen_random_uuid(); second_scheduler uuid := gen_random_uuid();
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); p uuid;
  offered uuid := gen_random_uuid(); cancelled uuid := gen_random_uuid(); added uuid := gen_random_uuid();
  claimable uuid := gen_random_uuid(); other uuid := gen_random_uuid();
  lo timestamptz := '2030-03-11T09:00:00-07'; hi timestamptz := '2030-03-11T13:00:00-07';
  wk date := '2030-03-10'; zone text := 'America/Los_Angeles';
  d jsonb; board jsonb; id uuid; n integer; payload jsonb;
begin
  foreach p in array array[scheduler,second_scheduler,a,b] loop
    insert into atlas.people(id,external_ref,first_name,last_name,display_name,person_type)
      values(p,p::text,'Week','Fixture','Week fixture','staff');
    insert into atlas.user_permission_exceptions(person_id,permission_id,effect)
      select p,k.id,'allow' from atlas.permissions k where k.permission_key='respite_shifts.take'
        or (k.permission_key='supervision.give' and p in (scheduler,second_scheduler));
  end loop;
  insert into atlas.shift_slots(id,kind,label,starts_at,ends_at,status,assignee_person_id,offered_by_person_id,sourced_by_person_id,note)
    values(offered,'respite','Offered',lo,hi,'offered',a,a,a,'Original note'),
          (cancelled,'respite','Keep history',hi,hi+interval '2 hours','covered',b,null,null,null),
          (claimable,'respite','Claimable',hi+interval '1 day',hi+interval '1 day 2 hours','open',null,null,null,null),
          (gen_random_uuid(),'respite','Next week','2030-03-17T01:00-07','2030-03-17T04:00-07','covered',a,null,null,null);
  insert into atlas.shift_reports(slot_id,person_id,kind,will_do,success_measure,stucks)
    values(cancelled,b,'huddle','Activity','Result','None');
  perform pg_temp.week_login(scheduler);
  set constraints all immediate;
  set constraints all deferred;
  set local role authenticated;
  d := atlas.fn_calendar_week_open('2020-11-01','America/Havana');
  perform pg_temp.week_expect((d->>'range_start')::timestamptz='2020-11-01T04:00:00Z'::timestamptz,'repeated local midnight starts at first occurrence');
  d := atlas.fn_calendar_week_open('2030-11-03',zone);
  perform pg_temp.week_expect((d->>'range_end')::timestamptz-(d->>'range_start')::timestamptz=interval '169 hours','fall-back week');
  d := atlas.fn_calendar_week_open(wk,zone);
  id := (d->>'id')::uuid;
  perform pg_temp.week_expect((d->>'range_start')::timestamptz='2030-03-10T00:00:00-08'::timestamptz and
    (d->>'range_end')::timestamptz-(d->>'range_start')::timestamptz=interval '167 hours','spring-forward week');
  d := atlas.fn_calendar_week_edit(id,0,'preview',added,pg_temp.week_fields('Overnight','2030-03-16T23:00-07','2030-03-17T02:00-07',a));
  perform pg_temp.week_expect(exists(select from jsonb_array_elements(d->'rows') r where r->>'id'=added::text
    and (r->'conflicts') ? 'Overlapping shift'),'overnight conflict beyond week boundary');
  d := atlas.fn_calendar_week_open(wk,zone);
  perform pg_temp.week_expect(d->>'version'='0' and not exists(select from jsonb_array_elements(d->'rows') r where r->>'id'=added::text),
    'preview neither saved a shift nor consumed a draft version');
  d := atlas.fn_calendar_week_edit(id,0,'save',offered,pg_temp.week_fields('Revised offered',lo,hi,a));
  begin
    perform atlas.fn_calendar_week_edit(id,0,'cancel',offered);
    raise exception 'Stale draft version accepted';
  exception when serialization_failure then null; end;
  perform pg_temp.week_login(second_scheduler);
  begin
    perform atlas.fn_calendar_week_edit(id,1,'cancel',offered);
    raise exception 'Other scheduler wrote private draft';
  exception when insufficient_privilege then null; end;
  perform pg_temp.week_expect(atlas.fn_calendar_week_open(wk,zone)->>'id' <> id::text,'separate scheduler drafts');
  perform pg_temp.week_login(b);
  begin
    perform atlas.fn_calendar_week_open(wk,zone);
    raise exception 'Non-scheduler opened private board';
  exception when insufficient_privilege then null; end;
  perform pg_temp.week_expect(not has_table_privilege('authenticated','atlas.calendar_week_drafts','select'),'no draft table grant');
  perform pg_temp.week_expect((select label='Offered' from atlas.shift_slots s where s.id=offered),'draft edit not published');
  perform pg_temp.week_login(scheduler);
  d := atlas.fn_calendar_week_open(wk,zone);
  perform pg_temp.week_expect(d->>'version'='1' and d->>'id'=id::text,'reopened private draft');
  d := atlas.fn_calendar_week_edit(id,1,'cancel',cancelled);
  d := atlas.fn_calendar_week_edit(id,2,'save',added,pg_temp.week_fields('New duty',lo+interval '1 hour',hi,a));
  perform pg_temp.week_expect(exists(select from jsonb_array_elements(d->'rows') r where r->>'id'=added::text
    and (r->'conflicts') ? 'Overlapping shift'),'proposed overlap surfaced');
  begin
    perform atlas.fn_calendar_week_publish(id,3);
    raise exception 'Overlapping assignments published';
  exception when check_violation then null; end;
  reset role;
  perform pg_temp.week_expect(not exists(select from atlas.staff_notices where subject_id in (added,offered,cancelled)) and
    not exists(select from atlas.shift_slots s where s.id=added) and
    exists(select from atlas.shift_slots s where s.id=cancelled and cancelled_at is null),'failed publish was atomic and silent');
  insert into atlas.shift_unavailability(person_id,starts_at,ends_at,note) values(a,hi,hi+interval '3 hours','Do not reveal');
  set local role authenticated;
  payload := pg_temp.week_fields('New duty',hi,hi+interval '2 hours',a);
  d := atlas.fn_calendar_week_edit(id,3,'save',added,payload);
  perform pg_temp.week_expect(exists(select from jsonb_array_elements(d->'rows') r where r->>'id'=added::text
    and r->'conflicts'='["Unavailable"]'::jsonb) and position('Do not reveal' in d::text)=0,'availability, privacy and adjacent endpoints');
  begin
    perform atlas.fn_calendar_week_publish(id,4);
    raise exception 'Unavailable assignment published';
  exception when check_violation then null; end;
  reset role;
  delete from atlas.shift_unavailability where person_id=a;
  insert into atlas.shift_schedule_standing(person_id,status) values(a,'schedule_removed');
  set local role authenticated;
  d := atlas.fn_calendar_week_open(wk,zone);
  perform pg_temp.week_expect(exists(select from jsonb_array_elements(d->'rows') r where r->>'id'=offered::text and r->'conflicts'='[]'::jsonb)
    and exists(select from jsonb_array_elements(d->'rows') r where r->>'id'=added::text and r->'conflicts' ? 'Not eligible for this assignment'),
    'standing exception only applies to original sourced stay');
  begin
    perform atlas.fn_calendar_week_publish(id,4);
    raise exception 'Restricted assignment published';
  exception when check_violation then null; end;
  reset role;
  delete from atlas.shift_schedule_standing where person_id=a;
  set local role authenticated;
  perform atlas.fn_calendar_week_publish(id,4);
  perform atlas.fn_calendar_week_publish(id,4);
  reset role;
  set constraints all immediate;
  set constraints all deferred;
  perform pg_temp.week_expect(exists(select from atlas.shift_slots s where s.id=offered and status='offered' and
    offered_by_person_id=a and assignee_person_id=a and note='Original note' and sourced_by_person_id=a and label='Revised offered'),
    'existing offer, source, note and identity preserved');
  perform pg_temp.week_expect(exists(select from atlas.shift_slots s where s.id=cancelled and cancelled_at is not null and assignee_person_id=b)
    and exists(select from atlas.shift_reports where slot_id=cancelled) and not exists(select from atlas.respite_shifts s where s.id=cancelled),
    'true cancellation retained history, not legacy release');
  perform pg_temp.week_expect((select count(*)=3 from atlas.staff_notices where kind='shift_changed' and subject_id in (added,offered,cancelled)),
    'new assignment, revision and cancellation each notified once across retry');
  set local role authenticated;
  perform pg_temp.week_login(b);
  board := atlas.fn_shift_planner_load(lo-interval '2 days',hi+interval '2 days');
  perform pg_temp.week_expect(not exists(select from jsonb_array_elements(board->'slots') r where r->>'id'=cancelled::text) and
    exists(select from jsonb_array_elements(board->'reports') r where r->>'slot_id'=cancelled::text),'planner hides cancelled shift, retains report');
  begin
    perform atlas.fn_shift_take(cancelled);
    raise exception 'Archived shift claim accepted';
  exception when no_data_found then null; end;
  perform pg_temp.week_login(scheduler);
  d := atlas.fn_calendar_week_open(wk,zone); id := (d->>'id')::uuid;
  d := atlas.fn_calendar_week_edit(id,0,'save',other,pg_temp.week_fields('Another shift',hi+interval '3 days',hi+interval '3 days 1 hour',null));
  perform pg_temp.week_login(b);
  perform atlas.fn_shift_take(claimable);
  perform pg_temp.week_login(scheduler);
  begin
    perform atlas.fn_calendar_week_publish(id,1);
    raise exception 'Changed published roster overwritten';
  exception when serialization_failure then null; end;
  d := atlas.fn_calendar_week_open(wk,zone);
  perform pg_temp.week_expect((d->>'stale')::boolean,'claim invalidated outstanding draft');
  d := atlas.fn_calendar_week_edit(id,1,'reset');
  d := atlas.fn_calendar_week_edit(id,2,'save',added,pg_temp.week_fields('Transferred',hi,hi+interval '2 hours',b));
  perform atlas.fn_calendar_week_publish(id,3);
  reset role;
  set constraints all immediate;
  select count(*) into n from atlas.staff_notices where subject_id=added and kind='shift_changed' and
    ((recipient_person_id=b and title='Shift assigned to you') or (recipient_person_id=a and title='Shift no longer assigned to you'));
  perform pg_temp.week_expect(n=2 and exists(select from atlas.shift_slots s where s.id=added and assignee_person_id=b),'reassignment notified both holders');
end $$;
rollback;

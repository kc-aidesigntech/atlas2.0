-- Run with psql in a disposable local Atlas database after the calendar migrations.
-- The fixture identities, grants, private sets, attendance and published shifts all roll back.
\set ON_ERROR_STOP on
begin;
set local timezone = 'UTC';
set local search_path = atlas, public;
insert into atlas.people(id, external_ref, first_name, last_name, display_name)
select id::uuid, id, 'Calendar', n, 'Calendar ' || n from (values
  ('ca000000-0000-4000-8000-000000000001', 'One'),
  ('ca000000-0000-4000-8000-000000000002', 'Two'),
  ('ca000000-0000-4000-8000-000000000003', 'Scheduler')) p(id,n);
insert into atlas.user_permission_exceptions(person_id, permission_id, effect)
select p.id, k.id, 'allow' from atlas.people p cross join atlas.permissions k
where p.id in ('ca000000-0000-4000-8000-000000000001','ca000000-0000-4000-8000-000000000002','ca000000-0000-4000-8000-000000000003')
  and (k.permission_key in ('respite_shifts.take','warmline_agent.access')
    or (k.permission_key = 'supervision.give' and p.id = 'ca000000-0000-4000-8000-000000000003'));

-- Existing overlaps can still receive metadata updates, but a new conflicting slot cannot be added.
alter table atlas.shift_slots disable trigger calendar_check_new_assignment;
insert into atlas.shift_slots(kind,label,starts_at,ends_at,status,assignee_person_id)
select 'respite', 'Grandfathered calendar fixture ' || n, '2001-01-03 09:00Z', '2001-01-03 11:00Z',
  'covered','ca000000-0000-4000-8000-000000000001' from generate_series(1,2) n;
alter table atlas.shift_slots enable trigger calendar_check_new_assignment;
update atlas.shift_slots set note = 'Retained history' where label like 'Grandfathered calendar fixture %';
insert into atlas.shift_slots(id,kind,label,starts_at,ends_at,completed_at,cancelled_at,status,assignee_person_id)
select id::uuid,'respite',label,starts,starts+interval '1 hour',completed,cancelled,'covered',
  'ca000000-0000-4000-8000-000000000002'::uuid from (values
  ('ca110000-0000-4000-8000-000000000001','Past',now()-interval '10 days',null::timestamptz,null::timestamptz),
  ('ca110000-0000-4000-8000-000000000002','Completed',now()+interval '10 days',now(),null),
  ('ca110000-0000-4000-8000-000000000003','Cancelled',now()+interval '20 days',null,now())
) history(id,label,starts,completed,cancelled);
set constraints all immediate;
set local role authenticated;
do $$
declare
  a uuid := 'ca000000-0000-4000-8000-000000000001';
  b uuid := 'ca000000-0000-4000-8000-000000000002';
  scheduler uuid := 'ca000000-0000-4000-8000-000000000003';
  my_set uuid;
  other_set uuid;
  legacy uuid;
  first_slot uuid;
  other_slot uuid;
  overlap_slot uuid;
  third_slot uuid;
  adjacent_b uuid;
  sourced uuid;
  offer_notice uuid;
  swap_id uuid;
  future_lo timestamptz := date_trunc('day',now()) + interval '40 days 10 hours';
  future_hi timestamptz := future_lo + interval '2 hours';
  board jsonb;
begin
  perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
  my_set := atlas.fn_calendar_save_availability(null,'Private school','America/Los_Angeles',true,'2026-03-15',
    '[{"local_date":"2026-03-01","start_minute":540,"end_minute":600,"all_day":false},
      {"local_date":"2026-03-07","start_minute":1380,"end_minute":1620,"all_day":false}]');
  if not exists(select from atlas.fn_calendar_busy('2026-03-01','2026-03-02')
    where person_id=a and starts_at='2026-03-01 17:00Z' and ends_at='2026-03-01 18:00Z')
    or not exists(select from atlas.fn_calendar_busy('2026-03-08 09:50Z','2026-03-08 10:10Z')
    where person_id=a and starts_at='2026-03-08 07:00Z' and ends_at='2026-03-08 10:00Z')
    or not exists(select from atlas.fn_calendar_busy('2026-03-15','2026-03-16')
    where person_id=a and starts_at='2026-03-15 16:00Z' and ends_at='2026-03-15 17:00Z')
    or exists(select from atlas.fn_calendar_busy('2026-03-22','2026-03-23') where person_id=a)
  then raise exception 'Weekly local clock, overnight carry-in or inclusive until date failed'; end if;
  other_set := atlas.fn_calendar_save_availability(null,'Local Sunday','America/Los_Angeles',true,null,
    '[{"local_date":"2026-03-08","start_minute":0,"end_minute":1440,"all_day":true}]');
  if not exists(select from atlas.fn_calendar_busy('2026-03-08','2026-03-09') where ends_at-starts_at=interval '23 hours')
    or not exists(select from atlas.fn_calendar_busy('2026-11-01','2026-11-02') where ends_at-starts_at=interval '25 hours')
    then raise exception 'Local midnight did not follow daylight-saving time'; end if;
  perform atlas.fn_calendar_save_availability(other_set,'Gap','America/Los_Angeles',false,null,
    '[{"local_date":"2026-03-08","start_minute":150,"end_minute":195,"all_day":false}]');
  if not exists(select from atlas.fn_calendar_busy('2026-03-08 10:00Z','2026-03-08 11:00Z') where
    starts_at='2026-03-08 10:00Z' and ends_at='2026-03-08 10:15Z') then raise exception 'Partial spring gap lost'; end if;
  begin
    perform atlas.fn_calendar_save_availability(other_set,'Bad replacement','UTC',false,null,
      '[{"local_date":"2026-03-08","start_minute":200,"end_minute":100,"all_day":false}]');
    raise exception 'Invalid replacement unexpectedly succeeded';
  exception when check_violation then null; end;
  if not exists(select from atlas.fn_calendar_my_availability() where id=other_set and label='Gap') then
    raise exception 'Failed replacement changed the previous set'; end if;
  perform atlas.fn_calendar_save_availability(other_set,'Repeated clock','America/Los_Angeles',false,null,
    '[{"local_date":"2026-11-01","start_minute":75,"end_minute":105,"all_day":false}]');
  if not exists(select from atlas.fn_calendar_busy('2026-11-01','2026-11-02') where
    starts_at='2026-11-01 09:15Z' and ends_at='2026-11-01 09:45Z') then raise exception 'Repeated hour resolved incorrectly'; end if;
  perform atlas.fn_calendar_delete_availability(other_set);
  legacy := atlas.fn_shift_set_unavailability('2026-04-04 04:00Z','2026-04-04 05:00Z','Private one-off note');
  perform atlas.fn_calendar_update_one_off(legacy,'2026-04-04 05:00Z','2026-04-04 06:00Z','Private edited note');
  board := atlas.fn_calendar_planner_load('2026-03-01','2026-04-05');
  if not (board->'unavailability') @> jsonb_build_array(jsonb_build_object('id',legacy,'note','Private edited note'))
     or jsonb_array_length(board->'busy_windows')=0 then raise exception 'Legacy board lost manual or recurring blocks'; end if;

  perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true);
  if exists(select from atlas.fn_calendar_busy('2026-03-01','2026-04-05') where person_id=a)
    or exists(select from atlas.fn_calendar_my_availability() where id=my_set) then raise exception 'Peer saw private availability'; end if;
  begin
    perform atlas.fn_calendar_delete_availability(my_set);
    raise exception 'Another person deleted a set';
  exception when no_data_found then null; end;
  begin
    perform atlas.fn_calendar_update_one_off(legacy,'2026-04-04 10:00Z','2026-04-04 11:00Z','Wrong owner');
    raise exception 'Another person edited a legacy window';
  exception when no_data_found then null; end;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',scheduler,'role','authenticated')::text,true);
  if not exists(select from atlas.fn_calendar_busy('2026-04-04','2026-04-05') where person_id=a and starts_at='2026-04-04 05:00Z')
    or exists(select from atlas.shift_unavailability where id=legacy)
    or exists(select from atlas.fn_calendar_my_availability() where id=my_set)
    or has_table_privilege('atlas.calendar_availability_sets','select')
    or has_function_privilege('atlas.fn_calendar_pattern_windows(uuid,timestamptz,timestamptz)','execute')
  then raise exception 'Scheduler redaction or private helper permissions failed'; end if;
  begin
    perform atlas.fn_shift_publish(null,'respite','blocked','2026-03-01 17:15Z','2026-03-01 17:45Z',null,a,null);
    raise exception 'Old publish ignored recurrence';
  exception when insufficient_privilege then null; end;
  first_slot := atlas.fn_shift_publish(null,'respite','First',future_lo,future_hi,null,a,null);
  other_slot := atlas.fn_shift_publish(null,'warmline','Other',future_lo,future_hi,null,b,null);
  third_slot := atlas.fn_shift_publish(null,'respite','Adjacent',future_hi,future_hi+interval '2 hours',null,a,null);
  overlap_slot := atlas.fn_shift_publish(null,'warmline','Offer',future_lo,future_hi,null,null,null);
  begin
    perform atlas.fn_shift_publish(null,'respite','Overlap',future_lo,future_hi,null,a,null);
    raise exception 'Old publish allowed overlap';
  exception when exclusion_violation then null; end;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
  begin
    perform atlas.fn_shift_take(overlap_slot);
    raise exception 'Old take allowed overlap';
  exception when exclusion_violation then null; end;
  swap_id := atlas.fn_shift_swap_propose(first_slot,other_slot);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true);
  set constraints all deferred;
  perform atlas.fn_shift_swap_respond(swap_id,true);
  set constraints all immediate;
  if not exists (select from atlas.shift_slots where id=first_slot and assignee_person_id=b)
    or not exists(select from atlas.shift_slots where id=other_slot and assignee_person_id=a)
    then raise exception 'Valid same-time swap failed'; end if;

  -- The second exchange would assign the adjacent shift to a person already working it.
  perform set_config('request.jwt.claims',jsonb_build_object('sub',scheduler,'role','authenticated')::text,true);
  adjacent_b := atlas.fn_shift_publish(null,'respite','Adjacent occupied',future_hi,future_hi+interval '2 hours',null,b,null);
  sourced := atlas.fn_shift_publish(null,'respite','Personally sourced',future_lo+interval '1 day',future_hi+interval '1 day',null,b,b);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
  swap_id := atlas.fn_shift_swap_propose(third_slot,first_slot);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true);
  begin
    set constraints all deferred;
    perform atlas.fn_shift_swap_respond(swap_id,true);
    set constraints all immediate;
    raise exception 'Conflicting exchange was accepted';
  exception when exclusion_violation then null; end;
  perform atlas.fn_shift_offer(first_slot);
  perform atlas.fn_calendar_save_availability(null,'Conflicts after publication','UTC',false,null,
    jsonb_build_array(jsonb_build_object('local_date',future_lo::date,'start_minute',600,'end_minute',720,'all_day',false)));
  if not exists(select from atlas.fn_calendar_assignment_conflicts(future_lo,future_hi) where slot_id=first_slot and reason='unavailable')
    or not exists(select from atlas.shift_slots where id=first_slot and assignee_person_id=b and status='offered')
    or not exists(select from atlas.shift_swaps where id=swap_id and status='proposed') then
    raise exception 'Availability changed coverage or was not flagged'; end if;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',scheduler,'role','authenticated')::text,true);
  select id into strict offer_notice from atlas.staff_notices where recipient_person_id=scheduler
    and subject_id=first_slot and kind='shift_available' and read_at is null;
  if atlas.fn_shift_log_attendance(first_slot,b,'no_call_no_show','Fixture') <> 'schedule_removed' then
    raise exception 'A no-show on an unsourced shift did not remove the person from the open schedule'; end if;
  if (select count(*) from atlas.shift_slots where id in (first_slot,adjacent_b)
        and status='open' and assignee_person_id is null and offered_by_person_id is null) <> 2
    or not exists(select from atlas.shift_slots where id=sourced and status='covered' and assignee_person_id=b)
    or not exists(select from atlas.shift_swaps where id=swap_id and status='cancelled') then
    raise exception 'Attendance failed to release covered/offered shifts, preserve a sourced stay, or close its swap'; end if;
  if not exists(select from atlas.staff_notices where id=offer_notice and read_at is not null)
    or (select count(*) from atlas.staff_notices where recipient_person_id=scheduler and subject_id=first_slot
        and id<>offer_notice and kind='shift_available' and title='shift available' and read_at is null) <> 1 then
    raise exception 'Attendance did not close the old offer and notify an eligible person of reopened coverage'; end if;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true);
  if not exists(select from atlas.staff_notices where subject_id=swap_id and kind='shift_swap' and read_at is not null)
    or exists(select from atlas.staff_notices where subject_id=first_slot and kind='shift_available' and read_at is null) then
    raise exception 'Swap notice left open or removed holder notified to reclaim the shift'; end if;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',scheduler,'role','authenticated')::text,true);
  if atlas.fn_shift_log_attendance(sourced,b,'no_call_no_show','Fixture') <> 'separation_recommended' then
    raise exception 'A no-show on a personally sourced stay did not recommend separation'; end if;
  if not exists(select from atlas.shift_slots where id=sourced and assignee_person_id=b and status='covered')
    or not exists(select from atlas.fn_calendar_assignment_conflicts(future_lo+interval '1 day',future_hi+interval '1 day')
      where slot_id=sourced and reason='standing') then
    raise exception 'The retained sourced stay should show the separation standing conflict'; end if;
  for i in 1..2 loop
    if atlas.fn_shift_log_attendance(other_slot,a,'callout','Fixture') <> 'clear'
      or not exists(select from atlas.shift_slots where id=other_slot and assignee_person_id=a)
      then raise exception 'Released a shift below the three-callout threshold'; end if;
  end loop;
  if atlas.fn_shift_log_attendance(other_slot,a,'callout','Fixture') <> 'schedule_removed' then
    raise exception 'The third callout did not remove the person from the open schedule'; end if;
  if not exists(select from atlas.shift_slots where id=other_slot and status='open' and assignee_person_id is null)
    then raise exception 'The third callout did not reopen future unsourced coverage'; end if;
end
$$;
reset role;
do $$
begin
  if (select count(*) from atlas.shift_slots where id in (
    'ca110000-0000-4000-8000-000000000001','ca110000-0000-4000-8000-000000000002','ca110000-0000-4000-8000-000000000003')
    and status='covered' and assignee_person_id='ca000000-0000-4000-8000-000000000002') <> 3 then
    raise exception 'Attendance changed the holder of a past, completed or cancelled shift'; end if;
end
$$;
insert into atlas.user_permission_exceptions(person_id, permission_id, effect)
select 'ca000000-0000-4000-8000-000000000002',id,'deny' from atlas.permissions where permission_key='respite_shifts.take';
set local role authenticated;
do $$
begin
  if not exists(select from atlas.fn_calendar_assignment_conflicts(now()+interval '39 days',now()+interval '42 days') c
    join atlas.shift_slots s on s.id=c.slot_id where s.assignee_person_id='ca000000-0000-4000-8000-000000000002'
    and c.reason='ineligible') then raise exception 'Permission loss did not flag the published assignment'; end if;
end
$$;
rollback;

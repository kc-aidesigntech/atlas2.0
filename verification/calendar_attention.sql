-- All fixture people, assignments, constraints, requests, and notices roll back.
\set ON_ERROR_STOP on
begin;
set local timezone='UTC';
insert into atlas.people(id,external_ref,first_name,last_name,display_name)
select id::uuid,id,'Attention',n,'Attention '||n from (values
 ('ca710000-0000-4000-8000-000000000001','One'),('ca710000-0000-4000-8000-000000000002','Two'),
 ('ca710000-0000-4000-8000-000000000003','Scheduler')) v(id,n);
insert into atlas.user_permission_exceptions(person_id,permission_id,effect)
select p.id,k.id,'allow' from atlas.people p cross join atlas.permissions k where p.id in
 ('ca710000-0000-4000-8000-000000000001','ca710000-0000-4000-8000-000000000002','ca710000-0000-4000-8000-000000000003')
 and (k.permission_key='respite_shifts.take' or (p.id='ca710000-0000-4000-8000-000000000003' and k.permission_key='supervision.give'));

set local role authenticated;
set constraints all immediate;
do $$
declare
  employee uuid := 'ca710000-0000-4000-8000-000000000001';
  peer uuid := 'ca710000-0000-4000-8000-000000000002';
  scheduler uuid := 'ca710000-0000-4000-8000-000000000003';
  employee_claim text := jsonb_build_object('sub',employee,'role','authenticated')::text;
  peer_claim text := jsonb_build_object('sub',peer,'role','authenticated')::text;
  scheduler_claim text := jsonb_build_object('sub',scheduler,'role','authenticated')::text;
  jan date := '2099-01-05';
  spring date := date '2099-03-08' + ((7-extract(dow from date '2099-03-08')::int)%7);
  zone text := 'America/Los_Angeles';
  midnight timestamptz := jan::timestamp at time zone zone;
  spring_start timestamptz := spring::timestamp at time zone zone;
  spring_end timestamptz := (spring+1)::timestamp at time zone zone;
  pattern jsonb := jsonb_build_array(jsonb_build_object('local_date',jan,'start_minute',1380,'end_minute',1560,'all_day',false));
  saved uuid; legacy uuid; first_slot uuid; next_slot uuid; adjacent uuid; third_slot uuid; spring_slot uuid; open_slot uuid;
  request_id uuid := gen_random_uuid(); denied_id uuid := gen_random_uuid(); notice uuid;
  result jsonb; queue jsonb; version bigint; draft jsonb;
begin
  perform set_config('request.jwt.claims',scheduler_claim,true);
  first_slot := atlas.fn_shift_publish(null,'respite','Overnight',midnight+interval '22h30m',midnight+interval '24h30m',null,employee,null);
  next_slot := atlas.fn_shift_publish(null,'respite','Next week',midnight+interval '7d23h',midnight+interval '8d1h',null,employee,null);
  adjacent := atlas.fn_shift_publish(null,'respite','Adjacent',midnight+interval '26h',midnight+interval '27h',null,employee,null);
  third_slot := atlas.fn_shift_publish(null,'respite','After final repeat',midnight+interval '14d23h',midnight+interval '15d1h',null,employee,null);
  perform atlas.fn_shift_publish(null,'respite','Another holder',midnight+interval '23h',midnight+interval '24h',null,peer,null);
  spring_slot := atlas.fn_shift_publish(null,'respite','Spring shift',spring_start+interval '12h',spring_start+interval '13h',null,employee,null);
  open_slot := atlas.fn_shift_publish(null,'respite','Second spring shift',spring_start+interval '14h',spring_start+interval '15h',null,null,null);

  perform set_config('request.jwt.claims',employee_claim,true);
  result := atlas.fn_calendar_preview_availability(zone,true,jan+7,pattern,jan,jan+14);
  if jsonb_array_length(result)<>2 or result->0->>'id'<>first_slot::text or result->1->>'id'<>next_slot::text then
    raise exception 'Unsaved preview failed holder scope, overnight adjacency, inclusive repeat or cross-week lookup: %',result;
  end if;
  result := atlas.fn_calendar_preview_availability(zone,true,jan+7,pattern,jan+1,jan+1);
  if jsonb_array_length(result)<>1 or result->0->>'id'<>first_slot::text then raise exception 'Lost overnight carry-in: %',result; end if;
  result := atlas.fn_calendar_preview_availability(zone,false,null,jsonb_build_array(jsonb_build_object(
    'local_date',jan,'start_minute',1380,'end_minute',1440,'all_day',false)),jan+1,jan+1);
  if result<>'[]' or exists(select from atlas.fn_calendar_assignment_conflicts(midnight,midnight+interval '16 days')) then
    raise exception 'Preview crossed local date boundary or changed active schedule'; end if;
  saved := atlas.fn_calendar_save_availability(null,'Private label',zone,true,jan+7,pattern);
  if (select count(*) from atlas.fn_calendar_assignment_conflicts(midnight,midnight+interval '16 days') where reason='unavailable')<>2 then
    raise exception 'Installed constraint diverged from unsaved preview'; end if;
  perform set_config('request.jwt.claims',scheduler_claim,true);
  queue := atlas.fn_calendar_team_attention();
  if queue::text like '%Private label%' or jsonb_array_length(queue->'availability'->0->'shifts')<>2
    or queue->'timeOff'<>'[]' then raise exception 'Ordinary change entered decisions, leaked labels or lost assignments: %',queue; end if;
  version := (queue->'availability'->0->>'version')::bigint;
  perform atlas.fn_calendar_review_change(employee,version);
  if (atlas.fn_calendar_team_attention()->'availability'->0->>'reviewed')::boolean is not true then
    raise exception 'Review hid live conflicts'; end if;
  perform set_config('request.jwt.claims',employee_claim,true);
  legacy := atlas.fn_shift_set_unavailability(midnight+interval '23h',midnight+interval '24h','Private legacy note');
  perform atlas.fn_calendar_delete_availability(saved);
  perform set_config('request.jwt.claims',scheduler_claim,true);
  queue := atlas.fn_calendar_team_attention();
  if queue::text like '%Private legacy note%' or jsonb_array_length(queue->'availability'->0->'shifts')<>1
    or queue->'availability'->0->'shifts'->0->>'id'<>first_slot::text then raise exception 'Legacy constraint not independently live: %',queue; end if;
  begin
    perform atlas.fn_calendar_review_change(employee,version);
    raise exception 'An old review dismissed a newer availability change';
  exception when serialization_failure then null; end;
  perform set_config('request.jwt.claims',employee_claim,true);
  perform atlas.fn_shift_clear_unavailability(legacy);
  if exists(select from atlas.fn_calendar_assignment_conflicts(midnight,midnight+interval '16 days')) then
    raise exception 'Removal left an active conflict'; end if;
  begin
    perform atlas.fn_calendar_team_attention(); raise exception 'Employee read private team queue';
  exception when insufficient_privilege then null; end;
  begin
    perform atlas.fn_calendar_review_change(employee,version); raise exception 'Employee cleared team attention';
  exception when insufficient_privilege then null; end;

  perform atlas.fn_calendar_request_time_off(request_id,spring,spring,zone,'Private leave note');
  perform atlas.fn_calendar_request_time_off(request_id,spring,spring,zone,'Private leave note');
  perform atlas.fn_calendar_request_time_off(denied_id,spring+1,spring+2,zone,null);
  begin
    perform atlas.fn_calendar_request_time_off(request_id,spring,spring+1,zone,'Changed');
    raise exception 'Changed input reused a request identifier';
  exception when serialization_failure then null; end;
  begin
    perform atlas.fn_calendar_decide_time_off(request_id,true); raise exception 'Employee approved their own request without permission';
  exception when insufficient_privilege then null; end;
  if jsonb_array_length(atlas.fn_calendar_my_time_off())<>2 or exists(select from atlas.fn_calendar_busy(spring_start,spring_end)) then
    raise exception 'Submission duplicated a request or blocked dates before approval'; end if;
  perform set_config('request.jwt.claims',peer_claim,true);
  if atlas.fn_calendar_my_time_off()<>'[]' then raise exception 'Peer read another person’s requests'; end if;
  perform set_config('request.jwt.claims',scheduler_claim,true);
  queue := atlas.fn_calendar_team_attention();
  if queue::text like '%Private leave note%' or jsonb_array_length(queue->'timeOff')<>2
    or queue->'timeOff'->0->>'status'<>'pending' or queue->'timeOff'->0->'shifts'->0->>'id'<>spring_slot::text then
    raise exception 'Pending requests or private note projection incorrect: %',queue; end if;
  draft := atlas.fn_calendar_week_open(spring,zone);
  draft := atlas.fn_calendar_week_edit((draft->>'id')::uuid,(draft->>'version')::int,'save',open_slot,
    jsonb_build_object('kind','respite','label','Second spring shift','starts_at',spring_start+interval '14h',
      'ends_at',spring_start+interval '15h','assignee_person_id',employee));
  perform atlas.fn_calendar_review_change(employee,(queue->'availability'->0->>'version')::bigint);
  perform atlas.fn_calendar_decide_time_off(request_id,true);
  perform atlas.fn_calendar_decide_time_off(request_id,true);
  perform atlas.fn_calendar_decide_time_off(denied_id,false);
  begin
    perform atlas.fn_calendar_decide_time_off(denied_id,true); raise exception 'A later reviewer overwrote the first decision';
  exception when serialization_failure then null; end;
  queue := atlas.fn_calendar_team_attention();
  if queue->'availability'<>'[]' or jsonb_array_length(queue->'timeOff')<>1 or queue->'timeOff'->0->>'status'<>'approved'
    or queue->'timeOff'->0->'shifts'->0->>'id'<>spring_slot::text then raise exception 'Approved coverage queue incorrect: %',queue; end if;
  draft := atlas.fn_calendar_week_open(spring,zone);
  if not exists(select from atlas.fn_calendar_busy(spring_start,spring_end) where person_id=employee and starts_at=spring_start and ends_at=spring_end)
    or spring_end-spring_start<>interval '23 hours' or not ((draft->'busy') @> jsonb_build_array(jsonb_build_object('person_id',employee,
      'starts_at',spring_start,'ends_at',spring_end)))
    or exists(select from atlas.fn_calendar_busy(spring_end,spring_end+interval '2 days') where person_id=employee)
    then raise exception 'Approved / denied leave or spring daylight-saving boundary incorrect'; end if;
  begin
    perform atlas.fn_calendar_week_publish((draft->>'id')::uuid,(draft->>'version')::int);
    raise exception 'Publication ignored leave approved since the draft was saved';
  exception when check_violation then null; end;
  if not exists(select from atlas.shift_slots where id=open_slot and assignee_person_id is null) then
    raise exception 'Rejected draft changed the open shift'; end if;
  draft := atlas.fn_calendar_week_edit((draft->>'id')::uuid,(draft->>'version')::int,'reset',null,'{}');
  begin
    perform atlas.fn_shift_publish(null,'respite','Blocked by leave',spring_start,spring_start+interval '1 hour',null,employee,null);
    raise exception 'Assignment ignored approved time off';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims',employee_claim,true);
  result := atlas.fn_calendar_planner_load(spring_start,spring_end);
  if not ((result->'busy_windows') @> jsonb_build_array(jsonb_build_object('starts_at',spring_start,'ends_at',spring_end)))
    or not exists(select from atlas.fn_calendar_assignment_conflicts(spring_start,spring_end) where slot_id=spring_slot and reason='unavailable')
    or not exists(select from atlas.shift_slots where id=spring_slot and assignee_person_id=employee)
    then raise exception 'Staff overlay, conflict or original assignment missing after approval'; end if;
  begin
    perform atlas.fn_shift_take(open_slot); raise exception 'Approved leave did not block a claim';
  exception when insufficient_privilege then null; end;
  if (select count(*) from atlas.staff_notices where recipient_person_id=employee and kind='time_off_decision' and read_at is null)<>2
    or atlas.fn_calendar_my_time_off()::text not like '%Private leave note%' then raise exception 'Missing private history or duplicate decisions'; end if;
  select id into strict notice from atlas.staff_notices where subject_id=request_id and kind='time_off_decision' and title='Time off approved';
  perform atlas.fn_shift_respond_notice(notice,false);
  if exists(select from jsonb_array_elements(atlas.fn_calendar_my_time_off()) r where r->>'id'=request_id::text and
    (r->>'status'<>'approved' or r->>'unreadNoticeId' is not null)) then raise exception 'Marking a decision read changed its status'; end if;
  perform set_config('request.jwt.claims',peer_claim,true);
  if exists(select from atlas.staff_notices where subject_id in (request_id,denied_id))
    or exists(select from atlas.fn_calendar_busy(spring_start,spring_end) where person_id=employee)
    or has_table_privilege('atlas.calendar_time_off','select') or has_table_privilege('atlas.calendar_availability_changes','select')
    or has_function_privilege('atlas.fn_calendar_constraint_windows(uuid,timestamptz,timestamptz)','execute')
    or has_function_privilege('atlas.fn_calendar_attention_shifts(uuid,timestamptz,timestamptz)','execute') then
    raise exception 'Private schedule information or internal functions exposed'; end if;
  perform set_config('request.jwt.claims',scheduler_claim,true);
  draft := atlas.fn_calendar_week_edit((draft->>'id')::uuid,(draft->>'version')::int,'save',spring_slot,
    jsonb_build_object('kind','respite','label','Spring shift','starts_at',spring_start+interval '12h','ends_at',spring_start+interval '13h','assignee_person_id',peer));
  perform atlas.fn_calendar_week_publish((draft->>'id')::uuid,(draft->>'version')::int);
  if atlas.fn_calendar_team_attention()->'timeOff'<>'[]' or not exists(select from atlas.shift_slots where id=spring_slot and assignee_person_id=peer)
    then raise exception 'Resolved leave coverage stayed in attention'; end if;
end $$;
rollback;

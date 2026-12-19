-- Synthetic people, shifts, notices and drafts roll back together in the local test database.
\set ON_ERROR_STOP on
begin;
set local timezone = 'Asia/Tokyo';

create function pg_temp.batch_expect(ok boolean, scenario text) returns void language plpgsql as $$
begin if ok is distinct from true then raise exception 'Calendar batch: %',scenario; end if; end $$;
create function pg_temp.batch_login(account uuid) returns void language sql as $$
  select set_config('request.jwt.claims',jsonb_build_object('sub',account,'role','authenticated')::text,true);
$$;
create function pg_temp.batch_cmd(token text,op text,ids uuid[],days int default 0,mins int default 0,person uuid default null)
returns jsonb language sql as $$
  select jsonb_build_object('requestId',token,'operation',op,'slotIds',ids,'dayOffset',days,'minuteOffset',mins,'assigneePersonId',person)
$$;
create function pg_temp.batch_row(board jsonb,slot uuid) returns jsonb language sql as $$
  select r from jsonb_array_elements(board->'rows') r where r->>'id'=slot::text
$$;

select pg_temp.batch_expect(not has_table_privilege('authenticated','atlas.calendar_batch_requests','SELECT,INSERT,UPDATE,DELETE')
  and (select relrowsecurity from pg_class where oid='atlas.calendar_batch_requests'::regclass)
  and not has_function_privilege('anon','atlas.fn_calendar_batch(uuid,integer,jsonb,boolean)','execute')
  and not has_function_privilege('authenticated','atlas.fn_calendar_week_edit_single(uuid,integer,text,uuid,jsonb)','execute')
  and not has_function_privilege('authenticated','atlas.fn_calendar_schedule_notices(atlas.calendar_week_drafts,boolean)','execute'),
  'only the owner- and permission-checked entry points are callable');

do $$
declare
  scheduler uuid := gen_random_uuid(); colleague uuid := gen_random_uuid();
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); outsider uuid := gen_random_uuid();
  s1 uuid := gen_random_uuid(); s2 uuid := gen_random_uuid(); s3 uuid := gen_random_uuid();
  completed uuid := gen_random_uuid(); carry uuid := gen_random_uuid(); single_id uuid := gen_random_uuid();
  copy_id uuid; discarded uuid; dest_extra uuid := gen_random_uuid(); swap_id uuid; notice uuid;
  zone text := 'America/Los_Angeles'; wk date := '2030-03-03';
  origin timestamptz := '2030-03-04 09:00-08'; final_start timestamptz := '2030-03-11 09:15-07';
  d jsonb; preview jsonb; cmd jsonb; prior jsonb; home uuid; other uuid; destination uuid; row_info jsonb;
  blocker uuid; snapshot jsonb; overnight uuid := gen_random_uuid();
begin
  insert into auth.users(id,email,raw_app_meta_data)
    select p,p::text||'@batch.invalid','{}' from unnest(array[scheduler,colleague,a,b,outsider]) p;
  insert into atlas.user_permission_exceptions(person_id,permission_id,effect)
    select p,k.id,'allow' from unnest(array[scheduler,colleague,a,b]) p cross join atlas.permissions k
    where k.permission_key='respite_shifts.take' or (p in (scheduler,colleague) and k.permission_key='supervision.give');
  insert into atlas.shift_slots(id,kind,label,starts_at,ends_at,status,assignee_person_id,sourced_by_person_id,note)
    values(s1,'respite','First',origin,origin+interval '1 hour','covered',a,a,'Roster note'),
      (s2,'respite','Second',origin+interval '1 hour',origin+interval '2 hours','covered',a,null,null),
      (s3,'respite','Third',origin+interval '4 hours',origin+interval '6 hours','covered',b,null,null),
      (overnight,'respite','Overnight','2030-10-26 23:00-07','2030-10-27 02:00-07','open',null,null,null),
      (carry,'respite','Carry-in','2030-03-02 23:00-08','2030-03-03 02:00-08','open',null,null,null);
  insert into atlas.shift_slots(id,kind,label,starts_at,ends_at,status,assignee_person_id,completed_at)
    values(completed,'respite','Done',origin-interval '2 hours',origin-interval '1 hour','covered',a,now());
  insert into atlas.shift_reports(slot_id,person_id,kind,will_do,success_measure,stucks)
    values(s1,a,'huddle','Activity','Result','None');
  set constraints all immediate;
  set local role authenticated;
  perform pg_temp.batch_login(a);
  perform atlas.fn_shift_offer(s1);
  swap_id := atlas.fn_shift_swap_propose(s2,s3);
  perform pg_temp.batch_login(scheduler);
  d := atlas.fn_calendar_week_open(wk,zone); home := (d->>'id')::uuid;
  perform pg_temp.batch_login(colleague);
  other := (atlas.fn_calendar_week_open(wk,zone)->>'id')::uuid;
  cmd := pg_temp.batch_cmd('move-all','move',array[s1,s2],7,15);
  begin
    perform atlas.fn_calendar_batch(home,0,cmd,false);
    raise exception 'Second scheduler read private draft';
  exception when insufficient_privilege then null; end;
  begin
    perform atlas.fn_calendar_batch_undo(home,0);
    raise exception 'Second scheduler undid private draft';
  exception when insufficient_privilege then null; end;
  perform pg_temp.batch_login(outsider);
  begin
    perform atlas.fn_calendar_batch(home,0,cmd,true);
    raise exception 'Non-scheduler staged a batch';
  exception when insufficient_privilege then null; end;
  perform pg_temp.batch_login(scheduler);
  begin
    perform atlas.fn_calendar_batch(home,0,pg_temp.batch_cmd('partial','open',array[s1,completed]),true);
    raise exception 'Partially valid selection was staged';
  exception when invalid_parameter_value then null; end;
  begin
    perform atlas.fn_calendar_batch(home,0,pg_temp.batch_cmd('carry','move',array[carry],1),false);
    raise exception 'Carry-in shift selected from the wrong week';
  exception when invalid_parameter_value then null; end;
  preview := atlas.fn_calendar_batch(home,0,pg_temp.batch_cmd('overlap','move',array[s1],0,60),false);
  perform pg_temp.batch_expect(preview->'rows'->0->'conflicts' ? 'Overlapping shift','unselected held slot blocks the move');
  preview := atlas.fn_calendar_batch(home,0,pg_temp.batch_cmd('together','move',array[s1,s2],0,60),false);
  perform pg_temp.batch_expect((select bool_and(r->'conflicts'='[]'::jsonb) from jsonb_array_elements(preview->'rows') r),
    'selected rows vacate their prior windows before final overlaps are tested');
  begin
    d := atlas.fn_calendar_batch(home,0,pg_temp.batch_cmd('together','move',array[s1,s2],0,60),true);
    d := atlas.fn_calendar_week_edit(home,1,'save',s2,pg_temp.batch_row(d,s2)||'{"label":"Independent label"}');
    d := atlas.fn_calendar_batch_undo(home,2);
    perform pg_temp.batch_expect((pg_temp.batch_row(d,s2)->>'starts_at')::timestamptz=origin+interval '1 hour'
      and pg_temp.batch_row(d,s2)->>'label'='Independent label' and pg_temp.batch_row(d,s1)->>'change' is null,
      'undo restores both times but retains a newer single edit on a selected shift');
    raise exception using errcode='Z0001';
  exception when sqlstate 'Z0001' then null; end;
  d := atlas.fn_calendar_week_open(wk,zone);
  d := atlas.fn_calendar_week_edit(home,0,'save',s2,pg_temp.batch_row(d,s2)||'{"label":"Second revised"}');
  cmd := pg_temp.batch_cmd('discard-copy','copy',array[s2],-7);
  preview := atlas.fn_calendar_batch(home,1,cmd,false); discarded := (preview->'rows'->0->>'id')::uuid;
  d := atlas.fn_calendar_batch(home,1,cmd,true);
  perform pg_temp.batch_expect(discarded<>s2 and pg_temp.batch_row(d,discarded)->>'label'='Second revised'
    and d->>'can_undo_batch'='true','copy starts from the saved single edit and appears before the visible week');
  d := atlas.fn_calendar_week_edit(home,2,'save',single_id,pg_temp.batch_row(d,s2)||
    jsonb_build_object('label','Extra single','assignee_person_id',null));
  d := atlas.fn_calendar_batch_undo(home,3);
  perform pg_temp.batch_expect(pg_temp.batch_row(d,discarded) is null and pg_temp.batch_row(d,single_id)->>'label'='Extra single'
    and pg_temp.batch_row(d,s2)->>'label'='Second revised' and d->>'can_undo_batch'='false','undo preserves single edits before and after the batch');
  begin
    perform atlas.fn_calendar_batch(home,1,cmd,true); raise exception 'Retry reapplied undone copy';
  exception when serialization_failure then null; end;
  d := atlas.fn_calendar_week_edit(home,4,'undo',single_id);

  cmd := pg_temp.batch_cmd('move-all','move',array[s1,s2],7,15);
  preview := atlas.fn_calendar_batch(home,5,cmd,false);
  row_info := pg_temp.batch_row(preview,s1);
  perform pg_temp.batch_expect((row_info->>'beforeStart')::timestamptz=origin and
    (row_info->>'afterStart')::timestamptz=final_start and (row_info->>'afterEnd')::timestamptz=final_start+interval '1 hour'
    and row_info->>'beforePerson'=a::text and row_info->>'afterPerson'=a::text and row_info->'conflicts'='[]'::jsonb,
    'cross-week preview shifts local wall time through spring forward');
  perform pg_temp.batch_login(colleague);
  d := atlas.fn_calendar_week_open(wk+7,zone); destination := (d->>'id')::uuid;
  d := atlas.fn_calendar_week_edit(destination,0,'save',dest_extra,jsonb_build_object('kind','respite','label','Destination change',
    'starts_at',final_start+interval '1 day','ends_at',final_start+interval '2 days','assignee_person_id',null));
  perform atlas.fn_calendar_week_publish(destination,1);
  perform pg_temp.batch_login(scheduler);
  begin
    perform atlas.fn_calendar_batch(home,5,cmd,true); raise exception 'Outdated destination preview staged';
  exception when serialization_failure then null; end;
  preview := atlas.fn_calendar_batch(home,5,cmd,false);
  d := atlas.fn_calendar_batch(home,5,cmd,true);
  perform pg_temp.batch_expect(d->>'version'='6' and (pg_temp.batch_row(d,s1)->>'starts_at')::timestamptz=final_start
    and pg_temp.batch_row(d,s2)->>'label'='Second revised','both cross-week rows remain reviewable');
  begin
    perform atlas.fn_calendar_week_edit(home,5,'undo',s1); raise exception 'Stale single edit accepted after batch';
  exception when serialization_failure then null; end;
  begin
    reset role;
    update atlas.shift_slots set label='Later destination revision' where id=dest_extra;
    set local role authenticated;
    d := atlas.fn_calendar_week_open(wk,zone);
    perform pg_temp.batch_expect(d->>'stale'='true','new destination change marks the source board stale');
    begin
      perform atlas.fn_calendar_week_publish(home,6); raise exception 'Stale cross-week publication accepted';
    exception when serialization_failure then null; end;
    d := atlas.fn_calendar_week_edit(home,6,'reset');
    perform pg_temp.batch_expect(d->>'stale'='false' and d->>'can_undo_batch'='false'
      and pg_temp.batch_row(d,s1)->>'change' is null,'restart clears edits, destination snapshots and undo history');
    raise exception using errcode='Z0001';
  exception when sqlstate 'Z0001' then null; end;
  d := atlas.fn_calendar_week_open(wk,zone);
  perform pg_temp.batch_expect(d->>'stale'='false' and d->>'version'='6','restored private draft');
  perform pg_temp.batch_login(a);
  snapshot := atlas.fn_my_calendar_snapshot();
  perform pg_temp.batch_expect(exists(select from jsonb_array_elements(snapshot) x where x->>'id'=s1::text
    and (x->>'starts_at')::timestamptz=origin),'personal feed still contains the original published window');
  perform pg_temp.batch_login(scheduler);
  preview := atlas.fn_calendar_batch(home,6,pg_temp.batch_cmd('ineligible','assign',array[s2],0,0,outsider),false);
  perform pg_temp.batch_expect(preview->'rows'->0->'conflicts' ? 'Not eligible for this assignment','preview reports permission conflict');
  d := atlas.fn_calendar_batch(home,6,pg_temp.batch_cmd('transfer','assign',array[s2],0,0,b),true);
  d := atlas.fn_calendar_batch(home,7,pg_temp.batch_cmd('release','open',array[s3]),true);
  cmd := pg_temp.batch_cmd('final-copy','copy',array[s1],7);
  reset role;
  insert into atlas.shift_schedule_standing(person_id,status) values(a,'schedule_removed');
  set local role authenticated;
  preview := atlas.fn_calendar_batch(home,8,cmd,false);
  perform pg_temp.batch_expect(preview->'rows'->0->'conflicts' ? 'Not eligible for this assignment',
    'a copied sourced shift does not confer the original standing exception');
  copy_id := (preview->'rows'->0->>'id')::uuid;
  reset role;
  delete from atlas.shift_schedule_standing where person_id=a;
  set local role authenticated;
  preview := atlas.fn_calendar_batch(home,8,cmd,false);
  perform pg_temp.batch_expect(preview->'rows'->0->>'id'=copy_id::text and substr(copy_id::text,15,1)='4',
    'repeated preview returns the original new version-four shift identifier');
  d := atlas.fn_calendar_batch(home,8,cmd,true);
  prior := atlas.fn_calendar_batch(home,8,cmd,true);
  perform pg_temp.batch_expect(prior=d and copy_id<>s1 and d->>'version'='9'
    and pg_temp.batch_row(d,copy_id)->>'status'='covered','preview, stage and retry share one new covered shift identity');
  begin
    perform atlas.fn_calendar_batch(home,9,cmd||'{"dayOffset":14}',true); raise exception 'Request identifier aliased different commands';
  exception when invalid_parameter_value then null; end;
  reset role;
  insert into atlas.shift_unavailability(person_id,starts_at,ends_at,note)
    values(b,final_start+interval '1 hour',final_start+interval '2 hours','Private detail') returning id into blocker;
  set local role authenticated;
  d := atlas.fn_calendar_week_open(wk,zone);
  perform pg_temp.batch_expect(pg_temp.batch_row(d,s2)->'conflicts' ? 'Unavailable' and position('Private detail' in d::text)=0,
    'an availability change after staging appears on the cross-week row without leaking private notes');
  begin
    perform atlas.fn_calendar_week_publish(home,9); raise exception 'Conflicting batch published';
  exception when check_violation then null; end;
  reset role;
  perform pg_temp.batch_expect((select starts_at=origin from atlas.shift_slots where id=s1)
    and not exists(select from atlas.shift_slots where id=copy_id)
    and not exists(select from atlas.staff_notices where subject_id=home)
    and (select status='proposed' from atlas.shift_swaps where id=swap_id),'failed publish was atomic and silent');
  delete from atlas.shift_unavailability where id=blocker;
  begin
    delete from atlas.user_permission_exceptions x using atlas.permissions k where x.person_id=scheduler
      and x.permission_id=k.id and k.permission_key='supervision.give';
    set local role authenticated;
    begin
      perform atlas.fn_calendar_week_publish(home,9); raise exception 'Scheduler permission loss ignored at publish';
    exception when insufficient_privilege then null; end;
    raise exception using errcode='Z0001';
  exception when sqlstate 'Z0001' then null; end;
  set local role authenticated;
  perform pg_temp.batch_login(scheduler);
  perform atlas.fn_calendar_week_publish(home,9);
  perform atlas.fn_calendar_week_publish(home,9);
  reset role;
  perform pg_temp.batch_expect((select starts_at=final_start and status='offered' and offered_by_person_id=a and
    sourced_by_person_id=a and note='Roster note' and calendar_sequence=1 from atlas.shift_slots where id=s1) and
    exists(select from atlas.shift_reports where slot_id=s1 and person_id=a),'move preserved identity, history, offered status and source');
  perform pg_temp.batch_expect((select label='Second revised' and assignee_person_id=b from atlas.shift_slots where id=s2)
    and (select status='open' and assignee_person_id is null from atlas.shift_slots where id=s3)
    and (select status='covered' and sourced_by_person_id is null and calendar_sequence=0 from atlas.shift_slots where id=copy_id)
    and not exists(select from atlas.shift_reports where slot_id=copy_id),'reassign, return to open coverage and distinct fresh copy');
  perform pg_temp.batch_expect((select count(*)=2 from atlas.staff_notices where subject_id=home and kind='shift_changed')
    and (select jsonb_array_length(payload->'shifts')=3 from atlas.staff_notices where subject_id=home and recipient_person_id=a)
    and (select jsonb_array_length(payload->'shifts')=2 from atlas.staff_notices where subject_id=home and recipient_person_id=b)
    and not exists(select from atlas.staff_notices where kind='shift_changed' and subject_id in (s1,s2,s3,copy_id)),
    'one scoped summary per affected person across retries');
  perform pg_temp.batch_expect((select status='cancelled' from atlas.shift_swaps where id=swap_id)
    and not exists(select from atlas.staff_notices where kind='shift_swap' and subject_id=swap_id and read_at is null)
    and exists(select from atlas.staff_notices where kind='shift_available' and subject_id=s1 and read_at is null
      and (payload->>'starts_at')::timestamptz=final_start),'old swap is closed; moved offer has current actionable notices');
  select id into strict notice from atlas.staff_notices where kind='shift_available' and subject_id=s3 and recipient_person_id=a and read_at is null;
  set local role authenticated;
  perform pg_temp.batch_login(a);
  snapshot := atlas.fn_my_calendar_snapshot();
  perform pg_temp.batch_expect((select count(*)=2 from jsonb_array_elements(snapshot) r where r->>'id' in (s1::text,copy_id::text))
    and not exists(select from jsonb_array_elements(snapshot) r where r->>'id'=s2::text),'personal feed reflects the move, copy and reassignment once');
  perform atlas.fn_shift_respond_notice(notice,true);
  perform pg_temp.batch_expect((select status='covered' and assignee_person_id=a from atlas.shift_slots where id=s3),
    'returned coverage notice can still be claimed');
  perform pg_temp.batch_login(colleague);
  d := atlas.fn_calendar_week_open(wk,zone);
  -- The other empty draft follows the new publication when reopened.
  perform pg_temp.batch_expect(d->>'id'=other::text and pg_temp.batch_row(d,s1) is null,'source week no longer displays moved shifts');
  d := atlas.fn_calendar_week_open('2030-10-20',zone); other := (d->>'id')::uuid;
  cmd := pg_temp.batch_cmd('fall-back','move',array[overnight],7);
  preview := atlas.fn_calendar_batch(other,0,cmd,false);
  row_info := pg_temp.batch_row(preview,overnight);
  perform pg_temp.batch_expect((row_info->>'afterStart')::timestamptz='2030-11-02 23:00-07'::timestamptz and
    (row_info->>'afterEnd')::timestamptz='2030-11-03 02:00-08'::timestamptz,'overnight move retains both wall times across fall back');
  d := atlas.fn_calendar_batch(other,0,cmd,true);
  reset role;
  insert into atlas.shift_slots(kind,label,starts_at,ends_at,status)
    values('respite','Changed in overnight end week','2030-11-06 09:00-08','2030-11-06 10:00-08','open');
  set local role authenticated;
  begin
    perform atlas.fn_calendar_week_publish(other,1); raise exception 'Unreviewed change in overnight end week ignored';
  exception when serialization_failure then null; end;
end $$;
rollback;

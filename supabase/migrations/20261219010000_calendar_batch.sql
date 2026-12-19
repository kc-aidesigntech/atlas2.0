-- Cross-week changes live in the week draft's existing edits map.
alter table atlas.calendar_week_drafts add column batch_weeks jsonb not null default '{}';

-- A preview remembers the destination roster it displayed. A staged request also remembers
-- the prior edits for just the affected slots; undo does not roll back unrelated single edits.
create table atlas.calendar_batch_requests (
  draft_id uuid not null references atlas.calendar_week_drafts(id) on delete cascade,
  request_id text not null,
  base_version integer not null,
  command jsonb not null,
  copy_ids jsonb not null,
  reviewed_weeks jsonb not null,
  prior_weeks jsonb,
  before_edits jsonb,
  after_edits jsonb,
  undone boolean not null default false,
  primary key (draft_id, request_id)
);
create index calendar_batch_undo_stack on atlas.calendar_batch_requests(draft_id, base_version desc)
  where after_edits is not null and not undone;
alter table atlas.calendar_batch_requests enable row level security;
revoke all on atlas.calendar_batch_requests from public, anon, authenticated, service_role;

create function atlas.fn_calendar_batch_week_stamp(span text, zone text)
returns text language sql stable set search_path = '' as $$
  select md5(atlas.fn_calendar_week_baseline(atlas.fn_calendar_week_midnight(split_part(span,'/',1)::date,zone),
    atlas.fn_calendar_week_midnight(split_part(span,'/',2)::date,zone))::text)
$$;

create function atlas.fn_calendar_batch_weeks(d atlas.calendar_week_drafts, remembered jsonb)
returns jsonb language sql stable set search_path = '' set datestyle = 'ISO' as $$
  with days as (
    select ((s->>'starts_at')::timestamptz at time zone d.zone)::date as first_day,
      (((s->>'ends_at')::timestamptz-interval '1 microsecond') at time zone d.zone)::date as last_day
    from jsonb_each(d.edits) e cross join lateral (values(e.value),(d.baseline->e.key)) v(s) where s is not null
  ), spans as (
    select first_day-extract(dow from first_day)::int as lo,last_day-extract(dow from last_day)::int+7 as hi from days
  ), keys as (
    -- The home week already has a baseline. Each side includes every whole week touched by either window.
    select lo::text||'/'||least(hi,d.week_of)::text as span from spans where lo<d.week_of
    union select greatest(lo,d.week_of+7)::text||'/'||hi::text from spans where hi>d.week_of+7
  )
  select coalesce(jsonb_object_agg(span,coalesce(remembered->>span,
    atlas.fn_calendar_batch_week_stamp(span,d.zone))),'{}') from keys
$$;

create function atlas.fn_calendar_batch_weeks_stale(weeks jsonb, zone text)
returns boolean language sql stable set search_path = '' as $$
  select exists(select from jsonb_each_text(weeks) w where w.value <>
    atlas.fn_calendar_batch_week_stamp(w.key,zone))
$$;

create function atlas.fn_calendar_batch_inverse(d atlas.calendar_week_drafts,b atlas.calendar_batch_requests)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare
  edits jsonb := d.edits;
  p record;
  prior jsonb;
  staged jsonb;
  current_row jsonb;
begin
  for p in select * from jsonb_each(b.before_edits) loop
    prior := coalesce(nullif(p.value,'null'::jsonb),d.baseline->p.key);
    staged := coalesce(nullif(b.after_edits->p.key,'null'::jsonb),d.baseline->p.key);
    current_row := coalesce(edits->p.key,d.baseline->p.key);
    if current_row is not distinct from staged then
      current_row := prior;
    elsif current_row is null or current_row ? 'removed' then
      continue;
    elsif prior is null then
      -- Removing a copy now would erase a subsequent single edit to that new shift.
      return null;
    elsif b.command->>'operation'='move' then
      if (current_row->'starts_at',current_row->'ends_at')=(staged->'starts_at',staged->'ends_at') then
        current_row := current_row || jsonb_build_object('starts_at',prior->'starts_at','ends_at',prior->'ends_at');
      end if;
    elsif (current_row->'status',current_row->'assignee_person_id',current_row->'offered_by_person_id')
        is not distinct from (staged->'status',staged->'assignee_person_id',staged->'offered_by_person_id') then
      current_row := current_row || jsonb_build_object('status',prior->'status','assignee_person_id',prior->'assignee_person_id',
        'offered_by_person_id',prior->'offered_by_person_id');
    end if;
    if current_row is not distinct from d.baseline->p.key or current_row is null then edits := edits-p.key;
    else edits := edits || jsonb_build_object(p.key,current_row); end if;
  end loop;
  return edits;
end
$$;

create or replace function atlas.fn_calendar_week_board(d atlas.calendar_week_drafts) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id',d.id,'version',d.version,'range_start',d.range_start,'range_end',d.range_end,
    'stale',d.baseline <> atlas.fn_calendar_week_baseline(d.range_start,d.range_end)
      or atlas.fn_calendar_batch_weeks_stale(d.batch_weeks,d.zone),
    'can_undo_batch',coalesce((select atlas.fn_calendar_batch_inverse(d,b) is not null
      from atlas.calendar_batch_requests b where b.draft_id=d.id and b.after_edits is not null and not b.undone
      order by b.base_version desc limit 1),false),
    'rows',coalesce((select jsonb_agg(r) from atlas.fn_calendar_week_rows(d) r),'[]'::jsonb),
    'busy',coalesce((select jsonb_agg(to_jsonb(b)) from atlas.fn_calendar_busy(d.range_start,d.range_end) b),'[]'::jsonb)
  )
$$;

-- An otherwise empty draft with undo history still compares against the originally reviewed roster.
create or replace function atlas.fn_calendar_week_open(week_of date, zone text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := atlas.fn_calendar_scheduler();
  lo timestamptz;
  hi timestamptz;
  snapshot jsonb;
  d atlas.calendar_week_drafts;
begin
  if week_of is null or not isfinite(week_of) or extract(dow from week_of) <> 0 or
    not exists(select from pg_timezone_names t where t.name = zone) then
    raise exception 'Choose a Sunday and a valid time zone' using errcode='22023';
  end if;
  lo := atlas.fn_calendar_week_midnight(week_of,zone);
  hi := atlas.fn_calendar_week_midnight(week_of+7,zone);
  loop
    select * into d from atlas.calendar_week_drafts w where w.owner_id=me and w.week_of=fn_calendar_week_open.week_of
      and w.zone=fn_calendar_week_open.zone and w.published_at is null for update;
    if found then exit; end if;
    insert into atlas.calendar_week_drafts(owner_id,week_of,zone,range_start,range_end,baseline)
      values(me,week_of,zone,lo,hi,atlas.fn_calendar_week_baseline(lo,hi))
      on conflict do nothing returning * into d;
    if found then exit; end if;
  end loop;
  if d.edits='{}' and not exists(select from atlas.calendar_batch_requests b where b.draft_id=d.id
      and b.after_edits is not null and not b.undone) then
    snapshot := atlas.fn_calendar_week_baseline(lo,hi);
    if snapshot <> d.baseline then
      update atlas.calendar_week_drafts w set baseline=snapshot,version=w.version+1 where w.id=d.id returning * into d;
    end if;
  end if;
  return atlas.fn_calendar_week_board(d);
end $$;

alter function atlas.fn_calendar_week_edit(uuid,integer,text,uuid,jsonb) rename to fn_calendar_week_edit_single;
revoke all on function atlas.fn_calendar_week_edit_single(uuid,integer,text,uuid,jsonb) from authenticated;

create function atlas.fn_calendar_week_edit(draft_id uuid, expected_version integer, operation text,
  slot_id uuid default null, fields jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  d atlas.calendar_week_drafts := atlas.fn_calendar_week_lock(draft_id,expected_version);
  board jsonb;
begin
  if operation='reset' then
    update atlas.calendar_batch_requests b set undone=true where b.draft_id=d.id and not b.undone;
    update atlas.calendar_week_drafts w set batch_weeks='{}' where w.id=d.id;
  elsif atlas.fn_calendar_batch_weeks_stale(d.batch_weeks,d.zone) then
    raise exception 'Destination week changed. Restart from the published roster.' using errcode='40001';
  end if;
  board := atlas.fn_calendar_week_edit_single(draft_id,expected_version,operation,slot_id,fields);
  if operation <> 'preview' and d.batch_weeks <> '{}' and operation <> 'reset' then
    update atlas.calendar_week_drafts w set batch_weeks=atlas.fn_calendar_batch_weeks(w,w.batch_weeks)
      where w.id=d.id returning * into d;
    board := atlas.fn_calendar_week_board(d);
  end if;
  return board;
end $$;

create function atlas.fn_calendar_batch(draft_id uuid, expected_version integer, command jsonb, stage boolean)
returns jsonb language plpgsql security definer set search_path = '' set timezone = 'UTC' as $$
declare
  me uuid := atlas.fn_calendar_scheduler();
  d atlas.calendar_week_drafts;
  receipt atlas.calendar_batch_requests;
  op text := command->>'operation';
  token text := command->>'requestId';
  days integer := (command->>'dayOffset')::integer;
  mins integer := (command->>'minuteOffset')::integer;
  delta interval := make_interval(days=>days,mins=>mins);
  target uuid := (command->>'assigneePersonId')::uuid;
  selected uuid[];
  source uuid;
  dest uuid;
  original jsonb;
  entry jsonb;
  holder uuid;
  lo timestamptz;
  hi timestamptz;
  before_patch jsonb := '{}';
  after_patch jsonb := '{}';
  copy_ids jsonb := '{}';
  comparison jsonb := '{}';
  prior_weeks jsonb;
  result jsonb;
begin
  select * into d from atlas.calendar_week_drafts w where w.id=draft_id and w.owner_id=me for update;
  if not found then raise exception 'Private draft not found' using errcode='42501'; end if;
  if d.published_at is not null then raise exception 'Week already published.' using errcode='40001'; end if;
  if stage is null or jsonb_typeof(command->'slotIds') is distinct from 'array' or
     nullif(btrim(token),'') is null or length(token)>200 or days is null or mins is null or
     coalesce(op,'') not in ('move','copy','assign','open') or
     (op in ('assign','open') and (days<>0 or mins<>0)) or
     ((op='assign') <> (target is not null)) then
    raise exception 'Choose a batch operation, its shifts and a valid destination.' using errcode='22023';
  end if;
  select array_agg(v::uuid order by v::uuid) into selected from jsonb_array_elements_text(command->'slotIds') a(v);
  if selected is null or array_position(selected,null) is not null or
    cardinality(selected)<>(select count(distinct id) from unnest(selected) id) then
    raise exception 'Select each shift once.' using errcode='22023';
  end if;
  command := jsonb_build_object('operation',op,'slotIds',selected,'dayOffset',days,'minuteOffset',mins,'assigneePersonId',target);
  select * into receipt from atlas.calendar_batch_requests b where b.draft_id=d.id and b.request_id=token;
  if found then
    if receipt.command <> command then
      raise exception 'That request identifier was used for a different batch.' using errcode='22023';
    end if;
    if receipt.undone then raise exception 'Batch was undone. Start a new preview.' using errcode='40001'; end if;
    if stage and receipt.after_edits is not null and expected_version in (receipt.base_version,d.version) then
      return atlas.fn_calendar_week_board(d);
    end if;
    if receipt.base_version <> expected_version then
      raise exception 'Draft changed after preview. Start a new preview.' using errcode='40001';
    end if;
  end if;
  if expected_version is distinct from d.version or d.baseline <> atlas.fn_calendar_week_baseline(d.range_start,d.range_end)
      or atlas.fn_calendar_batch_weeks_stale(d.batch_weeks,d.zone) then
    raise exception 'Draft or published roster changed. Reload the saved draft.' using errcode='40001';
  end if;
  if target is not null and not exists(select from atlas.people where id=target) then
    raise exception 'Staff member not found.' using errcode='22023';
  end if;
  prior_weeks := d.batch_weeks;
  foreach source in array selected loop
    original := coalesce(d.edits->source::text,d.baseline->source::text);
    if original is null or original ? 'removed' or original->>'completed_at' is not null or
        (d.baseline->source::text->>'starts_at')::timestamptz < d.range_start then
      raise exception 'Select active shifts from this draft. Edit carry-in shifts in their starting week.' using errcode='22023';
    end if;
    lo := (original->>'starts_at')::timestamptz;
    hi := (original->>'ends_at')::timestamptz;
    if delta<>interval '0' then
      lo := atlas.fn_calendar_local_instant((lo at time zone d.zone)+delta,d.zone);
      hi := atlas.fn_calendar_local_instant((hi at time zone d.zone)+delta,d.zone);
      if hi<=lo then raise exception 'Time change leaves no shift duration. Choose another time.' using errcode='22023'; end if;
    end if;
    holder := case op when 'assign' then target when 'open' then null else (original->>'assignee_person_id')::uuid end;
    if op='copy' then
      dest := coalesce((receipt.copy_ids->>source::text)::uuid,gen_random_uuid());
      if d.edits ? dest::text or exists(select from atlas.shift_slots where id=dest) then
        raise exception 'Copy identifier already in use. Start a new preview.' using errcode='40001';
      end if;
      copy_ids := copy_ids || jsonb_build_object(source,dest);
      entry := jsonb_build_object('id',dest,'kind',original->'kind','label',original->'label','note',original->'note',
        'completed_at',null,'sourced_by_person_id',null,'offered_by_person_id',null,'status',
        case when holder is null then 'open' else 'covered' end);
    else
      dest := source;
      entry := original;
      if holder is distinct from (original->>'assignee_person_id')::uuid then
        entry := entry || jsonb_build_object('status',case when holder is null then 'open' else 'covered' end,'offered_by_person_id',null);
      end if;
    end if;
    entry := entry || jsonb_build_object('starts_at',lo,'ends_at',hi,'assignee_person_id',holder);
    if entry is distinct from original then
      before_patch := before_patch || jsonb_build_object(dest,d.edits->dest::text);
      if entry=d.baseline->dest::text then d.edits := d.edits-dest::text;
      else d.edits := d.edits || jsonb_build_object(dest,entry); end if;
      after_patch := after_patch || jsonb_build_object(dest,d.edits->dest::text);
    end if;
    comparison := comparison || jsonb_build_object(dest,jsonb_build_object('id',dest,'label',entry->'label',
      'beforeStart',original->'starts_at','beforeEnd',original->'ends_at','afterStart',lo,'afterEnd',hi,
      'beforePerson',original->'assignee_person_id','afterPerson',holder));
  end loop;
  d.batch_weeks := atlas.fn_calendar_batch_weeks(d,prior_weeks);
  if stage and receipt.reviewed_weeks is not null and receipt.reviewed_weeks<>d.batch_weeks then
    raise exception 'Destination roster changed after preview. Preview again.' using errcode='40001';
  end if;
  if stage and after_patch='{}' then
    raise exception 'No selected shifts would change.' using errcode='22023';
  end if;
  insert into atlas.calendar_batch_requests(draft_id,request_id,base_version,command,copy_ids,reviewed_weeks,prior_weeks,before_edits,after_edits)
    values(d.id,token,d.version,command,copy_ids,d.batch_weeks,case when stage then prior_weeks end,
      case when stage then before_patch end,case when stage then after_patch end)
    on conflict on constraint calendar_batch_requests_pkey do update set reviewed_weeks=excluded.reviewed_weeks,
      prior_weeks=excluded.prior_weeks,before_edits=excluded.before_edits,after_edits=excluded.after_edits;
  if stage then
    update atlas.calendar_week_drafts w set edits=d.edits,batch_weeks=d.batch_weeks,version=w.version+1 where w.id=d.id returning * into d;
    return atlas.fn_calendar_week_board(d);
  end if;
  select jsonb_build_object('rows',jsonb_agg(c.value || jsonb_build_object('conflicts',r->'conflicts') order by r->>'starts_at',c.key))
    into result from atlas.fn_calendar_week_rows(d) r join jsonb_each(comparison) c on c.key=r->>'id';
  return result;
end $$;

create function atlas.fn_calendar_batch_undo(draft_id uuid, expected_version integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  d atlas.calendar_week_drafts := atlas.fn_calendar_week_lock(draft_id,expected_version);
  b atlas.calendar_batch_requests;
begin
  if d.published_at is not null then raise exception 'Week already published.' using errcode='40001'; end if;
  select * into b from atlas.calendar_batch_requests r where r.draft_id=d.id and r.after_edits is not null and not r.undone
    order by r.base_version desc limit 1;
  if not found then raise exception 'No batch to undo.' using errcode='22023'; end if;
  d.edits := atlas.fn_calendar_batch_inverse(d,b);
  if d.edits is null then
    raise exception 'A copied shift has later edits. Cancel that draft copy before undoing the batch.' using errcode='40001';
  end if;
  d.batch_weeks := atlas.fn_calendar_batch_weeks(d,b.prior_weeks || d.batch_weeks);
  update atlas.calendar_batch_requests r set undone=true where r.draft_id=d.id and r.request_id=b.request_id;
  update atlas.calendar_week_drafts w set edits=d.edits,batch_weeks=d.batch_weeks,version=w.version+1
    where w.id=d.id returning * into d;
  return atlas.fn_calendar_week_board(d);
end $$;

create function atlas.fn_calendar_schedule_notices(d atlas.calendar_week_drafts, summarize boolean)
returns void language sql set search_path = '' as $$
  with changes as (
    select e.key::uuid as id, e.value as next, d.baseline->e.key as prior,
      (d.baseline->e.key->>'assignee_person_id')::uuid as old_holder,
      case when not e.value ? 'removed' then (e.value->>'assignee_person_id')::uuid end as new_holder
    from jsonb_each(d.edits) e
  ), recipients as (
    select c.*,p.person from changes c cross join lateral (
      select c.old_holder as person where c.old_holder is not null
      union select c.new_holder where c.new_holder is not null
    ) p
  ), messages as (
    select r.*,case when next ? 'removed' then 'Shift cancelled'
      when person is distinct from new_holder then 'Shift no longer assigned to you'
      when person is distinct from old_holder then 'Shift assigned to you' else 'Your shift was revised' end as title,
      case when next ? 'removed' or person is distinct from new_holder then prior else next end as relevant
    from recipients r
  )
  insert into atlas.staff_notices(recipient_person_id,kind,subject_id,title,body,payload,created_by_person_id)
  select person,'shift_changed',id,title,next->>'label',
    jsonb_build_object('starts_at',next->'starts_at','ends_at',next->'ends_at'),d.owner_id from messages where not summarize
  union all
  select person,'shift_changed',d.id,'Your schedule changed',
    string_agg(format('%s · %s · %s–%s (%s)',title,relevant->>'label',
      to_char((relevant->>'starts_at')::timestamptz at time zone d.zone,'YYYY-MM-DD HH24:MI'),
      to_char((relevant->>'ends_at')::timestamptz at time zone d.zone,'YYYY-MM-DD HH24:MI'),d.zone),
      E'\n' order by (relevant->>'starts_at')::timestamptz,id),
    jsonb_build_object('shifts',jsonb_agg(jsonb_build_object('id',id,'label',next->'label','change',title,
      'before_start',prior->'starts_at','before_end',prior->'ends_at',
      'after_start',case when not next ? 'removed' then next->'starts_at' end,
      'after_end',case when not next ? 'removed' then next->'ends_at' end)
      order by (relevant->>'starts_at')::timestamptz,id)),d.owner_id
  from messages where summarize group by person
$$;

create or replace function atlas.fn_calendar_week_publish(draft_id uuid, expected_version integer) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  d atlas.calendar_week_drafts := atlas.fn_calendar_week_lock(draft_id,expected_version);
  recipient uuid;
  e jsonb;
begin
  if d.published_at is not null then return d.id; end if;
  if d.edits='{}' then raise exception 'No draft changes to publish' using errcode='22023'; end if;
  begin
    lock table atlas.shift_slots, atlas.shift_swaps, atlas.staff_notices in exclusive mode nowait;
  exception when lock_not_available then raise exception 'Roster is being updated. Retry publish.' using errcode='55P03';
  end;
  if d.baseline <> atlas.fn_calendar_week_baseline(d.range_start,d.range_end)
      or atlas.fn_calendar_batch_weeks_stale(d.batch_weeks,d.zone) then
    raise exception 'Published roster changed. Restart from the published week.' using errcode='40001';
  end if;
  for recipient in select distinct (value->>'assignee_person_id')::uuid from jsonb_each(d.edits)
    where not value ? 'removed' and value->>'assignee_person_id' is not null order by 1
  loop
    perform atlas.fn_calendar_lock_person(recipient);
  end loop;
  for e in select r from atlas.fn_calendar_week_rows(d) r where r->>'change' is not null loop
    if jsonb_array_length(e->'conflicts') > 0 then
      raise exception '%: %',e->>'label',e->'conflicts' using errcode='23514';
    end if;
  end loop;

  -- One update moves all existing rows before new rows are inserted or any coverage notice is issued.
  update atlas.shift_slots live set kind=s.kind,label=s.label,starts_at=s.starts_at,ends_at=s.ends_at,status=s.status,
    assignee_person_id=s.assignee_person_id,offered_by_person_id=s.offered_by_person_id,
    cancelled_at=case when edit.value ? 'removed' then clock_timestamp() end
  from jsonb_each(d.edits) edit cross join lateral jsonb_populate_record(null::atlas.shift_slots,edit.value) s
  where d.baseline ? edit.key and live.id=s.id;
  insert into atlas.shift_slots(id,kind,label,starts_at,ends_at,status,assignee_person_id,offered_by_person_id,note,created_by_person_id)
    select s.id,s.kind,s.label,s.starts_at,s.ends_at,s.status,s.assignee_person_id,s.offered_by_person_id,s.note,d.owner_id
    from jsonb_each(d.edits) edit cross join lateral jsonb_populate_record(null::atlas.shift_slots,edit.value) s
    where not d.baseline ? edit.key and not edit.value ? 'removed';

  for e in select value from jsonb_each(d.edits) loop
    perform atlas.fn_shift_close_coverage_offers((e->>'id')::uuid);
    if not e ? 'removed' and e->>'status' in ('open','offered') then
      perform atlas.fn_shift_notify_available((e->>'id')::uuid);
    end if;
  end loop;
  perform atlas.fn_calendar_schedule_notices(d,exists(select from atlas.calendar_batch_requests b
    where b.draft_id=d.id and b.after_edits is not null and not b.undone));
  update atlas.calendar_week_drafts w set published_at=clock_timestamp() where w.id=d.id;
  delete from atlas.calendar_batch_requests b where b.draft_id=d.id;
  return d.id;
end $$;

revoke all on function atlas.fn_calendar_batch_week_stamp(text,text),
  atlas.fn_calendar_batch_weeks(atlas.calendar_week_drafts,jsonb),atlas.fn_calendar_batch_weeks_stale(jsonb,text),
  atlas.fn_calendar_batch_inverse(atlas.calendar_week_drafts,atlas.calendar_batch_requests),
  atlas.fn_calendar_schedule_notices(atlas.calendar_week_drafts,boolean),
  atlas.fn_calendar_week_edit(uuid,integer,text,uuid,jsonb),
  atlas.fn_calendar_batch(uuid,integer,jsonb,boolean),atlas.fn_calendar_batch_undo(uuid,integer)
  from public,anon,authenticated,service_role;
grant execute on function atlas.fn_calendar_week_edit(uuid,integer,text,uuid,jsonb),
  atlas.fn_calendar_batch(uuid,integer,jsonb,boolean),atlas.fn_calendar_batch_undo(uuid,integer) to authenticated;
notify pgrst,'reload schema';

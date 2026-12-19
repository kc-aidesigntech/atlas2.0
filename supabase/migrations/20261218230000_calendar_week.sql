-- Week drafts use a scheduler's local Sunday and the following local Sunday.
alter table atlas.shift_slots add column if not exists cancelled_at timestamptz;

-- Reports and attendance still join the underlying slot, including its original holder.
create view atlas.v_calendar_live_slots with (security_invoker = true) as
select * from atlas.shift_slots where cancelled_at is null with local check option;
revoke all on atlas.v_calendar_live_slots from public, anon, authenticated, service_role;
create policy shift_slots_hide_cancelled on atlas.shift_slots as restrictive
  for select to authenticated using (cancelled_at is null);

-- Redirect only live slot reads/updates in the installed planner functions.
-- History joins, inserts, row types, and the installed claim/swap guards stay intact.
do $$
declare f regprocedure; def text;
begin
  foreach f in array array[
    'atlas.fn_shift_planner_load(timestamptz,timestamptz)'::regprocedure,
    'atlas.fn_shift_recompute_standing(uuid)'::regprocedure,
    'atlas.fn_shift_publish(uuid,text,text,timestamptz,timestamptz,text,uuid,uuid)'::regprocedure,
    'atlas.fn_shift_take(uuid)'::regprocedure, 'atlas.fn_shift_offer(uuid)'::regprocedure,
    'atlas.fn_shift_reclaim(uuid)'::regprocedure, 'atlas.fn_shift_swap_propose(uuid,uuid)'::regprocedure,
    'atlas.fn_shift_swap_respond(uuid,boolean)'::regprocedure, 'atlas.fn_shift_save_report(uuid,text,jsonb)'::regprocedure,
    'atlas.fn_shift_log_attendance(uuid,uuid,text,text)'::regprocedure
  ] loop
    def := pg_get_functiondef(f);
    def := regexp_replace(def, '\m(from|update) atlas\.shift_slots\M', '\1 atlas.v_calendar_live_slots', 'gi');
    if f in ('atlas.fn_shift_save_report(uuid,text,jsonb)'::regprocedure,'atlas.fn_shift_log_attendance(uuid,uuid,text,text)'::regprocedure) then
      -- Publication cannot cross the holder check and the subsequent report or attendance insert.
      def := replace(def,'from atlas.v_calendar_live_slots where id = target_slot_id;',
                         'from atlas.v_calendar_live_slots where id = target_slot_id for share;');
    end if;
    execute def;
  end loop;
end $$;

alter table atlas.staff_notices drop constraint staff_notices_kind_check;
alter table atlas.staff_notices add constraint staff_notices_kind_check check
  (kind in ('shift_available','shift_swap','designation_offer','secondment_offer','shift_changed'));

create table atlas.calendar_week_drafts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references atlas.people(id) on delete cascade,
  week_of date not null check (extract(dow from week_of) = 0),
  zone text not null,
  range_start timestamptz not null,
  range_end timestamptz not null,
  baseline jsonb not null,
  edits jsonb not null default '{}',
  version integer not null default 0,
  published_at timestamptz
);
create unique index calendar_week_person_open on atlas.calendar_week_drafts(owner_id,week_of,zone)
  where published_at is null;
alter table atlas.calendar_week_drafts enable row level security;
revoke all on atlas.calendar_week_drafts from public, anon, authenticated, service_role;

create function atlas.fn_calendar_scheduler() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := atlas.fn_shift_require_caller();
begin
  if atlas.fn_has_permission('supervision.give') is not true then
    raise exception 'Scheduling permission required' using errcode = '42501';
  end if;
  return me;
end $$;

-- A repeated midnight starts at its first occurrence, as in the browser's local Date constructor.
create function atlas.fn_calendar_week_midnight(local_date date, zone text) returns timestamptz
language sql stable set search_path = '' as $$
  with candidates as (
    select local_date::timestamp at time zone zone as regular,
      ((local_date-1)::timestamp at time zone zone) + interval '24 hours' as prior_offset
  )
  select case when prior_offset < regular and (prior_offset at time zone zone)=local_date::timestamp
    then prior_offset else regular end from candidates
$$;

create function atlas.fn_calendar_week_baseline(lo timestamptz, hi timestamptz) returns jsonb
language sql stable set search_path = '' set timezone = 'UTC' as $$
  select coalesce(jsonb_object_agg(s.id, to_jsonb(s) || jsonb_build_object('row_version',s.xmin::text)), '{}')
  from atlas.shift_slots s where s.cancelled_at is null and s.starts_at < hi and s.ends_at > lo
$$;

create function atlas.fn_calendar_week_rows(d atlas.calendar_week_drafts)
returns setof jsonb language sql stable set search_path = '' as $$
  with projected as materialized (
    select e.key, e.value, s.* from jsonb_each(d.baseline || d.edits) e
    cross join lateral jsonb_populate_record(null::atlas.shift_slots, e.value) s
  )
  select p.value || jsonb_build_object(
    'assignee_name', person.display_name,
    'change', case when not d.edits ? p.key then null when p.value ? 'removed' then 'cancel'
                   when d.baseline ? p.key then 'revise' else 'new' end,
    'conflicts', case when p.assignee_person_id is null or p.value ? 'removed' or p.completed_at is not null
      then '[]'::jsonb else to_jsonb(array_remove(array[
        case when atlas.fn_shift_person_unavailable(p.assignee_person_id,p.starts_at,p.ends_at) then 'Unavailable' end,
        case when exists(select from projected q where q.id <> p.id and q.completed_at is null and not q.value ? 'removed'
          and q.assignee_person_id = p.assignee_person_id and q.starts_at < p.ends_at and q.ends_at > p.starts_at)
          or exists(select from atlas.shift_slots x where not d.baseline ? x.id::text and x.cancelled_at is null and x.completed_at is null
            and x.assignee_person_id = p.assignee_person_id and x.starts_at < p.ends_at and x.ends_at > p.starts_at)
          then 'Overlapping shift' end,
        case when not case when p.assignee_person_id = atlas.fn_current_person_id()
              then atlas.fn_has_permission(atlas.fn_shift_permission_for_kind(p.kind))
              else atlas.fn_person_has_permission(p.assignee_person_id,atlas.fn_shift_permission_for_kind(p.kind)) end
          or atlas.fn_shift_standing_status(p.assignee_person_id) = 'separation_recommended'
          or (atlas.fn_shift_standing_status(p.assignee_person_id) = 'schedule_removed'
            and p.sourced_by_person_id is distinct from p.assignee_person_id)
          then 'Not eligible for this assignment' end
      ],null)) end
  ) from projected p left join atlas.people person on person.id = p.assignee_person_id order by p.starts_at,p.id
$$;

create function atlas.fn_calendar_week_board(d atlas.calendar_week_drafts) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id',d.id,'version',d.version,'range_start',d.range_start,'range_end',d.range_end,
    'stale',d.baseline <> atlas.fn_calendar_week_baseline(d.range_start,d.range_end),
    'rows',coalesce((select jsonb_agg(r) from atlas.fn_calendar_week_rows(d) r),'[]'::jsonb),
    'busy',coalesce((select jsonb_agg(to_jsonb(b)) from atlas.fn_calendar_busy(d.range_start,d.range_end) b),'[]'::jsonb)
  )
$$;

create function atlas.fn_calendar_week_open(week_of date, zone text) returns jsonb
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
    select * into d from atlas.calendar_week_drafts w where w.owner_id = me and w.week_of = fn_calendar_week_open.week_of
      and w.zone = fn_calendar_week_open.zone and w.published_at is null for update;
    if found then exit; end if;
    insert into atlas.calendar_week_drafts(owner_id,week_of,zone,range_start,range_end,baseline)
      values(me,week_of,zone,lo,hi,atlas.fn_calendar_week_baseline(lo,hi))
      on conflict do nothing returning * into d;
    if found then exit; end if;
  end loop;
  -- An untouched draft follows the published roster when the board is reopened.
  if d.edits = '{}' then
    snapshot := atlas.fn_calendar_week_baseline(lo,hi);
    if snapshot <> d.baseline then
      update atlas.calendar_week_drafts w set baseline=snapshot, version=w.version+1 where w.id=d.id returning w.* into d;
    end if;
  end if;
  return atlas.fn_calendar_week_board(d);
end $$;

create function atlas.fn_calendar_week_lock(draft_id uuid, expected_version integer) returns atlas.calendar_week_drafts
language plpgsql set search_path = '' as $$
declare d atlas.calendar_week_drafts; me uuid := atlas.fn_calendar_scheduler();
begin
  select * into d from atlas.calendar_week_drafts w where w.id=draft_id and w.owner_id=me for update;
  if not found then raise exception 'Private draft not found' using errcode='42501'; end if;
  if expected_version is distinct from d.version then
    raise exception 'Draft changed in another window. Reload the saved draft.' using errcode='40001';
  end if;
  return d;
end $$;

create function atlas.fn_calendar_week_edit(draft_id uuid, expected_version integer, operation text,
  slot_id uuid default null, fields jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' set timezone = 'UTC' as $$
declare
  d atlas.calendar_week_drafts := atlas.fn_calendar_week_lock(draft_id,expected_version);
  k text := slot_id::text;
  original jsonb := d.baseline -> k;
  entry jsonb;
  hi timestamptz;
  lo timestamptz;
  holder uuid;
  label text;
  snapshot jsonb := atlas.fn_calendar_week_baseline(d.range_start,d.range_end);
begin
  if d.published_at is not null then raise exception 'Week already published. Reload the board.' using errcode='40001'; end if;
  if operation = 'reset' then
    d.baseline := snapshot;
    d.edits := '{}';
  else
    if d.baseline <> snapshot then raise exception 'Published roster changed. Reload and restart from the published week.' using errcode='40001'; end if;
    if slot_id is null then raise exception 'Shift identifier required' using errcode='22023'; end if;
    if original->>'completed_at' is not null or (original->>'starts_at')::timestamptz < d.range_start then
      raise exception 'Completed shifts and carry-in shifts cannot be edited in this week.' using errcode='22023';
    end if;
    if operation = 'undo' or (operation='cancel' and original is null) then
      d.edits := d.edits - k;
    elsif operation = 'cancel' then
      d.edits := jsonb_set(d.edits,array[k],original || '{"removed":true}');
    elsif operation in ('save','preview') then
      lo := (fields->>'starts_at')::timestamptz;
      hi := (fields->>'ends_at')::timestamptz;
      label := nullif(btrim(fields->>'label'),'');
      holder := (fields->>'assignee_person_id')::uuid;
      if lo is null or hi is null or not isfinite(hi) or hi <= lo or lo < d.range_start or lo >= d.range_end or
        label is null or coalesce(fields->>'kind','') not in ('respite','warmline') then
        raise exception 'A labelled shift must start in this week and end after its start.' using errcode='22023';
      end if;
      if holder is not null and not exists(select from atlas.people where id=holder) then
        raise exception 'Staff member not found' using errcode='22023';
      end if;
      if original is null and exists(select from atlas.shift_slots where id=slot_id) then
        raise exception 'That shift is not in this week.' using errcode='22023';
      end if;
      entry := coalesce(original,'{"completed_at":null,"sourced_by_person_id":null,"note":null}') ||
        jsonb_build_object('id',slot_id,'kind',fields->>'kind','label',label,
        'starts_at',lo,'ends_at',hi,'assignee_person_id',holder,
        'status',case when holder is null then 'open' when original->>'assignee_person_id'=holder::text
           and original->>'status'='offered' then 'offered' else 'covered' end,
        'offered_by_person_id',case when original->>'assignee_person_id'=holder::text and original->>'status'='offered' then holder end);
      if entry = original then d.edits := d.edits-k;
      else d.edits := jsonb_set(d.edits,array[k],entry); end if;
    else raise exception 'Unknown draft operation' using errcode='22023';
    end if;
  end if;
  if operation <> 'preview' then
    update atlas.calendar_week_drafts w set edits=d.edits,baseline=d.baseline,version=w.version+1 where w.id=d.id returning w.* into d;
  end if;
  return atlas.fn_calendar_week_board(d);
end $$;

create function atlas.fn_calendar_week_publish(draft_id uuid, expected_version integer) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  d atlas.calendar_week_drafts := atlas.fn_calendar_week_lock(draft_id,expected_version);
  e jsonb;
  s atlas.shift_slots;
  old_holder uuid;
  recipient uuid;
begin
  if d.published_at is not null then return d.id; end if;
  if d.edits='{}' then raise exception 'No draft changes to publish' using errcode='22023'; end if;
  -- Row locks alone miss brand-new shifts. This short lock also excludes claims and swaps that already selected a slot for update.
  begin
    lock table atlas.shift_slots, atlas.shift_swaps, atlas.staff_notices in exclusive mode nowait;
  exception when lock_not_available then raise exception 'Roster is being updated. Retry publish.' using errcode='55P03';
  end;
  if d.baseline <> atlas.fn_calendar_week_baseline(d.range_start,d.range_end) then
    raise exception 'Published roster changed. Restart from the published week.' using errcode='40001';
  end if;
  -- Availability and standing writers serialize on the same person through commit.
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
  update atlas.shift_slots live set cancelled_at=clock_timestamp()
    from jsonb_each(d.edits) edit where live.id=edit.key::uuid and edit.value ? 'removed';

  for e in select value from jsonb_each(d.edits) order by key loop
    s := jsonb_populate_record(null::atlas.shift_slots,e);
    if not e ? 'removed' then
      if s.assignee_person_id is not null then
        perform atlas.fn_shift_assert_can_hold(s.assignee_person_id,s.kind,s.starts_at,s.ends_at,s.sourced_by_person_id);
      end if;
      if d.baseline ? s.id::text then
        update atlas.shift_slots set kind=s.kind,label=s.label,starts_at=s.starts_at,ends_at=s.ends_at,status=s.status,
          assignee_person_id=s.assignee_person_id,offered_by_person_id=s.offered_by_person_id where id=s.id;
      else
        insert into atlas.shift_slots(id,kind,label,starts_at,ends_at,status,assignee_person_id,created_by_person_id)
          values(s.id,s.kind,s.label,s.starts_at,s.ends_at,s.status,s.assignee_person_id,d.owner_id);
      end if;
    end if;
  end loop;

  for e in select value from jsonb_each(d.edits) loop
    s := jsonb_populate_record(null::atlas.shift_slots,e);
    old_holder := (d.baseline->s.id::text->>'assignee_person_id')::uuid;
    perform atlas.fn_shift_close_coverage_offers(s.id);
    if not e ? 'removed' and s.status in ('open','offered') then perform atlas.fn_shift_notify_available(s.id); end if;
    for recipient in select old_holder where old_holder is not null
      union select s.assignee_person_id where s.assignee_person_id is not null and not e ? 'removed'
    loop
      insert into atlas.staff_notices(recipient_person_id,kind,subject_id,title,body,payload,created_by_person_id)
        values(recipient,'shift_changed',s.id,case when e ? 'removed' then 'Shift cancelled'
          when recipient is distinct from s.assignee_person_id then 'Shift no longer assigned to you'
          when recipient is distinct from old_holder then 'Shift assigned to you' else 'Your shift was revised' end,
          s.label,jsonb_build_object('starts_at',s.starts_at,'ends_at',s.ends_at),d.owner_id);
    end loop;
  end loop;
  update atlas.calendar_week_drafts set published_at=clock_timestamp() where id=d.id;
  return d.id;
end $$;

revoke all on function atlas.fn_calendar_scheduler(), atlas.fn_calendar_week_midnight(date,text),atlas.fn_calendar_week_baseline(timestamptz,timestamptz),
  atlas.fn_calendar_week_rows(atlas.calendar_week_drafts), atlas.fn_calendar_week_board(atlas.calendar_week_drafts),
  atlas.fn_calendar_week_lock(uuid,integer), atlas.fn_calendar_week_open(date,text),
  atlas.fn_calendar_week_edit(uuid,integer,text,uuid,jsonb), atlas.fn_calendar_week_publish(uuid,integer)
  from public,anon,authenticated,service_role;
grant execute on function atlas.fn_calendar_week_open(date,text),atlas.fn_calendar_week_edit(uuid,integer,text,uuid,jsonb),
  atlas.fn_calendar_week_publish(uuid,integer) to authenticated;
notify pgrst,'reload schema';

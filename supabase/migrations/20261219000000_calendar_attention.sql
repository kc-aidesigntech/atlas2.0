create table atlas.calendar_time_off (
  id uuid primary key,
  person_id uuid not null references atlas.people(id) on delete cascade,
  first_day date not null,
  last_day date not null check (last_day >= first_day),
  zone text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at > starts_at),
  private_note text,
  status text not null default 'pending' check (status in ('pending','approved','denied')),
  requested_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references atlas.people(id) on delete set null,
  check ((status = 'pending') = (decided_at is null))
);
create index calendar_time_off_owner on atlas.calendar_time_off(person_id, requested_at desc);
create index calendar_time_off_approved on atlas.calendar_time_off(person_id, starts_at, ends_at) where status='approved';
create table atlas.calendar_availability_changes (
  person_id uuid primary key references atlas.people(id) on delete cascade,
  version bigint not null default 1,
  changed_at timestamptz not null default clock_timestamp(),
  reviewed boolean not null default false
);
alter table atlas.calendar_time_off enable row level security;
alter table atlas.calendar_availability_changes enable row level security;
revoke all on atlas.calendar_time_off, atlas.calendar_availability_changes from public, anon, authenticated, service_role;

alter table atlas.staff_notices drop constraint staff_notices_kind_check;
alter table atlas.staff_notices add constraint staff_notices_kind_check check (kind in
  ('shift_available','shift_swap','designation_offer','secondment_offer','shift_changed','time_off_decision'));
create unique index calendar_decision_recipient on atlas.staff_notices(recipient_person_id,subject_id) where kind='time_off_decision';

-- Existing constraints enter the attention list only when a published shift still overlaps.
insert into atlas.calendar_availability_changes(person_id, reviewed)
select person_id, true from atlas.calendar_availability_sets
union select person_id, true from atlas.shift_unavailability;

create function atlas.fn_calendar_record_availability_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare owner_id uuid := case when tg_op='DELETE' then old.person_id else new.person_id end;
begin
  insert into atlas.calendar_availability_changes as c(person_id)
  select id from atlas.people where id=owner_id
  on conflict (person_id) do update set version=c.version+1, changed_at=excluded.changed_at, reviewed=false;
  return null;
end $$;
create trigger calendar_attention_set after insert or update or delete on atlas.calendar_availability_sets
for each row execute function atlas.fn_calendar_record_availability_change();
-- On legacy writes, calendar_lock_legacy_window takes the person lock before this trigger updates attention.
create trigger calendar_track_one_off after insert or update or delete on atlas.shift_unavailability
for each row execute function atlas.fn_calendar_record_availability_change();

-- Saved blocks and proposed blocks use the same local-clock occurrence calculation.
create function atlas.fn_calendar_block_windows(
  first_day date, start_minute int, end_minute int, zone text, weekly boolean, until_day date,
  lo timestamptz, hi timestamptz
) returns table(starts_at timestamptz, ends_at timestamptz)
language sql stable set search_path = '' as $$
  with bounds as (
    select greatest(0, ((lo at time zone zone)::date - 1 - first_day + 6) / 7) as first_week,
      least(coalesce(until_day, 'infinity'::date), (hi at time zone zone)::date) as last_day
  )
  select w.starts_at, w.ends_at from bounds
  cross join lateral generate_series(bounds.first_week, case when bounds.last_day < first_day then -1
    when weekly then (bounds.last_day - first_day)/7 else 0 end) n
  cross join lateral (select (first_day + 7*n)::timestamp as midnight) d
  cross join lateral (select
    atlas.fn_calendar_local_instant(d.midnight + start_minute * interval '1 minute', zone) as starts_at,
    atlas.fn_calendar_local_instant(d.midnight + end_minute * interval '1 minute', zone) as ends_at) w
  where w.ends_at > w.starts_at and w.starts_at < hi and w.ends_at > lo
$$;
create or replace function atlas.fn_calendar_pattern_windows(target uuid, lo timestamptz, hi timestamptz)
returns table(person_id uuid, starts_at timestamptz, ends_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select s.person_id,w.starts_at,w.ends_at from atlas.calendar_availability_sets s
  join atlas.calendar_availability_blocks b on b.set_id=s.id
  cross join lateral atlas.fn_calendar_block_windows(b.local_date,b.start_minute,b.end_minute,
    s.zone,s.weekly,s.until_date,lo,hi) w where s.person_id=target
$$;
create function atlas.fn_calendar_constraint_windows(target uuid, lo timestamptz, hi timestamptz)
returns table(source text, starts_at timestamptz, ends_at timestamptz)
language sql stable set search_path = '' as $$
  select 'one_off',u.starts_at,u.ends_at from atlas.shift_unavailability u
    where u.person_id=target and u.starts_at<hi and u.ends_at>lo
  union all select 'pattern',p.starts_at,p.ends_at from atlas.fn_calendar_pattern_windows(target,lo,hi) p
  union all select 'time_off',t.starts_at,t.ends_at from atlas.calendar_time_off t
    where t.person_id=target and t.status='approved' and t.starts_at<hi and t.ends_at>lo
$$;
create or replace function atlas.fn_shift_person_unavailable(
  target_person_id uuid, window_starts timestamptz, window_ends timestamptz
) returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select from atlas.fn_calendar_constraint_windows(target_person_id,window_starts,window_ends))
$$;
create or replace function atlas.fn_calendar_busy(range_start timestamptz, range_end timestamptz)
returns table(person_id uuid, starts_at timestamptz, ends_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := atlas.fn_shift_require_caller(); supervise boolean := atlas.fn_has_permission('supervision.give');
begin
  perform atlas.fn_calendar_check_range(range_start,range_end);
  return query with owners as (
    select s.person_id from atlas.calendar_availability_sets s
    union select u.person_id from atlas.shift_unavailability u where u.starts_at<range_end and u.ends_at>range_start
    union select t.person_id from atlas.calendar_time_off t where t.status='approved' and t.starts_at<range_end and t.ends_at>range_start
  ), roster as materialized (
    select o.person_id from owners o where o.person_id=me or (supervise and (
      atlas.fn_person_has_permission(o.person_id,'respite_shifts.take')
      or atlas.fn_person_has_permission(o.person_id,'warmline_agent.access')
      or exists(select from atlas.shift_slots s where s.assignee_person_id=o.person_id
        and s.cancelled_at is null and s.completed_at is null and s.starts_at<range_end and s.ends_at>range_start)
    ))
  )
  select distinct r.person_id,w.starts_at,w.ends_at from roster r
    cross join lateral atlas.fn_calendar_constraint_windows(r.person_id,range_start,range_end) w order by 1,2,3;
end $$;
create or replace function atlas.fn_calendar_planner_load(range_start timestamptz, range_end timestamptz)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid := atlas.fn_shift_require_caller();
begin
  perform atlas.fn_calendar_check_range(range_start,range_end);
  return atlas.fn_shift_planner_load(range_start,range_end) || jsonb_build_object(
    'busy_windows',coalesce((select jsonb_agg(distinct jsonb_build_object('starts_at',w.starts_at,'ends_at',w.ends_at))
      from atlas.fn_calendar_constraint_windows(me,range_start,range_end) w where w.source<>'one_off'),'[]'::jsonb),
    'assignment_conflicts',coalesce((select jsonb_agg(to_jsonb(c)) from atlas.fn_calendar_assignment_conflicts(range_start,range_end) c),'[]'::jsonb)
  );
end $$;

create function atlas.fn_calendar_dated_window(first_day date, last_day date, zone text)
returns table(lo timestamptz, hi timestamptz)
language plpgsql stable set search_path = '' as $$
begin
  if first_day is null or last_day is null or not isfinite(first_day) or not isfinite(last_day) or first_day>last_day then
    raise exception 'Choose a start date and an inclusive end date on or after it.' using errcode='22023';
  end if;
  if not exists(select from pg_timezone_names t where t.name=zone) then
    raise exception 'Choose a recognized time zone.' using errcode='22023';
  end if;
  lo := least(atlas.fn_calendar_week_midnight(first_day,zone),atlas.fn_calendar_local_instant(first_day::timestamp,zone));
  hi := least(atlas.fn_calendar_week_midnight(last_day+1,zone),atlas.fn_calendar_local_instant((last_day+1)::timestamp,zone));
  perform atlas.fn_calendar_check_range(lo,hi);
  return next;
end $$;

create function atlas.fn_calendar_preview_availability(
  set_zone text, repeats_weekly boolean, until_date date, blocks jsonb, first_day date, last_day date
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid := atlas.fn_shift_require_caller(); bounds record;
begin
  select * into strict bounds from atlas.fn_calendar_dated_window(first_day,last_day,set_zone);
  if jsonb_typeof(blocks) is distinct from 'array' or repeats_weekly is null then
    raise exception 'Choose valid time blocks and a repeat setting.' using errcode='22023';
  end if;
  if (until_date is not null and (not repeats_weekly or not isfinite(until_date))) or exists(
    select from jsonb_to_recordset(blocks) b(local_date date,start_minute int,end_minute int,all_day boolean)
    where b.local_date is null or not isfinite(b.local_date) or b.local_date>until_date
      or b.start_minute is null or b.start_minute not between 0 and 1439 or b.end_minute is null
      or b.end_minute<=b.start_minute or b.end_minute>b.start_minute+1440
      or b.all_day is null or (b.all_day and (b.start_minute<>0 or b.end_minute<>1440))
  ) then raise exception 'Check block dates, times and final repeat date.' using errcode='22023'; end if;
  return (with proposed as materialized (
    select * from jsonb_to_recordset(blocks) b(local_date date,start_minute int,end_minute int)
  )
  select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'label',s.label,'startsAt',s.starts_at,'endsAt',s.ends_at)
    order by s.starts_at,s.id),'[]'::jsonb) from atlas.shift_slots s
  where s.assignee_person_id=me and s.completed_at is null and s.cancelled_at is null
    and s.starts_at<bounds.hi and s.ends_at>bounds.lo and exists(
      select from proposed b cross join lateral atlas.fn_calendar_block_windows(b.local_date,b.start_minute,b.end_minute,
        set_zone,repeats_weekly,until_date,greatest(bounds.lo,s.starts_at),least(bounds.hi,s.ends_at)) w
    ));
end $$;

create function atlas.fn_calendar_request_time_off(
  request_id uuid, first_day date, last_day date, zone text, private_note text default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare me uuid := atlas.fn_shift_require_caller(); bounds record; saved uuid;
begin
  select * into strict bounds from atlas.fn_calendar_dated_window(first_day,last_day,zone);
  insert into atlas.calendar_time_off(id,person_id,first_day,last_day,zone,starts_at,ends_at,private_note)
    values(request_id,me,first_day,last_day,zone,bounds.lo,bounds.hi,nullif(btrim(private_note),''))
    on conflict (id) do nothing returning id into saved;
  if saved is null and not exists(select from atlas.calendar_time_off t where t.id=request_id and t.person_id=me
    and (t.first_day,t.last_day,t.zone,t.private_note) is not distinct from
      (fn_calendar_request_time_off.first_day,fn_calendar_request_time_off.last_day,fn_calendar_request_time_off.zone,
        nullif(btrim(fn_calendar_request_time_off.private_note),''))) then
    raise exception 'Request changed. Reload your time-off requests.' using errcode='40001';
  end if;
  return request_id;
end $$;
create function atlas.fn_calendar_decide_time_off(request_id uuid, approve boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare reviewer uuid := atlas.fn_calendar_scheduler(); t atlas.calendar_time_off;
  decision text := case when approve then 'approved' else 'denied' end;
begin
  if approve is null then raise exception 'Choose approve or deny.' using errcode='22023'; end if;
  select * into strict t from atlas.calendar_time_off where id=request_id for update;
  if t.status=decision then return t.id; end if;
  if t.status<>'pending' then raise exception 'This request was already %. Reload the queue.',t.status using errcode='40001'; end if;
  if approve then perform atlas.fn_calendar_lock_person(t.person_id); end if;
  update atlas.calendar_time_off set status=decision,decided_at=clock_timestamp(),decided_by=reviewer where id=t.id;
  insert into atlas.staff_notices(recipient_person_id,kind,subject_id,title,body,payload,created_by_person_id)
    values(t.person_id,'time_off_decision',t.id,'Time off '||decision,
      concat(t.first_day,' through ',t.last_day,' (',t.zone,'). ',
        case when approve then 'Published shifts remain assigned until coverage changes.' else 'Your schedule is unchanged.' end),
      jsonb_build_object('status',decision,'from',t.first_day,'through',t.last_day,'zone',t.zone),reviewer);
  return t.id;
end $$;

-- Date bounds select shifts for a leave request; absent bounds select live ordinary unavailability conflicts.
create function atlas.fn_calendar_attention_shifts(owner_id uuid, lo timestamptz, hi timestamptz)
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'label',s.label,'startsAt',s.starts_at,'endsAt',s.ends_at)
    order by s.starts_at,s.id),'[]'::jsonb)
  from atlas.shift_slots s where s.assignee_person_id=owner_id and s.completed_at is null and s.cancelled_at is null
    and s.ends_at>now() and case when lo is not null then s.starts_at<hi and s.ends_at>lo
      else exists(select from atlas.fn_calendar_constraint_windows(owner_id,s.starts_at,s.ends_at) w where w.source<>'time_off') end
$$;
create function atlas.fn_calendar_my_time_off()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid := atlas.fn_shift_require_caller();
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('id',t.id,'from',t.first_day,'through',t.last_day,'zone',t.zone,
    'status',t.status,'privateNote',t.private_note,'decidedAt',t.decided_at,'unreadNoticeId',n.id,
    'shifts',case when t.status='denied' then '[]'::jsonb else atlas.fn_calendar_attention_shifts(me,t.starts_at,t.ends_at) end)
    order by t.requested_at desc,t.id),'[]'::jsonb)
    from atlas.calendar_time_off t left join atlas.staff_notices n on n.recipient_person_id=me and n.subject_id=t.id
      and n.kind='time_off_decision' and n.read_at is null where t.person_id=me);
end $$;
create function atlas.fn_calendar_team_attention()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform atlas.fn_calendar_scheduler();
  return jsonb_build_object('availability',(
    with queue as materialized (
      select c.*,p.display_name,atlas.fn_calendar_attention_shifts(c.person_id,null,null) as shifts
      from atlas.calendar_availability_changes c join atlas.people p on c.person_id=p.id
    )
    select coalesce(jsonb_agg(jsonb_build_object('personId',person_id,'personName',display_name,'version',version,
      'changedAt',changed_at,'reviewed',reviewed,'shifts',shifts) order by changed_at desc,person_id),'[]'::jsonb)
    from queue where not reviewed or shifts<>'[]'::jsonb
  ),'timeOff',(
    with queue as materialized (
      select t.id,t.first_day,t.last_day,t.zone,t.status,t.requested_at,p.display_name,
        atlas.fn_calendar_attention_shifts(t.person_id,t.starts_at,t.ends_at) as shifts
      from atlas.calendar_time_off t join atlas.people p on t.person_id=p.id
      where t.status='pending' or (t.status='approved' and t.ends_at>now())
    )
    select coalesce(jsonb_agg(jsonb_build_object('id',id,'personName',display_name,'from',first_day,'through',last_day,
      'zone',zone,'status',status,'shifts',shifts) order by first_day,requested_at,id),'[]'::jsonb)
    from queue where status='pending' or shifts<>'[]'::jsonb
  ));
end $$;
create function atlas.fn_calendar_review_change(owner_id uuid, expected_version bigint)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform atlas.fn_calendar_scheduler();
  update atlas.calendar_availability_changes set reviewed=true where person_id=owner_id and version=expected_version;
  if not found then raise exception 'Availability changed again. Reload to review it.' using errcode='40001'; end if;
end $$;

revoke all on function atlas.fn_calendar_record_availability_change(),
  atlas.fn_calendar_block_windows(date,int,int,text,boolean,date,timestamptz,timestamptz),
  atlas.fn_calendar_constraint_windows(uuid,timestamptz,timestamptz), atlas.fn_calendar_dated_window(date,date,text),
  atlas.fn_calendar_attention_shifts(uuid,timestamptz,timestamptz),
  atlas.fn_calendar_preview_availability(text,boolean,date,jsonb,date,date), atlas.fn_calendar_request_time_off(uuid,date,date,text,text),
  atlas.fn_calendar_decide_time_off(uuid,boolean), atlas.fn_calendar_my_time_off(), atlas.fn_calendar_team_attention(),
  atlas.fn_calendar_review_change(uuid,bigint) from public,anon,authenticated,service_role;
grant execute on function atlas.fn_calendar_preview_availability(text,boolean,date,jsonb,date,date),
  atlas.fn_calendar_request_time_off(uuid,date,date,text,text), atlas.fn_calendar_decide_time_off(uuid,boolean),
  atlas.fn_calendar_my_time_off(), atlas.fn_calendar_team_attention(), atlas.fn_calendar_review_change(uuid,bigint) to authenticated;
notify pgrst,'reload schema';

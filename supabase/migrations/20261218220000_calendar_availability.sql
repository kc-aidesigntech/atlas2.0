-- A block's date and minute offsets are wall-clock values in its set's named zone.
create table atlas.calendar_availability_sets (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references atlas.people(id) on delete cascade,
  label text not null check (length(btrim(label)) > 0),
  zone text not null,
  weekly boolean not null,
  until_date date check (until_date is null or (weekly and isfinite(until_date)))
);
create index calendar_availability_owner on atlas.calendar_availability_sets(person_id);
create table atlas.calendar_availability_blocks (
  set_id uuid not null references atlas.calendar_availability_sets(id) on delete cascade,
  position integer not null,
  local_date date not null check (isfinite(local_date)),
  start_minute integer not null check (start_minute between 0 and 1439),
  end_minute integer not null check (end_minute > start_minute and end_minute <= start_minute + 1440),
  all_day boolean not null check (not all_day or (start_minute = 0 and end_minute = 1440)),
  primary key (set_id, position)
);

-- A concurrent assignment or availability write updates the same person's row.
create table atlas.calendar_person_locks (
  person_id uuid primary key references atlas.people(id) on delete cascade,
  revision bigint not null
);
alter table atlas.calendar_person_locks enable row level security;
alter table atlas.calendar_availability_sets enable row level security;
alter table atlas.calendar_availability_blocks enable row level security;
revoke all on atlas.calendar_person_locks, atlas.calendar_availability_sets,
  atlas.calendar_availability_blocks from public, anon, authenticated;

-- Legacy notes are private too; supervisors read only the redacted projection below.
drop policy shift_unavailability_select on atlas.shift_unavailability;
create policy shift_unavailability_select on atlas.shift_unavailability for select to authenticated
  using (person_id = (select atlas.fn_current_person_id()));

create function atlas.fn_calendar_lock_person(target uuid) returns void
language sql volatile security definer set search_path = '' as $$
  insert into atlas.calendar_person_locks as l (person_id, revision) values (target, 1)
  on conflict (person_id) do update set revision = l.revision + 1
$$;

create function atlas.fn_calendar_save_availability(
  target_id uuid, set_label text, set_zone text, repeats_weekly boolean, until_date date, blocks jsonb
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me uuid := atlas.fn_shift_require_caller();
  saved uuid;
begin
  if jsonb_typeof(blocks) is distinct from 'array' or jsonb_array_length(blocks) = 0 then
    raise exception 'Choose at least one block.' using errcode = '22023';
  end if;
  if not exists (select from pg_catalog.pg_timezone_names where name = set_zone) then
    raise exception 'Choose a recognized time zone, such as America/Los_Angeles.' using errcode = '22023';
  end if;
  if until_date is not null and (not repeats_weekly or exists (
    select from jsonb_to_recordset(blocks) b(local_date date) where b.local_date > until_date
  )) then
    raise exception 'The final repeat date must include each block’s first date.' using errcode = '22023';
  end if;
  perform atlas.fn_calendar_lock_person(me);
  if target_id is null then
    insert into atlas.calendar_availability_sets(person_id, label, zone, weekly, until_date)
    values (me, btrim(set_label), set_zone, repeats_weekly, until_date) returning id into saved;
  else
    update atlas.calendar_availability_sets s set label = btrim(set_label), zone = set_zone,
      weekly = repeats_weekly, until_date = fn_calendar_save_availability.until_date
    where s.id = target_id and s.person_id = me returning s.id into saved;
    if not found then raise exception 'Availability set not found.' using errcode = 'P0002'; end if;
    delete from atlas.calendar_availability_blocks where set_id = saved;
  end if;
  insert into atlas.calendar_availability_blocks(set_id, position, local_date, start_minute, end_minute, all_day)
  select saved, e.ord, b.local_date, b.start_minute, b.end_minute, b.all_day
  from jsonb_array_elements(blocks) with ordinality e(obj, ord)
  cross join lateral jsonb_to_record(e.obj) b(local_date date, start_minute integer, end_minute integer, all_day boolean);
  return saved;
end
$$;

create function atlas.fn_calendar_delete_availability(target_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := atlas.fn_shift_require_caller();
begin
  perform atlas.fn_calendar_lock_person(me);
  delete from atlas.calendar_availability_sets where id = target_id and person_id = me;
  if not found then raise exception 'Availability set not found.' using errcode = 'P0002'; end if;
end
$$;

create function atlas.fn_calendar_my_availability() returns table(
  id uuid, label text, zone text, weekly boolean, until_date date, blocks jsonb
) language sql stable security definer set search_path = '' as $$
  select s.id, s.label, s.zone, s.weekly, s.until_date,
    jsonb_agg(to_jsonb(b) - 'set_id' - 'position' order by b.position)
  from atlas.calendar_availability_sets s join atlas.calendar_availability_blocks b on b.set_id = s.id
  where s.person_id = (select atlas.fn_shift_require_caller())
  group by s.id order by s.label, s.id
$$;

-- A repeated clock time uses PostgreSQL's later instant. A skipped
-- clock time snaps to the transition, retaining any valid part of a block in the gap.
create function atlas.fn_calendar_local_instant(wall timestamp, zone text) returns timestamptz
language plpgsql stable strict set search_path = '' as $$
declare
  hi timestamptz := wall at time zone zone;
  gap interval := (hi at time zone zone) - wall;
  lo timestamptz;
  mid timestamptz;
begin
  if gap <= interval '0' then return hi; end if;
  lo := hi - gap;
  while hi - lo > interval '1 microsecond' loop
    mid := lo + (hi - lo) / 2;
    if (mid at time zone zone) >= wall then hi := mid; else lo := mid; end if;
  end loop;
  return hi;
end
$$;

-- Start at the first matching weekday near the query, not at the start of the series.
create function atlas.fn_calendar_pattern_windows(target uuid, lo timestamptz, hi timestamptz)
returns table(person_id uuid, starts_at timestamptz, ends_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select s.person_id, w.starts_at, w.ends_at
  from atlas.calendar_availability_sets s
  join atlas.calendar_availability_blocks b on b.set_id = s.id
  cross join lateral (
    select greatest(0, ((lo at time zone s.zone)::date - 1 - b.local_date + 6) / 7) as first_week,
      least(coalesce(s.until_date, 'infinity'::date), (hi at time zone s.zone)::date) as last_day
  ) bounds
  cross join lateral generate_series(bounds.first_week,
    case when bounds.last_day < b.local_date then -1
         when s.weekly then (bounds.last_day - b.local_date) / 7 else 0 end) n
  cross join lateral (select (b.local_date + 7 * n)::timestamp as midnight) d
  cross join lateral (select
    atlas.fn_calendar_local_instant(d.midnight + b.start_minute * interval '1 minute', s.zone) as starts_at,
    atlas.fn_calendar_local_instant(d.midnight + b.end_minute * interval '1 minute', s.zone) as ends_at) w
  where s.person_id = target and w.ends_at > w.starts_at and w.starts_at < hi and w.ends_at > lo
$$;

create or replace function atlas.fn_shift_person_unavailable(
  target_person_id uuid, window_starts timestamptz, window_ends timestamptz
) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select from atlas.shift_unavailability u where u.person_id = target_person_id
    and u.starts_at < window_ends and u.ends_at > window_starts)
    or exists (select from atlas.fn_calendar_pattern_windows(target_person_id, window_starts, window_ends))
$$;

create function atlas.fn_calendar_check_range(lo timestamptz, hi timestamptz) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if lo is null or hi is null or not isfinite(lo) or not isfinite(hi) or hi <= lo then
    raise exception 'Choose a finite, non-empty calendar range.' using errcode = '22023';
  end if;
end
$$;

create function atlas.fn_calendar_busy(range_start timestamptz, range_end timestamptz)
returns table(person_id uuid, starts_at timestamptz, ends_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := atlas.fn_shift_require_caller();
  supervise boolean := atlas.fn_has_permission('supervision.give');
begin
  perform atlas.fn_calendar_check_range(range_start, range_end);
  return query
    with owners as (
      select s.person_id from atlas.calendar_availability_sets s
      union select u.person_id from atlas.shift_unavailability u where u.starts_at < range_end and u.ends_at > range_start
    ), roster as materialized (
      select o.person_id from owners o where o.person_id = me or (supervise and (
        atlas.fn_person_has_permission(o.person_id, 'respite_shifts.take')
        or atlas.fn_person_has_permission(o.person_id, 'warmline_agent.access')
        or exists (select from atlas.shift_slots s where s.assignee_person_id = o.person_id and s.cancelled_at is null and s.completed_at is null
          and s.starts_at < range_end and s.ends_at > range_start)
      ))
    )
    select r.person_id, u.starts_at, u.ends_at from roster r join atlas.shift_unavailability u using (person_id)
    where u.starts_at < range_end and u.ends_at > range_start
    union
    select r.person_id, p.starts_at, p.ends_at from roster r
    cross join lateral atlas.fn_calendar_pattern_windows(r.person_id, range_start, range_end) p
    order by 1, 2, 3;
end
$$;

-- Editing a legacy one-off updates the original row in place, including its identifier.
create function atlas.fn_calendar_update_one_off(target_id uuid, window_starts timestamptz, window_ends timestamptz, window_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := atlas.fn_shift_require_caller();
begin
  perform atlas.fn_calendar_check_range(window_starts, window_ends);
  update atlas.shift_unavailability set starts_at = window_starts, ends_at = window_ends, note = nullif(btrim(window_note), '')
  where person_id = me and id = target_id;
  if not found then raise exception 'Unavailability not found.' using errcode = 'P0002'; end if;
end
$$;

create function atlas.fn_calendar_lock_written_person() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform atlas.fn_calendar_lock_person(new.person_id);
  return null;
end
$$;
create trigger calendar_lock_legacy_window after insert or update on atlas.shift_unavailability
for each row execute function atlas.fn_calendar_lock_written_person();
-- The attendance insert holds the same person lock before the planner recomputes standing and releases shifts.
create trigger calendar_lock_attendance after insert on atlas.shift_attendance
for each row execute function atlas.fn_calendar_lock_written_person();

create function atlas.fn_calendar_block_held_shifts(slot_ids uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := atlas.fn_shift_require_caller();
  slot atlas.shift_slots%rowtype;
  held integer := 0;
begin
  if coalesce(cardinality(slot_ids), 0) = 0 then raise exception 'Choose shifts to block.' using errcode = '22023'; end if;
  for slot in select * from atlas.shift_slots s where s.id = any(slot_ids) and s.assignee_person_id = me and s.cancelled_at is null
    and s.completed_at is null and s.ends_at > now() order by s.id for update loop
    held := held + 1;
    perform atlas.fn_calendar_lock_person(me);
    if not exists (select from atlas.shift_unavailability u where u.person_id = me
      and u.starts_at = slot.starts_at and u.ends_at = slot.ends_at) then
      insert into atlas.shift_unavailability(person_id, starts_at, ends_at, note)
      values (me, slot.starts_at, slot.ends_at, 'Not available for this shift');
    end if;
  end loop;
  if held <> cardinality(slot_ids) then raise exception 'Your upcoming shifts changed. Reload the planner.' using errcode = 'P0002'; end if;
end
$$;

create function atlas.fn_calendar_holder_overlap(holder uuid, lo timestamptz, hi timestamptz, except_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select from atlas.shift_slots s where s.assignee_person_id = holder
    and s.id is distinct from except_id and s.completed_at is null and s.cancelled_at is null and s.starts_at < hi and s.ends_at > lo)
$$;

create or replace function atlas.fn_shift_notify_available(target_slot_id uuid) returns void
language sql volatile security definer set search_path = '' as $$
  insert into atlas.staff_notices(recipient_person_id, kind, subject_id, title, body, payload, created_by_person_id)
  select h.person_id, 'shift_available', s.id, case when s.status = 'offered' then 'shift offered up' else 'shift available' end,
    s.label, jsonb_build_object('kind', s.kind, 'starts_at', s.starts_at, 'ends_at', s.ends_at), atlas.fn_current_person_id()
  from atlas.shift_slots s
  cross join lateral (select atlas.fn_shift_permission_for_kind(s.kind) as permission) k
  cross join lateral atlas.fn_shift_permission_holders(k.permission) h
  where s.id = target_slot_id and s.completed_at is null and s.cancelled_at is null and s.status in ('open', 'offered')
    and h.person_id is distinct from s.assignee_person_id and atlas.fn_person_has_permission(h.person_id, k.permission)
    and atlas.fn_shift_standing_status(h.person_id) = 'clear'
    and not atlas.fn_shift_person_unavailable(h.person_id, s.starts_at, s.ends_at)
    and not atlas.fn_calendar_holder_overlap(h.person_id, s.starts_at, s.ends_at, s.id)
    and not exists (select from atlas.staff_notices n where n.recipient_person_id = h.person_id
      and n.kind = 'shift_available' and n.subject_id = s.id and n.read_at is null)
$$;

-- Deferred events read the final slot, so a valid two-row exchange never checks a transient holder.
create function atlas.fn_calendar_validate_slot() returns trigger
language plpgsql security definer set search_path = '' as $$
declare s atlas.shift_slots%rowtype;
begin
  select * into s from atlas.shift_slots where id = new.id;
  if not found or s.assignee_person_id is null or s.completed_at is not null or s.cancelled_at is not null then return null; end if;
  perform atlas.fn_calendar_lock_person(s.assignee_person_id);
  perform atlas.fn_shift_assert_can_hold(s.assignee_person_id, s.kind, s.starts_at, s.ends_at, s.sourced_by_person_id);
  if atlas.fn_calendar_holder_overlap(s.assignee_person_id, s.starts_at, s.ends_at, s.id) then
    raise exception 'This person already holds an overlapping shift.' using errcode = '23P01';
  end if;
  return null;
end
$$;
create constraint trigger calendar_check_new_assignment after insert on atlas.shift_slots
deferrable initially deferred for each row when (new.assignee_person_id is not null and new.completed_at is null and new.cancelled_at is null)
execute function atlas.fn_calendar_validate_slot();
create constraint trigger calendar_check_changed_assignment after update on atlas.shift_slots
deferrable initially deferred for each row when (new.assignee_person_id is not null and new.completed_at is null and new.cancelled_at is null and
  (old.assignee_person_id, old.starts_at, old.ends_at, old.kind, old.sourced_by_person_id, old.completed_at, old.cancelled_at)
  is distinct from
  (new.assignee_person_id, new.starts_at, new.ends_at, new.kind, new.sourced_by_person_id, new.completed_at, new.cancelled_at))
execute function atlas.fn_calendar_validate_slot();

create function atlas.fn_calendar_assignment_conflicts(range_start timestamptz, range_end timestamptz)
returns table(slot_id uuid, reason text)
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := atlas.fn_shift_require_caller();
  supervise boolean := atlas.fn_has_permission('supervision.give');
begin
  perform atlas.fn_calendar_check_range(range_start, range_end);
  return query
  select s.id, reasons.reason from atlas.shift_slots s
  cross join lateral (select atlas.fn_shift_standing_status(s.assignee_person_id) as status) st
  cross join lateral (values
    ('unavailable', atlas.fn_shift_person_unavailable(s.assignee_person_id, s.starts_at, s.ends_at)),
    ('overlap', atlas.fn_calendar_holder_overlap(s.assignee_person_id, s.starts_at, s.ends_at, s.id)),
    ('standing', st.status = 'separation_recommended' or (st.status = 'schedule_removed'
       and s.sourced_by_person_id is distinct from s.assignee_person_id)),
    ('ineligible', not case when s.assignee_person_id = me then atlas.fn_has_permission(atlas.fn_shift_permission_for_kind(s.kind))
      else atlas.fn_person_has_permission(s.assignee_person_id, atlas.fn_shift_permission_for_kind(s.kind)) end)
  ) reasons(reason, conflict)
  where s.assignee_person_id is not null and s.completed_at is null and s.cancelled_at is null and s.starts_at < range_end and s.ends_at > range_start
    and (s.assignee_person_id = me or supervise) and reasons.conflict;
end
$$;

-- The original board keeps its legacy editable rows. Calendar-aware clients consume the extra keys.
create function atlas.fn_calendar_planner_load(range_start timestamptz, range_end timestamptz)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid := atlas.fn_shift_require_caller();
begin
  perform atlas.fn_calendar_check_range(range_start, range_end);
  return atlas.fn_shift_planner_load(range_start, range_end) || jsonb_build_object(
    'busy_windows', coalesce((select jsonb_agg(jsonb_build_object('starts_at', p.starts_at, 'ends_at', p.ends_at))
      from atlas.fn_calendar_pattern_windows(me, range_start, range_end) p), '[]'::jsonb),
    'assignment_conflicts', coalesce((select jsonb_agg(to_jsonb(c)) from atlas.fn_calendar_assignment_conflicts(range_start, range_end) c), '[]'::jsonb)
  );
end
$$;

revoke all on function atlas.fn_calendar_lock_person(uuid), atlas.fn_calendar_lock_written_person(),
  atlas.fn_calendar_validate_slot(), atlas.fn_calendar_local_instant(timestamp, text),
  atlas.fn_calendar_pattern_windows(uuid, timestamptz, timestamptz),
  atlas.fn_calendar_check_range(timestamptz, timestamptz),
  atlas.fn_calendar_holder_overlap(uuid, timestamptz, timestamptz, uuid)
  from public, anon, authenticated;
revoke all on function atlas.fn_calendar_save_availability(uuid, text, text, boolean, date, jsonb),
  atlas.fn_calendar_block_held_shifts(uuid[]),
  atlas.fn_calendar_delete_availability(uuid), atlas.fn_calendar_my_availability(),
  atlas.fn_calendar_update_one_off(uuid, timestamptz, timestamptz, text),
  atlas.fn_calendar_busy(timestamptz, timestamptz), atlas.fn_calendar_assignment_conflicts(timestamptz, timestamptz),
  atlas.fn_calendar_planner_load(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function atlas.fn_calendar_save_availability(uuid, text, text, boolean, date, jsonb),
  atlas.fn_calendar_block_held_shifts(uuid[]),
  atlas.fn_calendar_delete_availability(uuid), atlas.fn_calendar_my_availability(),
  atlas.fn_calendar_update_one_off(uuid, timestamptz, timestamptz, text),
  atlas.fn_calendar_busy(timestamptz, timestamptz), atlas.fn_calendar_assignment_conflicts(timestamptz, timestamptz),
  atlas.fn_calendar_planner_load(timestamptz, timestamptz) to authenticated;

notify pgrst, 'reload schema';

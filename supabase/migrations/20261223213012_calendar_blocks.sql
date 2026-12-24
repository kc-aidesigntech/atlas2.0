-- Personal timed blocks on My schedule: tasks and meetings. Shifts stay on
-- atlas.shift_slots. A task block may name the pad row it schedules.
-- Row-Level Security (RLS) keeps each block with its owner. Writes go through
-- Remote Procedure Calls (RPCs).

create table if not exists atlas.calendar_blocks (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references atlas.people(id) on delete cascade,
  kind text not null check (kind in ('task', 'meeting')),
  title text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  task_id text,
  meet_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at),
  check (char_length(btrim(title)) > 0),
  check (meet_url is null or meet_url ~ '^https://'),
  check (kind = 'meeting' or meet_url is null)
);

create unique index if not exists calendar_blocks_owner_task
  on atlas.calendar_blocks (person_id, task_id)
  where task_id is not null;

create index if not exists calendar_blocks_owner_range
  on atlas.calendar_blocks (person_id, starts_at, ends_at);

comment on table atlas.calendar_blocks is
  'Owner-only timed tasks and meetings shown on My schedule.';

alter table atlas.calendar_blocks enable row level security;
revoke all on table atlas.calendar_blocks from public, anon, authenticated, service_role;
grant select on table atlas.calendar_blocks to authenticated, service_role;

drop policy if exists calendar_blocks_select on atlas.calendar_blocks;
create policy calendar_blocks_select on atlas.calendar_blocks
  for select to authenticated
  using (person_id = atlas.fn_current_person_id());

create or replace function atlas.fn_calendar_save_block(
  target_id uuid,
  block_kind text,
  block_title text,
  block_starts timestamptz,
  block_ends timestamptz,
  block_task_id text default null,
  block_meet_url text default null
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := atlas.fn_shift_require_caller();
  saved uuid;
  title text := btrim(coalesce(block_title, ''));
  task_key text := nullif(btrim(coalesce(block_task_id, '')), '');
  meet text := nullif(btrim(coalesce(block_meet_url, '')), '');
begin
  if block_kind not in ('task', 'meeting') then
    raise exception 'Choose a task or a meeting.' using errcode = '22023';
  end if;
  if title = '' or block_starts is null or block_ends is null or block_ends <= block_starts then
    raise exception 'A titled block must end after it starts.' using errcode = '22023';
  end if;
  if meet is not null and meet !~ '^https://' then
    raise exception 'A Meet link must use HTTPS.' using errcode = '22023';
  end if;
  if block_kind = 'task' then
    meet := null;
  end if;
  if target_id is not null then
    -- Owner rewrites this block's title, window, and link.
    update atlas.calendar_blocks
      set kind = block_kind, title = title, starts_at = block_starts, ends_at = block_ends,
          task_id = task_key, meet_url = meet, updated_at = now()
      where id = target_id and person_id = me
      returning id into saved;
    if saved is null then
      raise exception 'block not found' using errcode = 'P0002';
    end if;
    return saved;
  end if;
  if task_key is not null then
    -- One pad task keeps one scheduled window; a later save moves that window.
    insert into atlas.calendar_blocks (person_id, kind, title, starts_at, ends_at, task_id, meet_url)
    values (me, block_kind, title, block_starts, block_ends, task_key, meet)
    on conflict (person_id, task_id) where task_id is not null
    do update set kind = excluded.kind, title = excluded.title, starts_at = excluded.starts_at,
      ends_at = excluded.ends_at, meet_url = excluded.meet_url, updated_at = now()
    returning id into saved;
    return saved;
  end if;
  insert into atlas.calendar_blocks (person_id, kind, title, starts_at, ends_at, task_id, meet_url)
  values (me, block_kind, title, block_starts, block_ends, null, meet)
  returning id into saved;
  return saved;
end;
$$;

create or replace function atlas.fn_calendar_delete_block(target_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := atlas.fn_shift_require_caller();
  removed uuid;
begin
  -- Owner removes this timed block from My schedule.
  delete from atlas.calendar_blocks
    where id = target_id and person_id = me
    returning id into removed;
  if removed is null then
    raise exception 'block not found' using errcode = 'P0002';
  end if;
  return removed;
end;
$$;

create or replace function atlas.fn_calendar_my_blocks()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := atlas.fn_shift_require_caller();
begin
  return coalesce((
    select jsonb_agg(to_jsonb(row_data) order by row_data.starts_at)
    from (
      select b.id, b.kind, b.title, b.starts_at, b.ends_at, b.task_id, b.meet_url
      from atlas.calendar_blocks b
      where b.person_id = me
    ) row_data
  ), '[]'::jsonb);
end;
$$;

create or replace function atlas.fn_calendar_planner_load(range_start timestamptz, range_end timestamptz)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid := atlas.fn_shift_require_caller();
begin
  perform atlas.fn_calendar_check_range(range_start,range_end);
  return atlas.fn_shift_planner_load(range_start,range_end) || jsonb_build_object(
    'busy_windows',coalesce((select jsonb_agg(distinct jsonb_build_object('starts_at',w.starts_at,'ends_at',w.ends_at))
      from atlas.fn_calendar_constraint_windows(me,range_start,range_end) w where w.source<>'one_off'),'[]'::jsonb),
    'assignment_conflicts',coalesce((select jsonb_agg(to_jsonb(c)) from atlas.fn_calendar_assignment_conflicts(range_start,range_end) c),'[]'::jsonb),
    'calendar_blocks',coalesce((
      select jsonb_agg(to_jsonb(row_data) order by row_data.starts_at) from (
        select b.id, b.kind, b.title, b.starts_at, b.ends_at, b.task_id, b.meet_url
        from atlas.calendar_blocks b
        where b.person_id = me and b.starts_at < range_end and b.ends_at > range_start
      ) row_data
    ), '[]'::jsonb)
  );
end $$;

revoke all on function atlas.fn_calendar_save_block(uuid, text, text, timestamptz, timestamptz, text, text) from public, anon;
revoke all on function atlas.fn_calendar_delete_block(uuid) from public, anon;
revoke all on function atlas.fn_calendar_my_blocks() from public, anon;
grant execute on function atlas.fn_calendar_save_block(uuid, text, text, timestamptz, timestamptz, text, text) to authenticated;
grant execute on function atlas.fn_calendar_delete_block(uuid) to authenticated;
grant execute on function atlas.fn_calendar_my_blocks() to authenticated;

notify pgrst, 'reload schema';

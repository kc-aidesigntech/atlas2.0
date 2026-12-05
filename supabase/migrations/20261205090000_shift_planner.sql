-- Shift planner under My Wallet.
--
-- A coverage board for respite and warm-line shifts. A slot is open (nobody
-- holds it), covered (an assignee holds it), or offered (the assignee put it
-- up and stays on the hook until someone else takes it).
--
-- Row-Level Security (RLS) lets a signed-in person read rows the policies name.
-- Writes go through Remote Procedure Calls (RPCs) so the hook rule, the notice
-- fan-out, and the callout standing cannot be skipped.
--
-- End of the day (EOTD) reports live on atlas.shift_reports beside huddle
-- reports. Three callouts, or one no-call no-show, sets schedule_removed.
-- A no-show on a stay the person sourced sets separation_recommended. The
-- account and the tier are not changed.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists atlas.shift_slots (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('respite', 'warmline')),
  label text not null check (length(btrim(label)) > 0),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'open' check (status in ('open', 'covered', 'offered')),
  assignee_person_id uuid references atlas.people(id) on delete set null,
  offered_by_person_id uuid references atlas.people(id) on delete set null,
  sourced_by_person_id uuid references atlas.people(id) on delete set null,
  created_by_person_id uuid references atlas.people(id) on delete set null,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint shift_slots_time_order_check check (ends_at > starts_at),
  constraint shift_slots_status_holder_check check (
    (status = 'open' and assignee_person_id is null and offered_by_person_id is null)
    or (status = 'covered' and assignee_person_id is not null and offered_by_person_id is null)
    or (
      status = 'offered'
      and assignee_person_id is not null
      and offered_by_person_id = assignee_person_id
    )
  )
);

comment on table atlas.shift_slots is
  'Coverage slots for the My Wallet shift planner. Offered means the assignee is still on the hook.';

create index if not exists idx_shift_slots_window on atlas.shift_slots (starts_at, ends_at);
create index if not exists idx_shift_slots_assignee on atlas.shift_slots (assignee_person_id, starts_at);

drop trigger if exists trg_shift_slots_touch_updated_at on atlas.shift_slots;
create trigger trg_shift_slots_touch_updated_at
before update on atlas.shift_slots
for each row execute function atlas.fn_touch_updated_at();

create table if not exists atlas.shift_swaps (
  id uuid primary key default gen_random_uuid(),
  proposer_person_id uuid not null references atlas.people(id) on delete cascade,
  counterparty_person_id uuid not null references atlas.people(id) on delete cascade,
  slot_id uuid not null references atlas.shift_slots(id) on delete cascade,
  counter_slot_id uuid not null references atlas.shift_slots(id) on delete cascade,
  status text not null default 'proposed' check (status in ('proposed', 'accepted', 'declined', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint shift_swaps_distinct_people_check check (proposer_person_id <> counterparty_person_id),
  constraint shift_swaps_distinct_slots_check check (slot_id <> counter_slot_id)
);

comment on table atlas.shift_swaps is
  'A proposed exchange of two covered slots. Accepted swaps exchange the assignees.';

create unique index if not exists idx_shift_swaps_open_pair
  on atlas.shift_swaps (slot_id, counter_slot_id)
  where status = 'proposed';

drop trigger if exists trg_shift_swaps_touch_updated_at on atlas.shift_swaps;
create trigger trg_shift_swaps_touch_updated_at
before update on atlas.shift_swaps
for each row execute function atlas.fn_touch_updated_at();

create table if not exists atlas.shift_unavailability (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references atlas.people(id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  note text,
  created_at timestamptz not null default now(),
  constraint shift_unavailability_time_order_check check (ends_at > starts_at)
);

comment on table atlas.shift_unavailability is
  'Windows a person cannot work. The calendar still shows those slots; notices and takes do not.';

create index if not exists idx_shift_unavailability_person
  on atlas.shift_unavailability (person_id, starts_at);

create table if not exists atlas.shift_reports (
  id uuid primary key default gen_random_uuid(),
  slot_id uuid not null references atlas.shift_slots(id) on delete cascade,
  person_id uuid not null references atlas.people(id) on delete cascade,
  kind text not null check (kind in ('huddle', 'eotd')),
  will_do text,
  success_measure text,
  did_do text,
  met_measures text,
  stucks text,
  day_mark text check (day_mark is null or day_mark in ('it_sucked', 'good_day', 'helpful', 'confused')),
  supervision_flag boolean not null default false,
  submitted_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint shift_reports_huddle_shape_check check (
    kind <> 'huddle'
    or (
      length(btrim(coalesce(will_do, ''))) > 0
      and length(btrim(coalesce(success_measure, ''))) > 0
      and length(btrim(coalesce(stucks, ''))) > 0
      and did_do is null
      and met_measures is null
      and day_mark is null
    )
  ),
  constraint shift_reports_eotd_shape_check check (
    kind <> 'eotd'
    or (
      length(btrim(coalesce(did_do, ''))) > 0
      and length(btrim(coalesce(met_measures, ''))) > 0
      and length(btrim(coalesce(stucks, ''))) > 0
      and day_mark is not null
      and will_do is null
      and success_measure is null
    )
  )
);

comment on table atlas.shift_reports is
  'One huddle and one end of the day (EOTD) report per person per slot. it_sucked and confused raise supervision_flag.';

create unique index if not exists idx_shift_reports_one_kind
  on atlas.shift_reports (slot_id, person_id, kind);

drop trigger if exists trg_shift_reports_touch_updated_at on atlas.shift_reports;
create trigger trg_shift_reports_touch_updated_at
before update on atlas.shift_reports
for each row execute function atlas.fn_touch_updated_at();

create table if not exists atlas.shift_day_notes (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references atlas.people(id) on delete cascade,
  on_date date not null,
  body text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Each enter inserts a row. A day can hold more than one priority.
alter table atlas.shift_day_notes drop constraint if exists shift_day_notes_person_day_key;

comment on table atlas.shift_day_notes is
  'Priority lines a person files. Each row is one line for one calendar day. The author is the only reader.';

drop trigger if exists trg_shift_day_notes_touch_updated_at on atlas.shift_day_notes;
create trigger trg_shift_day_notes_touch_updated_at
before update on atlas.shift_day_notes
for each row execute function atlas.fn_touch_updated_at();

create table if not exists atlas.staff_notices (
  id uuid primary key default gen_random_uuid(),
  recipient_person_id uuid not null references atlas.people(id) on delete cascade,
  kind text not null check (kind in ('shift_available', 'shift_swap', 'designation_offer', 'secondment_offer')),
  subject_id uuid,
  title text not null check (length(btrim(title)) > 0),
  body text,
  payload jsonb not null default '{}'::jsonb check (jsonb_typeof(payload) = 'object'),
  read_at timestamptz,
  created_by_person_id uuid references atlas.people(id) on delete set null,
  created_at timestamptz not null default now()
);

comment on table atlas.staff_notices is
  'In-app offers: an open or offered shift, a swap, a designation, or a secondment (Travel Peer) placement.';

create index if not exists idx_staff_notices_recipient
  on atlas.staff_notices (recipient_person_id, created_at desc);

create table if not exists atlas.shift_attendance (
  id uuid primary key default gen_random_uuid(),
  slot_id uuid not null references atlas.shift_slots(id) on delete cascade,
  person_id uuid not null references atlas.people(id) on delete cascade,
  kind text not null check (kind in ('callout', 'no_call_no_show')),
  note text,
  logged_by_person_id uuid references atlas.people(id) on delete set null,
  logged_at timestamptz not null default now()
);

comment on table atlas.shift_attendance is
  'Callouts and no-call no-shows logged by a supervisor. Three callouts or one no-call no-show removes the person from the open schedule.';

create index if not exists idx_shift_attendance_person on atlas.shift_attendance (person_id, logged_at desc);

create table if not exists atlas.shift_schedule_standing (
  person_id uuid primary key references atlas.people(id) on delete cascade,
  status text not null check (status in ('clear', 'schedule_removed', 'separation_recommended')),
  reason text,
  updated_at timestamptz not null default now()
);

comment on table atlas.shift_schedule_standing is
  'clear, schedule_removed (off the open board; sourced stays only), or separation_recommended (an admin still separates the person).';

-- ---------------------------------------------------------------------------
-- Helpers. Not granted to app roles.
-- ---------------------------------------------------------------------------

create or replace function atlas.fn_shift_permission_for_kind(slot_kind text)
returns text
language sql
immutable
as $$
  select case slot_kind
    when 'respite' then 'respite_shifts.take'
    when 'warmline' then 'warmline_agent.access'
    else null
  end
$$;

-- True when the person holds the key on an active assignment or allow
-- exception. An active t4plus assignment passes every key. A deny wins for
-- everyone else.
create or replace function atlas.fn_person_has_permission(target_person_id uuid, target_permission_key text)
returns boolean
language plpgsql
stable
security definer
set search_path = atlas, public
as $$
begin
  if target_person_id is null or nullif(btrim(coalesce(target_permission_key, '')), '') is null then
    return false;
  end if;

  if exists (
    select 1
    from atlas.people_role_assignments pra
    join atlas.roles r on r.id = pra.role_id
    where pra.person_id = target_person_id
      and r.role_key = 't4plus'
      and pra.starts_on <= current_date
      and (pra.ends_on is null or pra.ends_on >= current_date)
  ) then
    return true;
  end if;

  if exists (
    select 1
    from atlas.user_permission_exceptions upe
    join atlas.permissions p on p.id = upe.permission_id
    where upe.person_id = target_person_id
      and p.permission_key = target_permission_key
      and upe.effect = 'deny'
      and upe.starts_at <= now()
      and (upe.ends_at is null or upe.ends_at >= now())
  ) then
    return false;
  end if;

  if exists (
    select 1
    from atlas.user_permission_exceptions upe
    join atlas.permissions p on p.id = upe.permission_id
    where upe.person_id = target_person_id
      and p.permission_key = target_permission_key
      and upe.effect = 'allow'
      and upe.starts_at <= now()
      and (upe.ends_at is null or upe.ends_at >= now())
  ) then
    return true;
  end if;

  return exists (
    select 1
    from atlas.people_role_assignments pra
    join atlas.role_permissions rp on rp.role_id = pra.role_id
    join atlas.permissions p on p.id = rp.permission_id
    where pra.person_id = target_person_id
      and p.permission_key = target_permission_key
      and pra.starts_on <= current_date
      and (pra.ends_on is null or pra.ends_on >= current_date)
  );
end;
$$;

create or replace function atlas.fn_shift_standing_status(target_person_id uuid)
returns text
language sql
stable
security definer
set search_path = atlas, public
as $$
  select coalesce(
    (select s.status from atlas.shift_schedule_standing s where s.person_id = target_person_id),
    'clear'
  )
$$;

create or replace function atlas.fn_shift_person_unavailable(
  target_person_id uuid,
  window_starts timestamptz,
  window_ends timestamptz
)
returns boolean
language sql
stable
security definer
set search_path = atlas, public
as $$
  select exists (
    select 1
    from atlas.shift_unavailability u
    where u.person_id = target_person_id
      and u.starts_at < window_ends
      and u.ends_at > window_starts
  )
$$;

-- People who might hold the key: a role grant, an allow exception, or t4plus.
create or replace function atlas.fn_shift_permission_holders(target_permission_key text)
returns table(person_id uuid)
language sql
stable
security definer
set search_path = atlas, public
as $$
  select distinct holder.person_id
  from (
    select pra.person_id
    from atlas.people_role_assignments pra
    join atlas.role_permissions rp on rp.role_id = pra.role_id
    join atlas.permissions p on p.id = rp.permission_id
    where p.permission_key = target_permission_key
      and pra.starts_on <= current_date
      and (pra.ends_on is null or pra.ends_on >= current_date)
    union
    select upe.person_id
    from atlas.user_permission_exceptions upe
    join atlas.permissions p on p.id = upe.permission_id
    where p.permission_key = target_permission_key
      and upe.effect = 'allow'
      and upe.starts_at <= now()
      and (upe.ends_at is null or upe.ends_at >= now())
    union
    select pra.person_id
    from atlas.people_role_assignments pra
    join atlas.roles r on r.id = pra.role_id
    where r.role_key = 't4plus'
      and pra.starts_on <= current_date
      and (pra.ends_on is null or pra.ends_on >= current_date)
  ) holder
$$;

create or replace function atlas.fn_shift_notify_available(target_slot_id uuid)
returns void
language plpgsql
security definer
set search_path = atlas, public
as $$
declare
  v_slot atlas.shift_slots%rowtype;
  v_perm text;
begin
  select * into v_slot from atlas.shift_slots where id = target_slot_id;
  if not found or v_slot.status not in ('open', 'offered') then
    return;
  end if;
  v_perm := atlas.fn_shift_permission_for_kind(v_slot.kind);
  if v_perm is null then
    return;
  end if;

  -- One unread notice per person per slot. The assignee is still on the hook
  -- and is not notified about their own offer.
  insert into atlas.staff_notices (recipient_person_id, kind, subject_id, title, body, payload, created_by_person_id)
  select
    holder.person_id,
    'shift_available',
    v_slot.id,
    case when v_slot.status = 'offered' then 'shift offered up' else 'shift available' end,
    v_slot.label,
    jsonb_build_object('kind', v_slot.kind, 'starts_at', v_slot.starts_at, 'ends_at', v_slot.ends_at),
    atlas.fn_current_person_id()
  from atlas.fn_shift_permission_holders(v_perm) holder
  where holder.person_id is distinct from v_slot.assignee_person_id
    and atlas.fn_person_has_permission(holder.person_id, v_perm)
    and atlas.fn_shift_standing_status(holder.person_id) = 'clear'
    and not atlas.fn_shift_person_unavailable(holder.person_id, v_slot.starts_at, v_slot.ends_at)
    and not exists (
      select 1
      from atlas.staff_notices n
      where n.recipient_person_id = holder.person_id
        and n.kind = 'shift_available'
        and n.subject_id = v_slot.id
        and n.read_at is null
    );
end;
$$;

-- Recounts callouts and no-call no-shows, writes standing, and returns future
-- slots the person did not source to the open board.
create or replace function atlas.fn_shift_recompute_standing(target_person_id uuid)
returns text
language plpgsql
security definer
set search_path = atlas, public
as $$
declare
  v_callouts integer;
  v_ncns integer;
  v_sourced_miss boolean;
  v_previous text;
  v_next text;
  v_reason text;
  v_released uuid;
  v_released_ids uuid[];
begin
  select count(*) into v_callouts
  from atlas.shift_attendance a
  where a.person_id = target_person_id and a.kind = 'callout';

  select count(*) into v_ncns
  from atlas.shift_attendance a
  where a.person_id = target_person_id and a.kind = 'no_call_no_show';

  select exists (
    select 1
    from atlas.shift_attendance a
    join atlas.shift_slots s on s.id = a.slot_id
    where a.person_id = target_person_id
      and a.kind = 'no_call_no_show'
      and s.sourced_by_person_id = target_person_id
  ) into v_sourced_miss;

  v_previous := atlas.fn_shift_standing_status(target_person_id);

  if v_previous = 'separation_recommended' or v_sourced_miss then
    v_next := 'separation_recommended';
    v_reason := 'no-show on a stay they sourced';
  elsif v_previous = 'schedule_removed' or v_ncns > 0 or v_callouts >= 3 then
    v_next := 'schedule_removed';
    v_reason := case
      when v_ncns > 0 then 'no-call no-show'
      else 'three callouts'
    end;
  else
    v_next := 'clear';
    v_reason := null;
  end if;

  insert into atlas.shift_schedule_standing (person_id, status, reason, updated_at)
  values (target_person_id, v_next, v_reason, now())
  on conflict (person_id) do update
  set status = excluded.status, reason = excluded.reason, updated_at = now();

  if v_next <> 'clear' then
    -- Future slots the person did not source go back to open, then each one notifies.
    with released as (
      update atlas.shift_slots s
      set status = 'open', assignee_person_id = null, offered_by_person_id = null
      where s.assignee_person_id = target_person_id
        and s.starts_at > now()
        and s.status in ('covered', 'offered')
        and (s.sourced_by_person_id is null or s.sourced_by_person_id <> target_person_id)
      returning s.id
    )
    select coalesce(array_agg(released.id), '{}'::uuid[]) into v_released_ids from released;

    foreach v_released in array v_released_ids loop
      update atlas.shift_swaps sw
      set status = 'cancelled'
      where sw.status = 'proposed'
        and (sw.slot_id = v_released or sw.counter_slot_id = v_released);
      perform atlas.fn_shift_notify_available(v_released);
    end loop;
  end if;

  return v_next;
end;
$$;

create or replace function atlas.fn_shift_require_caller()
returns uuid
language plpgsql
stable
security definer
set search_path = atlas, public
as $$
declare
  v_me uuid := atlas.fn_current_person_id();
begin
  if v_me is null then
    raise exception 'signed-in person required' using errcode = '42501';
  end if;
  return v_me;
end;
$$;

create or replace function atlas.fn_shift_assert_can_hold(target_person_id uuid, slot_kind text, window_starts timestamptz, window_ends timestamptz, sourced_by uuid)
returns void
language plpgsql
stable
security definer
set search_path = atlas, public
as $$
declare
  v_perm text := atlas.fn_shift_permission_for_kind(slot_kind);
  v_standing text;
begin
  if v_perm is null then
    raise exception 'unknown shift kind %', slot_kind using errcode = '22023';
  end if;
  if target_person_id = atlas.fn_current_person_id() then
    if not atlas.fn_has_permission(v_perm) then
      raise exception 'that shift kind is not open to you' using errcode = '42501';
    end if;
  elsif not atlas.fn_person_has_permission(target_person_id, v_perm) then
    raise exception 'that person cannot hold this shift kind' using errcode = '42501';
  end if;
  if atlas.fn_shift_person_unavailable(target_person_id, window_starts, window_ends) then
    raise exception 'that window is marked unavailable' using errcode = '42501';
  end if;
  v_standing := atlas.fn_shift_standing_status(target_person_id);
  if v_standing = 'separation_recommended' then
    raise exception 'this person is waiting on an admin to separate them' using errcode = '42501';
  end if;
  if v_standing = 'schedule_removed' and sourced_by is distinct from target_person_id then
    raise exception 'this person can only work a stay they sourced' using errcode = '42501';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Reads
-- ---------------------------------------------------------------------------

create or replace function atlas.fn_shift_planner_load(range_start timestamptz, range_end timestamptz)
returns jsonb
language plpgsql
stable
security definer
set search_path = atlas, public
as $$
declare
  v_me uuid := atlas.fn_shift_require_caller();
  v_supervise boolean := atlas.fn_has_permission('supervision.give');
  v_respite boolean := atlas.fn_has_permission('respite_shifts.take');
  v_warmline boolean := atlas.fn_has_permission('warmline_agent.access');
begin
  if range_start is null or range_end is null or range_end <= range_start then
    raise exception 'range is required' using errcode = '22023';
  end if;

  return jsonb_build_object(
    'person_id', v_me,
    'standing', atlas.fn_shift_standing_status(v_me),
    'slots', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id,
        'kind', s.kind,
        'label', s.label,
        'starts_at', s.starts_at,
        'ends_at', s.ends_at,
        'status', s.status,
        'assignee_person_id', s.assignee_person_id,
        'assignee_name', assignee.display_name,
        'offered_by_person_id', s.offered_by_person_id,
        'sourced_by_person_id', s.sourced_by_person_id,
        'note', s.note
      ) order by s.starts_at)
      from atlas.shift_slots s
      left join atlas.people assignee on assignee.id = s.assignee_person_id
      where s.starts_at < range_end
        and s.ends_at > range_start
        and (
          v_supervise
          or s.assignee_person_id = v_me
          or (s.kind = 'respite' and v_respite)
          or (s.kind = 'warmline' and v_warmline)
        )
    ), '[]'::jsonb),
    'unavailability', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', u.id,
        'starts_at', u.starts_at,
        'ends_at', u.ends_at,
        'note', u.note
      ) order by u.starts_at)
      from atlas.shift_unavailability u
      where u.person_id = v_me
        and u.starts_at < range_end
        and u.ends_at > range_start
    ), '[]'::jsonb),
    'swaps', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', sw.id,
        'status', sw.status,
        'proposer_person_id', sw.proposer_person_id,
        'proposer_name', proposer.display_name,
        'counterparty_person_id', sw.counterparty_person_id,
        'counterparty_name', counterparty.display_name,
        'slot_id', sw.slot_id,
        'slot_label', mine.label,
        'slot_starts_at', mine.starts_at,
        'counter_slot_id', sw.counter_slot_id,
        'counter_label', theirs.label,
        'counter_starts_at', theirs.starts_at
      ) order by sw.created_at desc)
      from atlas.shift_swaps sw
      join atlas.people proposer on proposer.id = sw.proposer_person_id
      join atlas.people counterparty on counterparty.id = sw.counterparty_person_id
      join atlas.shift_slots mine on mine.id = sw.slot_id
      join atlas.shift_slots theirs on theirs.id = sw.counter_slot_id
      where sw.status = 'proposed'
        and (sw.proposer_person_id = v_me or sw.counterparty_person_id = v_me or v_supervise)
    ), '[]'::jsonb),
    'notices', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', n.id,
        'kind', n.kind,
        'subject_id', n.subject_id,
        'title', n.title,
        'body', n.body,
        'payload', n.payload,
        'read_at', n.read_at,
        'created_at', n.created_at
      ) order by n.created_at desc)
      from atlas.staff_notices n
      where n.recipient_person_id = v_me
        and n.read_at is null
        and n.created_at > now() - interval '30 days'
    ), '[]'::jsonb),
    'reports', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id,
        'slot_id', r.slot_id,
        'person_id', r.person_id,
        'kind', r.kind,
        'will_do', r.will_do,
        'success_measure', r.success_measure,
        'did_do', r.did_do,
        'met_measures', r.met_measures,
        'stucks', r.stucks,
        'day_mark', r.day_mark,
        'supervision_flag', r.supervision_flag,
        'submitted_at', r.submitted_at,
        'slot_label', s.label,
        'slot_kind', s.kind,
        'starts_at', s.starts_at,
        'ends_at', s.ends_at
      ) order by r.submitted_at desc)
      from atlas.shift_reports r
      join atlas.shift_slots s on s.id = r.slot_id
      where r.person_id = v_me
         or (v_supervise and s.starts_at < range_end and s.ends_at > range_start)
    ), '[]'::jsonb),
    'day_notes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', dn.id,
        'on_date', dn.on_date,
        'body', dn.body,
        'created_at', dn.created_at
      ) order by dn.on_date desc, dn.created_at asc)
      from atlas.shift_day_notes dn
      where dn.person_id = v_me
    ), '[]'::jsonb),
    'attendance', case when v_supervise then coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id,
        'slot_id', a.slot_id,
        'person_id', a.person_id,
        'person_name', p.display_name,
        'kind', a.kind,
        'note', a.note,
        'logged_at', a.logged_at
      ) order by a.logged_at desc)
      from atlas.shift_attendance a
      join atlas.people p on p.id = a.person_id
      join atlas.shift_slots s on s.id = a.slot_id
      where s.starts_at < range_end and s.ends_at > range_start
    ), '[]'::jsonb) else '[]'::jsonb end
  );
end;
$$;

create or replace function atlas.fn_shift_eligible_staff(slot_kind text)
returns table(person_id uuid, display_name text, standing text)
language plpgsql
stable
security definer
set search_path = atlas, public
as $$
declare
  v_perm text;
begin
  perform atlas.fn_shift_require_caller();
  if not atlas.fn_has_permission('supervision.give') then
    raise exception 'supervision required' using errcode = '42501';
  end if;
  if slot_kind = 'travel' then
    return query
    select p.id, p.display_name, atlas.fn_shift_standing_status(p.id)
    from atlas.people p
    join atlas.people_role_assignments pra on pra.person_id = p.id
    join atlas.roles r on r.id = pra.role_id
    where r.role_key = 't3'
      and pra.starts_on <= current_date
      and (pra.ends_on is null or pra.ends_on >= current_date)
    order by p.display_name;
    return;
  end if;
  v_perm := atlas.fn_shift_permission_for_kind(slot_kind);
  if v_perm is null then
    raise exception 'unknown shift kind %', slot_kind using errcode = '22023';
  end if;
  return query
  select p.id, p.display_name, atlas.fn_shift_standing_status(p.id)
  from atlas.fn_shift_permission_holders(v_perm) holder
  join atlas.people p on p.id = holder.person_id
  where atlas.fn_person_has_permission(p.id, v_perm)
  order by p.display_name;
end;
$$;

-- ---------------------------------------------------------------------------
-- Writes
-- ---------------------------------------------------------------------------

create or replace function atlas.fn_shift_publish(
  target_slot_id uuid,
  slot_kind text,
  slot_label text,
  slot_starts timestamptz,
  slot_ends timestamptz,
  slot_note text,
  next_assignee_person_id uuid,
  next_sourced_by_person_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = atlas, public
as $$
declare
  v_me uuid := atlas.fn_shift_require_caller();
  v_supervise boolean := atlas.fn_has_permission('supervision.give');
  v_label text := nullif(btrim(coalesce(slot_label, '')), '');
  v_id uuid;
  v_status text;
begin
  if v_label is null then
    raise exception 'label is required' using errcode = '22023';
  end if;
  if slot_starts is null or slot_ends is null or slot_ends <= slot_starts then
    raise exception 'shift end must be after the start' using errcode = '22023';
  end if;
  if atlas.fn_shift_permission_for_kind(slot_kind) is null then
    raise exception 'unknown shift kind %', slot_kind using errcode = '22023';
  end if;

  if next_assignee_person_id is null then
    if not v_supervise then
      raise exception 'supervision required' using errcode = '42501';
    end if;
    if next_sourced_by_person_id is not null then
      raise exception 'an open shift has no source holder' using errcode = '22023';
    end if;
    v_status := 'open';
  else
    if not v_supervise and (next_assignee_person_id <> v_me or next_sourced_by_person_id is distinct from v_me) then
      raise exception 'you can only source a stay for yourself' using errcode = '42501';
    end if;
    if not v_supervise and atlas.fn_shift_standing_status(v_me) <> 'schedule_removed' then
      raise exception 'sourcing a stay is for someone taken off the open schedule' using errcode = '42501';
    end if;
    perform atlas.fn_shift_assert_can_hold(next_assignee_person_id, slot_kind, slot_starts, slot_ends, next_sourced_by_person_id);
    v_status := 'covered';
  end if;

  if target_slot_id is null then
    insert into atlas.shift_slots (
      kind, label, starts_at, ends_at, status,
      assignee_person_id, offered_by_person_id, sourced_by_person_id, created_by_person_id, note
    ) values (
      slot_kind, v_label, slot_starts, slot_ends, v_status,
      next_assignee_person_id, null, next_sourced_by_person_id, v_me, nullif(btrim(coalesce(slot_note, '')), '')
    )
    returning id into v_id;
    if v_status = 'open' then
      perform atlas.fn_shift_notify_available(v_id);
    end if;
    return v_id;
  end if;

  if not v_supervise then
    raise exception 'supervision required' using errcode = '42501';
  end if;
  update atlas.shift_slots s
  set label = v_label,
      note = nullif(btrim(coalesce(slot_note, '')), ''),
      starts_at = slot_starts,
      ends_at = slot_ends
  where s.id = target_slot_id
    and s.status = 'open'
    and s.kind = slot_kind;
  if not found then
    raise exception 'only an open shift can be edited' using errcode = 'P0002';
  end if;
  perform atlas.fn_shift_notify_available(target_slot_id);
  return target_slot_id;
end;
$$;

create or replace function atlas.fn_shift_take(target_slot_id uuid)
returns uuid
language plpgsql
security definer
set search_path = atlas, public
as $$
declare
  v_me uuid := atlas.fn_shift_require_caller();
  v_slot atlas.shift_slots%rowtype;
begin
  select * into v_slot from atlas.shift_slots where id = target_slot_id for update;
  if not found then
    raise exception 'shift not found' using errcode = 'P0002';
  end if;
  if v_slot.status not in ('open', 'offered') then
    raise exception 'that shift is not open' using errcode = '42501';
  end if;
  if v_slot.assignee_person_id = v_me then
    raise exception 'you are still on the hook for this shift' using errcode = '42501';
  end if;
  perform atlas.fn_shift_assert_can_hold(v_me, v_slot.kind, v_slot.starts_at, v_slot.ends_at, v_slot.sourced_by_person_id);

  -- The previous assignee is off the hook. The taker covers the slot.
  update atlas.shift_slots
  set status = 'covered', assignee_person_id = v_me, offered_by_person_id = null
  where id = v_slot.id;

  update atlas.staff_notices
  set read_at = coalesce(read_at, now())
  where kind = 'shift_available' and subject_id = v_slot.id and read_at is null;

  update atlas.shift_swaps
  set status = 'cancelled'
  where status = 'proposed' and (slot_id = v_slot.id or counter_slot_id = v_slot.id);

  return v_slot.id;
end;
$$;

create or replace function atlas.fn_shift_offer(target_slot_id uuid)
returns uuid
language plpgsql
security definer
set search_path = atlas, public
as $$
declare
  v_me uuid := atlas.fn_shift_require_caller();
  v_slot atlas.shift_slots%rowtype;
begin
  select * into v_slot from atlas.shift_slots where id = target_slot_id for update;
  if not found then
    raise exception 'shift not found' using errcode = 'P0002';
  end if;
  if v_slot.assignee_person_id is distinct from v_me or v_slot.status <> 'covered' then
    raise exception 'you can offer a shift you are scheduled for' using errcode = '42501';
  end if;

  -- The assignee stays on the slot. Status offered is the yellow state.
  update atlas.shift_slots
  set status = 'offered', offered_by_person_id = v_me
  where id = v_slot.id;

  perform atlas.fn_shift_notify_available(v_slot.id);
  return v_slot.id;
end;
$$;

create or replace function atlas.fn_shift_swap_propose(target_slot_id uuid, counter_slot_id uuid)
returns uuid
language plpgsql
security definer
set search_path = atlas, public
as $$
declare
  v_me uuid := atlas.fn_shift_require_caller();
  v_mine atlas.shift_slots%rowtype;
  v_theirs atlas.shift_slots%rowtype;
  v_id uuid;
begin
  if target_slot_id = counter_slot_id then
    raise exception 'pick two different shifts' using errcode = '22023';
  end if;
  select * into v_mine from atlas.shift_slots where id = target_slot_id for update;
  select * into v_theirs from atlas.shift_slots where id = counter_slot_id for update;
  if v_mine.id is null or v_theirs.id is null then
    raise exception 'shift not found' using errcode = 'P0002';
  end if;
  if v_mine.assignee_person_id is distinct from v_me or v_mine.status <> 'covered' then
    raise exception 'offer a swap from a shift you are scheduled for' using errcode = '42501';
  end if;
  if v_theirs.assignee_person_id is null or v_theirs.status <> 'covered' or v_theirs.assignee_person_id = v_me then
    raise exception 'the other shift must be someone else''s scheduled shift' using errcode = '42501';
  end if;
  perform atlas.fn_shift_assert_can_hold(v_me, v_theirs.kind, v_theirs.starts_at, v_theirs.ends_at, v_theirs.sourced_by_person_id);
  perform atlas.fn_shift_assert_can_hold(v_theirs.assignee_person_id, v_mine.kind, v_mine.starts_at, v_mine.ends_at, v_mine.sourced_by_person_id);
  if exists (
    select 1 from atlas.shift_swaps sw
    where sw.status = 'proposed' and sw.slot_id = v_mine.id and sw.counter_slot_id = v_theirs.id
  ) then
    raise exception 'that swap is already proposed' using errcode = '23505';
  end if;

  insert into atlas.shift_swaps (proposer_person_id, counterparty_person_id, slot_id, counter_slot_id, status)
  values (v_me, v_theirs.assignee_person_id, v_mine.id, v_theirs.id, 'proposed')
  returning id into v_id;

  insert into atlas.staff_notices (recipient_person_id, kind, subject_id, title, body, payload, created_by_person_id)
  values (
    v_theirs.assignee_person_id,
    'shift_swap',
    v_id,
    'proposed shift swap',
    v_mine.label || ' for ' || v_theirs.label,
    jsonb_build_object('slot_id', v_mine.id, 'counter_slot_id', v_theirs.id),
    v_me
  );
  return v_id;
end;
$$;

create or replace function atlas.fn_shift_swap_respond(target_swap_id uuid, accept boolean)
returns uuid
language plpgsql
security definer
set search_path = atlas, public
as $$
declare
  v_me uuid := atlas.fn_shift_require_caller();
  v_swap atlas.shift_swaps%rowtype;
  v_mine atlas.shift_slots%rowtype;
  v_theirs atlas.shift_slots%rowtype;
begin
  select * into v_swap from atlas.shift_swaps where id = target_swap_id for update;
  if not found or v_swap.status <> 'proposed' then
    raise exception 'that swap is no longer open' using errcode = 'P0002';
  end if;
  if v_swap.counterparty_person_id <> v_me and v_swap.proposer_person_id <> v_me then
    raise exception 'that swap is not yours' using errcode = '42501';
  end if;
  if coalesce(accept, false) and v_swap.counterparty_person_id <> v_me then
    raise exception 'only the other person can accept' using errcode = '42501';
  end if;

  if not coalesce(accept, false) then
    update atlas.shift_swaps set status = case when v_me = v_swap.proposer_person_id then 'cancelled' else 'declined' end
    where id = v_swap.id;
    update atlas.staff_notices set read_at = coalesce(read_at, now())
    where kind = 'shift_swap' and subject_id = v_swap.id and read_at is null;
    return v_swap.id;
  end if;

  select * into v_mine from atlas.shift_slots where id = v_swap.slot_id for update;
  select * into v_theirs from atlas.shift_slots where id = v_swap.counter_slot_id for update;
  if v_mine.status <> 'covered' or v_mine.assignee_person_id is distinct from v_swap.proposer_person_id
     or v_theirs.status <> 'covered' or v_theirs.assignee_person_id is distinct from v_swap.counterparty_person_id then
    raise exception 'those shifts are no longer the ones that were offered' using errcode = '42501';
  end if;
  perform atlas.fn_shift_assert_can_hold(v_me, v_mine.kind, v_mine.starts_at, v_mine.ends_at, v_mine.sourced_by_person_id);
  perform atlas.fn_shift_assert_can_hold(v_swap.proposer_person_id, v_theirs.kind, v_theirs.starts_at, v_theirs.ends_at, v_theirs.sourced_by_person_id);

  update atlas.shift_slots set assignee_person_id = v_swap.counterparty_person_id where id = v_mine.id;
  update atlas.shift_slots set assignee_person_id = v_swap.proposer_person_id where id = v_theirs.id;
  update atlas.shift_swaps set status = 'accepted' where id = v_swap.id;
  update atlas.staff_notices set read_at = coalesce(read_at, now())
  where kind = 'shift_swap' and subject_id = v_swap.id and read_at is null;
  return v_swap.id;
end;
$$;

create or replace function atlas.fn_shift_set_unavailability(
  window_starts timestamptz,
  window_ends timestamptz,
  window_note text
)
returns uuid
language plpgsql
security definer
set search_path = atlas, public
as $$
declare
  v_me uuid := atlas.fn_shift_require_caller();
  v_id uuid;
begin
  if window_starts is null or window_ends is null or window_ends <= window_starts then
    raise exception 'unavailability end must be after the start' using errcode = '22023';
  end if;
  insert into atlas.shift_unavailability (person_id, starts_at, ends_at, note)
  values (v_me, window_starts, window_ends, nullif(btrim(coalesce(window_note, '')), ''))
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function atlas.fn_shift_clear_unavailability(target_id uuid)
returns void
language plpgsql
security definer
set search_path = atlas, public
as $$
declare
  v_me uuid := atlas.fn_shift_require_caller();
begin
  delete from atlas.shift_unavailability
  where id = target_id and person_id = v_me;
  if not found then
    raise exception 'unavailability not found' using errcode = 'P0002';
  end if;
end;
$$;

create or replace function atlas.fn_shift_save_report(target_slot_id uuid, report_kind text, payload jsonb)
returns uuid
language plpgsql
security definer
set search_path = atlas, public
as $$
declare
  v_me uuid := atlas.fn_shift_require_caller();
  v_slot atlas.shift_slots%rowtype;
  v_id uuid;
  v_mark text := nullif(btrim(coalesce(payload ->> 'day_mark', '')), '');
  v_flag boolean;
begin
  if report_kind not in ('huddle', 'eotd') then
    raise exception 'unknown report kind %', report_kind using errcode = '22023';
  end if;
  select * into v_slot from atlas.shift_slots where id = target_slot_id;
  if not found then
    raise exception 'shift not found' using errcode = 'P0002';
  end if;
  if v_slot.assignee_person_id is distinct from v_me then
    raise exception 'reports are filed by the person on the shift' using errcode = '42501';
  end if;
  -- The form is open only while the shift window contains now.
  if now() < v_slot.starts_at or now() > v_slot.ends_at then
    raise exception 'reports are filed during the shift' using errcode = '42501';
  end if;

  if report_kind = 'eotd' then
    if v_mark not in ('it_sucked', 'good_day', 'helpful', 'confused') then
      raise exception 'pick how the day went' using errcode = '22023';
    end if;
    v_flag := v_mark in ('it_sucked', 'confused');
  else
    v_mark := null;
    v_flag := false;
  end if;

  insert into atlas.shift_reports (
    slot_id, person_id, kind, will_do, success_measure, did_do, met_measures, stucks, day_mark, supervision_flag, submitted_at
  ) values (
    v_slot.id,
    v_me,
    report_kind,
    case when report_kind = 'huddle' then nullif(btrim(coalesce(payload ->> 'will_do', '')), '') else null end,
    case when report_kind = 'huddle' then nullif(btrim(coalesce(payload ->> 'success_measure', '')), '') else null end,
    case when report_kind = 'eotd' then nullif(btrim(coalesce(payload ->> 'did_do', '')), '') else null end,
    case when report_kind = 'eotd' then nullif(btrim(coalesce(payload ->> 'met_measures', '')), '') else null end,
    nullif(btrim(coalesce(payload ->> 'stucks', '')), ''),
    v_mark,
    v_flag,
    now()
  )
  on conflict (slot_id, person_id, kind) do update
  set
    will_do = excluded.will_do,
    success_measure = excluded.success_measure,
    did_do = excluded.did_do,
    met_measures = excluded.met_measures,
    stucks = excluded.stucks,
    day_mark = excluded.day_mark,
    supervision_flag = excluded.supervision_flag,
    submitted_at = now()
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function atlas.fn_shift_save_day_note(on_date date, body text)
returns uuid
language plpgsql
security definer
set search_path = atlas, public
as $$
declare
  v_me uuid := atlas.fn_shift_require_caller();
  v_body text := btrim(coalesce(fn_shift_save_day_note.body, ''));
  v_id uuid;
begin
  if fn_shift_save_day_note.on_date is null then
    raise exception 'day is required' using errcode = '22023';
  end if;
  if v_body = '' then
    raise exception 'priority is required' using errcode = '22023';
  end if;
  insert into atlas.shift_day_notes as notes (person_id, on_date, body)
  values (v_me, fn_shift_save_day_note.on_date, v_body)
  returning notes.id into v_id;
  return v_id;
end;
$$;

create or replace function atlas.fn_shift_log_attendance(
  target_slot_id uuid,
  target_person_id uuid,
  attendance_kind text,
  attendance_note text
)
returns text
language plpgsql
security definer
set search_path = atlas, public
as $$
declare
  v_me uuid := atlas.fn_shift_require_caller();
  v_slot atlas.shift_slots%rowtype;
begin
  if not atlas.fn_has_permission('supervision.give') then
    raise exception 'supervision required' using errcode = '42501';
  end if;
  if attendance_kind not in ('callout', 'no_call_no_show') then
    raise exception 'unknown attendance kind %', attendance_kind using errcode = '22023';
  end if;
  select * into v_slot from atlas.shift_slots where id = target_slot_id;
  if not found then
    raise exception 'shift not found' using errcode = 'P0002';
  end if;
  if target_person_id is null or target_person_id is distinct from v_slot.assignee_person_id then
    raise exception 'log attendance for the person on the shift' using errcode = '42501';
  end if;
  insert into atlas.shift_attendance (slot_id, person_id, kind, note, logged_by_person_id)
  values (v_slot.id, target_person_id, attendance_kind, nullif(btrim(coalesce(attendance_note, '')), ''), v_me);
  return atlas.fn_shift_recompute_standing(target_person_id);
end;
$$;

create or replace function atlas.fn_shift_offer_designation(target_person_id uuid, designation text)
returns uuid
language plpgsql
security definer
set search_path = atlas, public
as $$
declare
  v_me uuid := atlas.fn_shift_require_caller();
  v_designation text := lower(btrim(coalesce(designation, '')));
  v_id uuid;
begin
  if not atlas.fn_can_manage_tiers() then
    raise exception 'tier management requires t4 or higher' using errcode = '42501';
  end if;
  if v_designation not in ('warmline_operator', 'mentor', 'group_facilitator') then
    raise exception 'unknown designation %', designation using errcode = '22023';
  end if;
  if not exists (
    select 1 from atlas.people_tiers pt
    where pt.person_id = target_person_id
      and pt.tier_status = 'active'
      and atlas.fn_tier_rank(pt.tier_key) >= atlas.fn_tier_rank('t2b')
  ) then
    raise exception 'designations require an active tier of t2b or higher' using errcode = '42501';
  end if;
  insert into atlas.staff_notices (recipient_person_id, kind, title, body, payload, created_by_person_id)
  values (
    target_person_id,
    'designation_offer',
    'designation offered',
    v_designation,
    jsonb_build_object('designation', v_designation),
    v_me
  )
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function atlas.fn_shift_offer_secondment(
  target_person_id uuid,
  host_organization text,
  starts_on date,
  ends_on date
)
returns uuid
language plpgsql
security definer
set search_path = atlas, public
as $$
declare
  v_me uuid := atlas.fn_shift_require_caller();
  v_host text := nullif(btrim(coalesce(host_organization, '')), '');
  v_id uuid;
begin
  if not atlas.fn_has_permission('supervision.give') then
    raise exception 'supervision required' using errcode = '42501';
  end if;
  if target_person_id is null or v_host is null or starts_on is null then
    raise exception 'person, host, and start are required' using errcode = '22023';
  end if;
  if ends_on is not null and ends_on < starts_on then
    raise exception 'secondment end must be on or after the start' using errcode = '22023';
  end if;
  insert into atlas.staff_notices (recipient_person_id, kind, title, body, payload, created_by_person_id)
  values (
    target_person_id,
    'secondment_offer',
    'secondment offered',
    v_host,
    jsonb_build_object('host_organization', v_host, 'starts_on', starts_on, 'ends_on', ends_on),
    v_me
  )
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function atlas.fn_shift_respond_notice(target_notice_id uuid, accept boolean)
returns uuid
language plpgsql
security definer
set search_path = atlas, public
as $$
declare
  v_me uuid := atlas.fn_shift_require_caller();
  v_notice atlas.staff_notices%rowtype;
  v_designation text;
begin
  select * into v_notice from atlas.staff_notices where id = target_notice_id for update;
  if not found or v_notice.recipient_person_id <> v_me then
    raise exception 'that offer is not yours' using errcode = '42501';
  end if;
  if v_notice.read_at is not null and v_notice.kind in ('shift_available', 'shift_swap') then
    raise exception 'that offer is already closed' using errcode = 'P0002';
  end if;

  if v_notice.kind = 'shift_available' then
    if not coalesce(accept, false) then
      update atlas.staff_notices set read_at = now() where id = v_notice.id;
      return v_notice.id;
    end if;
    perform atlas.fn_shift_take(v_notice.subject_id);
    return v_notice.id;
  end if;

  if v_notice.kind = 'shift_swap' then
    perform atlas.fn_shift_swap_respond(v_notice.subject_id, coalesce(accept, false));
    return v_notice.id;
  end if;

  if not coalesce(accept, false) then
    update atlas.staff_notices set read_at = now() where id = v_notice.id;
    return v_notice.id;
  end if;

  if v_notice.kind = 'designation_offer' then
    v_designation := v_notice.payload ->> 'designation';
    if v_notice.created_by_person_id is null then
      raise exception 'that offer has no manager' using errcode = '42501';
    end if;
    if not exists (
      select 1 from atlas.people_tiers pt
      where pt.person_id = v_me
        and pt.tier_status = 'active'
        and atlas.fn_tier_rank(pt.tier_key) >= atlas.fn_tier_rank('t2b')
    ) then
      raise exception 'designations require an active tier of t2b or higher' using errcode = '42501';
    end if;
    insert into atlas.tier_designations (person_id, designation, granted_by, granted_at)
    values (v_me, v_designation, v_notice.created_by_person_id, now())
    on conflict on constraint tier_designations_person_id_designation_key do nothing;
    update atlas.staff_notices set read_at = now() where id = v_notice.id;
    return v_notice.id;
  end if;

  if v_notice.kind = 'secondment_offer' then
    if v_notice.created_by_person_id is null then
      raise exception 'that offer has no manager' using errcode = '42501';
    end if;
    insert into atlas.secondments (person_id, host_organization, starts_on, ends_on, status)
    values (
      v_me,
      v_notice.payload ->> 'host_organization',
      (v_notice.payload ->> 'starts_on')::date,
      nullif(v_notice.payload ->> 'ends_on', '')::date,
      'planned'
    );
    update atlas.staff_notices set read_at = now() where id = v_notice.id;
    return v_notice.id;
  end if;

  raise exception 'unknown offer kind %', v_notice.kind using errcode = '22023';
end;
$$;

-- ---------------------------------------------------------------------------
-- RLS. Selects only. Writes stay on the RPCs above.
-- ---------------------------------------------------------------------------

alter table atlas.shift_slots enable row level security;
alter table atlas.shift_swaps enable row level security;
alter table atlas.shift_unavailability enable row level security;
alter table atlas.shift_reports enable row level security;
alter table atlas.shift_day_notes enable row level security;
alter table atlas.staff_notices enable row level security;
alter table atlas.shift_attendance enable row level security;
alter table atlas.shift_schedule_standing enable row level security;

drop policy if exists shift_slots_select on atlas.shift_slots;
create policy shift_slots_select on atlas.shift_slots
  for select to authenticated
  using (
    atlas.fn_is_system_admin()
    or atlas.fn_has_permission('supervision.give')
    or assignee_person_id = atlas.fn_current_person_id()
    or (kind = 'respite' and atlas.fn_has_permission('respite_shifts.take'))
    or (kind = 'warmline' and atlas.fn_has_permission('warmline_agent.access'))
  );

drop policy if exists shift_swaps_select on atlas.shift_swaps;
create policy shift_swaps_select on atlas.shift_swaps
  for select to authenticated
  using (
    atlas.fn_is_system_admin()
    or atlas.fn_has_permission('supervision.give')
    or proposer_person_id = atlas.fn_current_person_id()
    or counterparty_person_id = atlas.fn_current_person_id()
  );

drop policy if exists shift_unavailability_select on atlas.shift_unavailability;
create policy shift_unavailability_select on atlas.shift_unavailability
  for select to authenticated
  using (
    person_id = atlas.fn_current_person_id()
    or atlas.fn_has_permission('supervision.give')
  );

drop policy if exists shift_reports_select on atlas.shift_reports;
create policy shift_reports_select on atlas.shift_reports
  for select to authenticated
  using (
    person_id = atlas.fn_current_person_id()
    or atlas.fn_has_permission('supervision.give')
  );

drop policy if exists shift_day_notes_select on atlas.shift_day_notes;
create policy shift_day_notes_select on atlas.shift_day_notes
  for select to authenticated
  using (person_id = atlas.fn_current_person_id());

drop policy if exists staff_notices_select on atlas.staff_notices;
create policy staff_notices_select on atlas.staff_notices
  for select to authenticated
  using (recipient_person_id = atlas.fn_current_person_id());

drop policy if exists shift_attendance_select on atlas.shift_attendance;
create policy shift_attendance_select on atlas.shift_attendance
  for select to authenticated
  using (
    person_id = atlas.fn_current_person_id()
    or atlas.fn_has_permission('supervision.give')
  );

drop policy if exists shift_schedule_standing_select on atlas.shift_schedule_standing;
create policy shift_schedule_standing_select on atlas.shift_schedule_standing
  for select to authenticated
  using (
    person_id = atlas.fn_current_person_id()
    or atlas.fn_has_permission('supervision.give')
  );

revoke all on table atlas.shift_slots from public, anon, authenticated;
revoke all on table atlas.shift_swaps from public, anon, authenticated;
revoke all on table atlas.shift_unavailability from public, anon, authenticated;
revoke all on table atlas.shift_reports from public, anon, authenticated;
revoke all on table atlas.shift_day_notes from public, anon, authenticated;
revoke all on table atlas.staff_notices from public, anon, authenticated;
revoke all on table atlas.shift_attendance from public, anon, authenticated;
revoke all on table atlas.shift_schedule_standing from public, anon, authenticated;

grant select on table atlas.shift_slots to authenticated, service_role;
grant select on table atlas.shift_swaps to authenticated, service_role;
grant select on table atlas.shift_unavailability to authenticated, service_role;
grant select on table atlas.shift_reports to authenticated, service_role;
grant select on table atlas.shift_day_notes to authenticated, service_role;
grant select on table atlas.staff_notices to authenticated, service_role;
grant select on table atlas.shift_attendance to authenticated, service_role;
grant select on table atlas.shift_schedule_standing to authenticated, service_role;

revoke all on function atlas.fn_shift_permission_for_kind(text) from public;
revoke all on function atlas.fn_person_has_permission(uuid, text) from public;
revoke all on function atlas.fn_shift_standing_status(uuid) from public;
revoke all on function atlas.fn_shift_person_unavailable(uuid, timestamptz, timestamptz) from public;
revoke all on function atlas.fn_shift_permission_holders(text) from public;
revoke all on function atlas.fn_shift_notify_available(uuid) from public;
revoke all on function atlas.fn_shift_recompute_standing(uuid) from public;
revoke all on function atlas.fn_shift_require_caller() from public;
revoke all on function atlas.fn_shift_assert_can_hold(uuid, text, timestamptz, timestamptz, uuid) from public;

revoke all on function atlas.fn_shift_planner_load(timestamptz, timestamptz) from public;
revoke all on function atlas.fn_shift_eligible_staff(text) from public;
revoke all on function atlas.fn_shift_publish(uuid, text, text, timestamptz, timestamptz, text, uuid, uuid) from public;
revoke all on function atlas.fn_shift_take(uuid) from public;
revoke all on function atlas.fn_shift_offer(uuid) from public;
revoke all on function atlas.fn_shift_swap_propose(uuid, uuid) from public;
revoke all on function atlas.fn_shift_swap_respond(uuid, boolean) from public;
revoke all on function atlas.fn_shift_set_unavailability(timestamptz, timestamptz, text) from public;
revoke all on function atlas.fn_shift_clear_unavailability(uuid) from public;
revoke all on function atlas.fn_shift_save_report(uuid, text, jsonb) from public;
revoke all on function atlas.fn_shift_save_day_note(date, text) from public;
revoke all on function atlas.fn_shift_log_attendance(uuid, uuid, text, text) from public;
revoke all on function atlas.fn_shift_offer_designation(uuid, text) from public;
revoke all on function atlas.fn_shift_offer_secondment(uuid, text, date, date) from public;
revoke all on function atlas.fn_shift_respond_notice(uuid, boolean) from public;

grant execute on function atlas.fn_shift_planner_load(timestamptz, timestamptz) to authenticated, service_role;
grant execute on function atlas.fn_shift_eligible_staff(text) to authenticated, service_role;
grant execute on function atlas.fn_shift_publish(uuid, text, text, timestamptz, timestamptz, text, uuid, uuid) to authenticated, service_role;
grant execute on function atlas.fn_shift_take(uuid) to authenticated, service_role;
grant execute on function atlas.fn_shift_offer(uuid) to authenticated, service_role;
grant execute on function atlas.fn_shift_swap_propose(uuid, uuid) to authenticated, service_role;
grant execute on function atlas.fn_shift_swap_respond(uuid, boolean) to authenticated, service_role;
grant execute on function atlas.fn_shift_set_unavailability(timestamptz, timestamptz, text) to authenticated, service_role;
grant execute on function atlas.fn_shift_clear_unavailability(uuid) to authenticated, service_role;
grant execute on function atlas.fn_shift_save_report(uuid, text, jsonb) to authenticated, service_role;
grant execute on function atlas.fn_shift_save_day_note(date, text) to authenticated, service_role;
grant execute on function atlas.fn_shift_log_attendance(uuid, uuid, text, text) to authenticated, service_role;
grant execute on function atlas.fn_shift_offer_designation(uuid, text) to authenticated, service_role;
grant execute on function atlas.fn_shift_offer_secondment(uuid, text, date, date) to authenticated, service_role;
grant execute on function atlas.fn_shift_respond_notice(uuid, boolean) to authenticated, service_role;

notify pgrst, 'reload schema';

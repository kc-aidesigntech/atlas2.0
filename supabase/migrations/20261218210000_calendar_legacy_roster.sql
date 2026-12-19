-- The cutover holds both rosters until all legacy rows have a canonical slot.
lock table atlas.respite_shifts, atlas.shift_slots in access exclusive mode;

alter table atlas.shift_slots
  add column completed_at timestamptz,
  add column if not exists cancelled_at timestamptz,
  add column released_by_person_id uuid references atlas.people(id) on delete set null,
  add constraint shift_slots_completion_check check (completed_at is null or status = 'covered');

alter table atlas.respite_shifts rename to respite_shifts_legacy;
revoke all on atlas.respite_shifts_legacy from public, anon, authenticated, service_role;
grant select on atlas.respite_shifts_legacy to service_role;
drop trigger trg_respite_shifts_touch_updated_at on atlas.respite_shifts_legacy;
-- The archive keeps the original holder, note, status and timestamps even if
-- the published slot is subsequently reassigned, edited, or removed.
alter table atlas.respite_shifts_legacy add column mapped_slot_id uuid;

do $$
declare
  g record;
  s atlas.shift_slots%rowtype;
  matches uuid[];
  unresolved uuid[];
  collisions uuid[];
  slot_id uuid;
  holder uuid;
  site_label text;
  notes text;
begin
  for g in
    select lower(btrim(site)) as site_key, starts_at, ends_at, person_id,
           array_agg(id order by created_at, id) as ids,
           array_agg(distinct status) as statuses,
           (array_agg(btrim(site) order by created_at, id))[1] as site,
           min(created_at) as created_at, max(updated_at) as updated_at
    from atlas.respite_shifts_legacy
    group by lower(btrim(site)), starts_at, ends_at, person_id
    order by starts_at, ends_at, lower(btrim(site)), person_id
  loop
    site_label := coalesce(nullif(g.site, ''), 'site not recorded');
    if cardinality(g.statuses) > 1 then
      raise exception 'Conflicting legacy respite statuses for one holder: legacy %, statuses %', g.ids, g.statuses;
    end if;
    holder := case when g.statuses[1] <> 'cancelled' then g.person_id end;
    if g.site_key = '' then
      select array_agg(id) into collisions from (
        select id from atlas.shift_slots where kind = 'respite' and starts_at = g.starts_at and ends_at = g.ends_at
        union all
        select id from atlas.respite_shifts_legacy where starts_at = g.starts_at and ends_at = g.ends_at and id <> g.ids[1]
      ) same_window;
      if collisions is not null then
        raise exception 'Missing site for legacy respite shift %; other bookings in that window: %', g.ids[1], collisions;
      end if;
    end if;
    -- Different assigned people are separate bookings, even at the same site
    -- and time. Only one exact holder (or one unassigned slot for a release) matches.
    select array_agg(id order by id) filter (where assignee_person_id is not distinct from holder),
           array_agg(id order by id) filter (where assignee_person_id is null or holder is null)
    into matches, unresolved from atlas.shift_slots
    where kind = 'respite' and lower(btrim(label)) = lower(site_label)
      and starts_at = g.starts_at and ends_at = g.ends_at;

    if cardinality(matches) > 1 or (matches is null and unresolved is not null) then
      raise exception 'Ambiguous respite window: legacy %, existing slots %', g.ids, coalesce(matches, unresolved);
    end if;
    if holder is null then
      -- A released row names its former holder. That does not identify a
      -- second open slot or establish whether a coworker already claimed it.
      select array_agg(id) into collisions from (
        select r.id from atlas.respite_shifts_legacy r
        where r.starts_at = g.starts_at and r.ends_at = g.ends_at and lower(btrim(r.site)) = g.site_key
          and r.person_id <> g.person_id and (r.status = 'cancelled' or matches is null)
        union all
        select x.id from atlas.shift_slots x
        where x.starts_at = g.starts_at and x.ends_at = g.ends_at and x.kind = 'respite'
          and lower(btrim(x.label)) = lower(site_label) and x.assignee_person_id = g.person_id
      ) conflicting_bookings;
      if collisions is not null then
        raise exception 'Ambiguous released respite window: legacy %, other bookings %', g.ids, collisions;
      end if;
    end if;
    slot_id := coalesce(matches[1], g.ids[1]);
    select * into s from atlas.shift_slots where id = matches[1];
    if s.id is not null and (
      holder is distinct from s.assignee_person_id
      or (g.statuses[1] = 'completed' and s.status <> 'covered')
    ) then
      raise exception 'Conflicting respite coverage: legacy %, existing slot %', g.ids, s.id;
    end if;

    -- A reused identifier is not evidence that two bookings are the same.
    select array_agg(id) into collisions from atlas.shift_slots
    where id = any(g.ids) and id is distinct from s.id;
    if collisions is not null then
      raise exception 'Legacy respite identifiers % collide with different slots %', g.ids, collisions;
    end if;
    -- Exact time duplicates under different labels, or active overlapping
    -- bookings for the same person, need a decision rather than a second slot.
    if holder is not null then
      select array_agg(id) into collisions from atlas.shift_slots
      where id <> slot_id and assignee_person_id = holder
        and ((kind = 'respite' and starts_at = g.starts_at and ends_at = g.ends_at)
          or (g.statuses[1] = 'scheduled' and g.ends_at > now() and completed_at is null
            and starts_at < g.ends_at and ends_at > g.starts_at));
      if collisions is not null then
        raise exception 'Overlapping respite assignments: legacy %, other slots %', g.ids, collisions;
      end if;
    end if;

    select string_agg(n, E'\n' order by priority, n) into notes
    from (
      select n, min(priority) as priority from (
        select s.note as n, 0 as priority
        union all
        select note, 1 from atlas.respite_shifts_legacy where id = any(g.ids)
      ) all_notes where n is not null group by n
    ) distinct_notes;
    if s.id is null then
      insert into atlas.shift_slots(
        id, kind, label, starts_at, ends_at, status, assignee_person_id,
        released_by_person_id, completed_at, note, created_at, updated_at
      ) values (
        slot_id, 'respite', site_label, g.starts_at, g.ends_at,
        case when holder is null then 'open' else 'covered' end, holder,
        case when holder is null then g.person_id end,
        case when g.statuses[1] = 'completed' then g.updated_at end, notes, g.created_at, g.updated_at
      );
    elsif notes is distinct from s.note or g.statuses[1] in ('completed', 'cancelled') then
      update atlas.shift_slots set note = notes,
        completed_at = case when g.statuses[1] = 'completed' then g.updated_at end,
        released_by_person_id = case when holder is null then g.person_id end
      where id = slot_id;
    end if;
    update atlas.respite_shifts_legacy set mapped_slot_id = slot_id where id = any(g.ids);
  end loop;
end;
$$;
alter table atlas.respite_shifts_legacy alter column mapped_slot_id set not null;
create index respite_shifts_legacy_slot_idx on atlas.respite_shifts_legacy(mapped_slot_id);

-- Existing wallet queries still receive the legacy column names. A release
-- stays in the releasing person's wallet until someone takes the open slot.
create view atlas.respite_shifts with (security_invoker = true) as
select id, coalesce(assignee_person_id, released_by_person_id) as person_id,
       label as site, starts_at, ends_at,
       case when completed_at is not null then 'completed'
            when status = 'open' then 'cancelled' else 'scheduled' end as status,
       note, created_at, updated_at
from atlas.shift_slots where kind = 'respite' and cancelled_at is null;
revoke all on atlas.respite_shifts from public, anon, authenticated, service_role;
grant select on atlas.respite_shifts to authenticated, service_role;

create function atlas.fn_shift_guard_completed() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.completed_at is not null and
    (new.completed_at, new.kind, new.status, new.assignee_person_id, new.starts_at, new.ends_at)
      is distinct from
    (old.completed_at, old.kind, old.status, old.assignee_person_id, old.starts_at, old.ends_at) then
    raise exception 'A completed shift cannot change coverage' using errcode = '55000';
  end if;
  if new.assignee_person_id is not null then new.released_by_person_id := null; end if;
  return new;
end;
$$;
create trigger trg_shift_guard_completed before update on atlas.shift_slots
for each row execute function atlas.fn_shift_guard_completed();

create function atlas.fn_shift_guard_proposed_swap() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from atlas.shift_slots where id in (new.slot_id, new.counter_slot_id) and completed_at is not null) then
    raise exception 'A completed shift cannot be swapped' using errcode = '55000';
  end if;
  return new;
end;
$$;
create trigger trg_shift_guard_proposed_swap before insert on atlas.shift_swaps
for each row when (new.status = 'proposed') execute function atlas.fn_shift_guard_proposed_swap();

create function atlas.fn_shift_close_coverage_offers(target_slot_id uuid) returns void
language sql set search_path = '' as $$
  with cancelled as (
    update atlas.shift_swaps set status = 'cancelled'
    where status = 'proposed' and (slot_id = target_slot_id or counter_slot_id = target_slot_id)
    returning id
  )
  update atlas.staff_notices set read_at = now()
  where read_at is null and (
    (kind = 'shift_available' and subject_id = target_slot_id)
    or (kind = 'shift_swap' and subject_id in (select id from cancelled))
  );
$$;
select atlas.fn_shift_close_coverage_offers(id) from atlas.shift_slots where completed_at is not null;

create function atlas.fn_respite_self_schedule(slot_label text, slot_starts timestamptz, slot_ends timestamptz, slot_note text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me uuid := atlas.fn_shift_require_caller();
  slot_id uuid;
begin
  if nullif(btrim(slot_label), '') is null or slot_starts is null or slot_ends is null or slot_ends <= slot_starts then
    raise exception 'A site, start and later end are required' using errcode = '22023';
  end if;
  perform atlas.fn_shift_assert_can_hold(me, 'respite', slot_starts, slot_ends, null);
  insert into atlas.shift_slots(kind, label, starts_at, ends_at, status, assignee_person_id, created_by_person_id, note)
  values ('respite', btrim(slot_label), slot_starts, slot_ends, 'covered', me, me, nullif(btrim(slot_note), ''))
  returning id into slot_id;
  return slot_id;
end;
$$;

create function atlas.fn_respite_finish_or_release(target_slot_id uuid, complete_shift boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := atlas.fn_shift_require_caller();
  s atlas.shift_slots%rowtype;
begin
  select * into s from atlas.shift_slots where id = target_slot_id for update;
  if s.kind is distinct from 'respite' or s.assignee_person_id is distinct from me or s.cancelled_at is not null
    or s.completed_at is not null or not atlas.fn_has_permission('respite_shifts.take') then
    raise exception 'Only the current holder can release or complete a respite shift' using errcode = '42501';
  end if;
  if complete_shift is null then raise exception 'Choose complete or release' using errcode = '22023'; end if;
  perform atlas.fn_shift_close_coverage_offers(s.id);
  if complete_shift then
    update atlas.shift_slots set completed_at = now(), status = 'covered', offered_by_person_id = null where id = s.id;
  else
    update atlas.shift_slots set status = 'open', assignee_person_id = null, offered_by_person_id = null,
      released_by_person_id = me where id = s.id;
    perform atlas.fn_shift_notify_available(s.id);
  end if;
end;
$$;

revoke all on function atlas.fn_shift_guard_completed(), atlas.fn_shift_guard_proposed_swap(),
  atlas.fn_shift_close_coverage_offers(uuid), atlas.fn_respite_self_schedule(text,timestamptz,timestamptz,text),
  atlas.fn_respite_finish_or_release(uuid,boolean) from public, anon, authenticated, service_role;
grant execute on function atlas.fn_respite_self_schedule(text,timestamptz,timestamptz,text),
  atlas.fn_respite_finish_or_release(uuid,boolean) to authenticated, service_role;

-- Only active future assignments return to the open roster on a standing change.
create or replace function atlas.fn_shift_recompute_standing(target_person_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  callouts integer;
  no_shows integer;
  sourced_miss boolean;
  previous text := atlas.fn_shift_standing_status(target_person_id);
  next_status text;
  next_reason text;
  released uuid;
begin
  select count(*) filter (where a.kind = 'callout'), count(*) filter (where a.kind = 'no_call_no_show'),
         coalesce(bool_or(a.kind = 'no_call_no_show' and s.sourced_by_person_id = target_person_id), false)
  into callouts, no_shows, sourced_miss
  from atlas.shift_attendance a join atlas.shift_slots s on s.id = a.slot_id
  where a.person_id = target_person_id;
  if previous = 'separation_recommended' or sourced_miss then
    next_status := 'separation_recommended';
    next_reason := 'no-show on a stay they sourced';
  elsif previous = 'schedule_removed' or no_shows > 0 or callouts >= 3 then
    next_status := 'schedule_removed';
    next_reason := case when no_shows > 0 then 'no-call no-show' else 'three callouts' end;
  else
    next_status := 'clear';
  end if;
  insert into atlas.shift_schedule_standing(person_id, status, reason, updated_at)
  values (target_person_id, next_status, next_reason, now())
  on conflict (person_id) do update set status = excluded.status, reason = excluded.reason, updated_at = now();

  if next_status <> 'clear' then
    for released in
      update atlas.shift_slots set status = 'open', assignee_person_id = null, offered_by_person_id = null
      where assignee_person_id = target_person_id and starts_at > now() and completed_at is null
        and status in ('covered', 'offered') and sourced_by_person_id is distinct from target_person_id
      returning id
    loop
      perform atlas.fn_shift_close_coverage_offers(released);
      perform atlas.fn_shift_notify_available(released);
    end loop;
  end if;
  return next_status;
end;
$$;

-- The coverage list excludes completion history; reports and attendance
-- still join the original slot, including after the holder completes it.
create or replace function atlas.fn_shift_planner_load(range_start timestamptz, range_end timestamptz)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := atlas.fn_shift_require_caller();
  supervise boolean := atlas.fn_has_permission('supervision.give');
  respite boolean := atlas.fn_has_permission('respite_shifts.take');
  warmline boolean := atlas.fn_has_permission('warmline_agent.access');
begin
  if range_start is null or range_end is null or range_end <= range_start then
    raise exception 'range is required' using errcode = '22023';
  end if;
  return jsonb_build_object(
    'person_id', me,
    'standing', atlas.fn_shift_standing_status(me),
    'slots', coalesce((
      select jsonb_agg(to_jsonb(row_data) order by row_data.starts_at) from (
        select s.id, s.kind, s.label, s.starts_at, s.ends_at, s.status, s.assignee_person_id,
               p.display_name as assignee_name, s.offered_by_person_id, s.sourced_by_person_id, s.note
        from atlas.shift_slots s left join atlas.people p on p.id = s.assignee_person_id
        where s.completed_at is null and s.starts_at < range_end and s.ends_at > range_start
          and (supervise or s.assignee_person_id = me or (s.kind = 'respite' and respite) or (s.kind = 'warmline' and warmline))
      ) row_data
    ), '[]'::jsonb),
    'unavailability', coalesce((
      select jsonb_agg(to_jsonb(row_data) order by row_data.starts_at) from (
        select u.id, u.starts_at, u.ends_at, u.note from atlas.shift_unavailability u
        where u.person_id = me and u.starts_at < range_end and u.ends_at > range_start
      ) row_data
    ), '[]'::jsonb),
    'swaps', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', sw.id, 'status', sw.status, 'proposer_person_id', sw.proposer_person_id, 'proposer_name', proposer.display_name,
        'counterparty_person_id', sw.counterparty_person_id, 'counterparty_name', counterparty.display_name,
        'slot_id', sw.slot_id, 'slot_label', mine.label, 'slot_starts_at', mine.starts_at,
        'counter_slot_id', sw.counter_slot_id, 'counter_label', theirs.label, 'counter_starts_at', theirs.starts_at
      ) order by sw.created_at desc)
      from atlas.shift_swaps sw join atlas.people proposer on proposer.id = sw.proposer_person_id
      join atlas.people counterparty on counterparty.id = sw.counterparty_person_id
      join atlas.shift_slots mine on mine.id = sw.slot_id join atlas.shift_slots theirs on theirs.id = sw.counter_slot_id
      where sw.status = 'proposed' and (sw.proposer_person_id = me or sw.counterparty_person_id = me or supervise)
    ), '[]'::jsonb),
    'notices', coalesce((
      select jsonb_agg(to_jsonb(row_data) order by row_data.created_at desc) from (
        select n.id, n.kind, n.subject_id, n.title, n.body, n.payload, n.read_at, n.created_at from atlas.staff_notices n
        where n.recipient_person_id = me and n.read_at is null and n.created_at > now() - interval '30 days'
      ) row_data
    ), '[]'::jsonb),
    'reports', coalesce((
      select jsonb_agg(to_jsonb(row_data) order by row_data.submitted_at desc) from (
        select r.id, r.slot_id, r.person_id, r.kind, r.will_do, r.success_measure, r.did_do, r.met_measures,
               r.stucks, r.day_mark, r.supervision_flag, r.submitted_at,
               s.label as slot_label, s.kind as slot_kind, s.starts_at, s.ends_at
        from atlas.shift_reports r join atlas.shift_slots s on s.id = r.slot_id
        where r.person_id = me or (supervise and s.starts_at < range_end and s.ends_at > range_start)
      ) row_data
    ), '[]'::jsonb),
    'day_notes', coalesce((
      select jsonb_agg(to_jsonb(row_data) order by row_data.on_date desc, row_data.created_at) from (
        select dn.id, dn.on_date, dn.body, dn.created_at from atlas.shift_day_notes dn where dn.person_id = me
      ) row_data
    ), '[]'::jsonb),
    'attendance', case when supervise then coalesce((
      select jsonb_agg(to_jsonb(row_data) order by row_data.logged_at desc) from (
        select a.id, a.slot_id, a.person_id, p.display_name as person_name, a.kind, a.note, a.logged_at
        from atlas.shift_attendance a join atlas.people p on p.id = a.person_id join atlas.shift_slots s on s.id = a.slot_id
        where s.starts_at < range_end and s.ends_at > range_start
      ) row_data
    ), '[]'::jsonb) else '[]'::jsonb end
  );
end;
$$;

notify pgrst, 'reload schema';

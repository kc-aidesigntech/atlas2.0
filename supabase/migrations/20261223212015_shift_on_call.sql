-- On-call backup beside the primary shift holder. The backup covers if the
-- primary steward cannot. Planner load returns the backup so My schedule can
-- mark those shifts. Writes go through Remote Procedure Calls (RPCs).

alter table atlas.shift_slots
  add column if not exists on_call_person_id uuid references atlas.people(id) on delete set null;

alter table atlas.shift_slots
  drop constraint if exists shift_slots_on_call_not_holder_check;
alter table atlas.shift_slots
  add constraint shift_slots_on_call_not_holder_check
  check (on_call_person_id is null or assignee_person_id is distinct from on_call_person_id);

comment on column atlas.shift_slots.on_call_person_id is
  'Backup for the primary holder. Null means the on-call seat is open.';

create index if not exists idx_shift_slots_on_call on atlas.shift_slots (on_call_person_id, starts_at);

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
               p.display_name as assignee_name, pt.tier_key as assignee_tier_key,
               s.offered_by_person_id, s.sourced_by_person_id, s.note,
               s.on_call_person_id, oc.display_name as on_call_name, oct.tier_key as on_call_tier_key
        from atlas.shift_slots s
        left join atlas.people p on p.id = s.assignee_person_id
        left join atlas.people_tiers pt on pt.person_id = s.assignee_person_id
        left join atlas.people oc on oc.id = s.on_call_person_id
        left join atlas.people_tiers oct on oct.person_id = s.on_call_person_id
        where s.completed_at is null and s.cancelled_at is null
          and s.starts_at < range_end and s.ends_at > range_start
          and (supervise or s.assignee_person_id = me or s.on_call_person_id = me
            or (s.kind = 'respite' and respite) or (s.kind = 'warmline' and warmline))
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

create or replace function atlas.fn_shift_on_call_assign(target_slot_id uuid, target_person_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := atlas.fn_shift_require_caller();
  slot atlas.shift_slots%rowtype;
begin
  if not atlas.fn_has_permission('supervision.give') then
    raise exception 'scheduling permission is required' using errcode = '42501';
  end if;
  select * into slot from atlas.v_calendar_live_slots s
    where s.id = target_slot_id for update;
  if not found then
    raise exception 'shift not found' using errcode = 'P0002';
  end if;
  if slot.completed_at is not null or slot.assignee_person_id is null then
    raise exception 'on-call needs a covered shift' using errcode = '42501';
  end if;
  if target_person_id is not null then
    if target_person_id = slot.assignee_person_id then
      raise exception 'the primary holder cannot also be on call' using errcode = '42501';
    end if;
    perform atlas.fn_shift_assert_can_hold(target_person_id, slot.kind, slot.starts_at, slot.ends_at, slot.sourced_by_person_id);
  end if;
  -- Scheduler writes or clears the backup on this covered shift.
  update atlas.shift_slots set on_call_person_id = target_person_id where id = slot.id;
  return slot.id;
end;
$$;

create or replace function atlas.fn_shift_on_call_claim(target_slot_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := atlas.fn_shift_require_caller();
  slot atlas.shift_slots%rowtype;
begin
  select * into slot from atlas.v_calendar_live_slots s
    where s.id = target_slot_id for update;
  if not found then
    raise exception 'shift not found' using errcode = 'P0002';
  end if;
  if slot.completed_at is not null or slot.status <> 'covered' or slot.assignee_person_id is null then
    raise exception 'on-call needs a covered shift' using errcode = '42501';
  end if;
  if slot.on_call_person_id is not null then
    raise exception 'that on-call seat is taken' using errcode = '42501';
  end if;
  if slot.assignee_person_id = me then
    raise exception 'the primary holder cannot also be on call' using errcode = '42501';
  end if;
  perform atlas.fn_shift_assert_can_hold(me, slot.kind, slot.starts_at, slot.ends_at, slot.sourced_by_person_id);
  -- Caller takes the open on-call seat.
  update atlas.shift_slots set on_call_person_id = me where id = slot.id;
  return slot.id;
end;
$$;

create or replace function atlas.fn_shift_on_call_release(target_slot_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := atlas.fn_shift_require_caller();
  slot atlas.shift_slots%rowtype;
begin
  select * into slot from atlas.v_calendar_live_slots s
    where s.id = target_slot_id for update;
  if not found then
    raise exception 'shift not found' using errcode = 'P0002';
  end if;
  if slot.on_call_person_id is distinct from me and not atlas.fn_has_permission('supervision.give') then
    raise exception 'only the backup or a scheduler can release on-call' using errcode = '42501';
  end if;
  -- Backup seat opens again.
  update atlas.shift_slots set on_call_person_id = null where id = slot.id;
  return slot.id;
end;
$$;

-- Taking a shift clears the taker from the on-call seat.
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
  select * into v_slot from atlas.v_calendar_live_slots where id = target_slot_id for update;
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
  update atlas.v_calendar_live_slots
  set status = 'covered', assignee_person_id = v_me, offered_by_person_id = null,
      on_call_person_id = case when on_call_person_id = v_me then null else on_call_person_id end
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

create or replace function atlas.fn_calendar_week_edit(draft_id uuid, expected_version integer, operation text,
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
  backup uuid;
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
      backup := (fields->>'on_call_person_id')::uuid;
      if lo is null or hi is null or not isfinite(hi) or hi <= lo or lo < d.range_start or lo >= d.range_end or
        label is null or coalesce(fields->>'kind','') not in ('respite','warmline') then
        raise exception 'A labelled shift must start in this week and end after its start.' using errcode='22023';
      end if;
      if holder is not null and not exists(select from atlas.people where id=holder) then
        raise exception 'Staff member not found' using errcode='22023';
      end if;
      if backup is not null and (holder is null or backup = holder or not exists(select from atlas.people where id=backup)) then
        raise exception 'On-call needs a different staff member on a covered shift.' using errcode='22023';
      end if;
      if original is null and exists(select from atlas.shift_slots where id=slot_id) then
        raise exception 'That shift is not in this week.' using errcode='22023';
      end if;
      entry := coalesce(original,'{"completed_at":null,"sourced_by_person_id":null,"note":null}') ||
        jsonb_build_object('id',slot_id,'kind',fields->>'kind','label',label,
        'starts_at',lo,'ends_at',hi,'assignee_person_id',holder,
        'on_call_person_id', backup,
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

create or replace function atlas.fn_calendar_week_publish(draft_id uuid, expected_version integer) returns uuid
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
  begin
    lock table atlas.shift_slots, atlas.shift_swaps, atlas.staff_notices in exclusive mode nowait;
  exception when lock_not_available then raise exception 'Roster is being updated. Retry publish.' using errcode='55P03';
  end;
  if d.baseline <> atlas.fn_calendar_week_baseline(d.range_start,d.range_end) then
    raise exception 'Published roster changed. Restart from the published week.' using errcode='40001';
  end if;
  for recipient in select distinct person_id from (
      select (value->>'assignee_person_id')::uuid as person_id from jsonb_each(d.edits)
        where not value ? 'removed' and value->>'assignee_person_id' is not null
      union
      select (value->>'on_call_person_id')::uuid from jsonb_each(d.edits)
        where not value ? 'removed' and value->>'on_call_person_id' is not null
    ) locked order by 1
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
      if s.on_call_person_id is not null then
        if s.assignee_person_id is null or s.on_call_person_id = s.assignee_person_id then
          raise exception 'On-call needs a different staff member on a covered shift.' using errcode='22023';
        end if;
        perform atlas.fn_shift_assert_can_hold(s.on_call_person_id,s.kind,s.starts_at,s.ends_at,s.sourced_by_person_id);
      end if;
      if d.baseline ? s.id::text then
        update atlas.shift_slots set kind=s.kind,label=s.label,starts_at=s.starts_at,ends_at=s.ends_at,status=s.status,
          assignee_person_id=s.assignee_person_id,offered_by_person_id=s.offered_by_person_id,
          on_call_person_id=s.on_call_person_id where id=s.id;
      else
        insert into atlas.shift_slots(id,kind,label,starts_at,ends_at,status,assignee_person_id,on_call_person_id,created_by_person_id)
          values(s.id,s.kind,s.label,s.starts_at,s.ends_at,s.status,s.assignee_person_id,s.on_call_person_id,d.owner_id);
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

revoke all on function atlas.fn_shift_on_call_assign(uuid, uuid) from public, anon;
revoke all on function atlas.fn_shift_on_call_claim(uuid) from public, anon;
revoke all on function atlas.fn_shift_on_call_release(uuid) from public, anon;
grant execute on function atlas.fn_shift_on_call_assign(uuid, uuid) to authenticated;
grant execute on function atlas.fn_shift_on_call_claim(uuid) to authenticated;
grant execute on function atlas.fn_shift_on_call_release(uuid) to authenticated;
grant execute on function atlas.fn_calendar_week_edit(uuid,integer,text,uuid,jsonb) to authenticated;
grant execute on function atlas.fn_calendar_week_publish(uuid,integer) to authenticated;

-- Week rows carry the backup name so the scheduler board can show the on-call seat.
create or replace function atlas.fn_calendar_week_rows(d atlas.calendar_week_drafts)
returns setof jsonb language sql stable set search_path = '' as $$
  with projected as materialized (
    select e.key, e.value, s.* from jsonb_each(d.baseline || d.edits) e
    cross join lateral jsonb_populate_record(null::atlas.shift_slots, e.value) s
  )
  select p.value || jsonb_build_object(
    'assignee_name', person.display_name,
    'on_call_name', backup.display_name,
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
  ) from projected p
    left join atlas.people person on person.id = p.assignee_person_id
    left join atlas.people backup on backup.id = p.on_call_person_id
    order by p.starts_at,p.id
$$;

notify pgrst, 'reload schema';

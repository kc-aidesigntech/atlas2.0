-- The person who offered a shift takes it back while they are still the assignee.

create or replace function atlas.fn_shift_reclaim(target_slot_id uuid)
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
  if v_slot.status <> 'offered'
    or v_slot.assignee_person_id is distinct from v_me
    or v_slot.offered_by_person_id is distinct from v_me
  then
    raise exception 'you can take back a shift you offered and still hold' using errcode = '42501';
  end if;

  -- The offer is withdrawn. The caller stays on the hook.
  update atlas.shift_slots
  set status = 'covered', offered_by_person_id = null
  where id = v_slot.id;

  update atlas.staff_notices
  set read_at = coalesce(read_at, now())
  where kind = 'shift_available' and subject_id = v_slot.id and read_at is null;

  return v_slot.id;
end;
$$;

revoke all on function atlas.fn_shift_reclaim(uuid) from public;
grant execute on function atlas.fn_shift_reclaim(uuid) to authenticated, service_role;

notify pgrst, 'reload schema';

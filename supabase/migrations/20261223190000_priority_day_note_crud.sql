-- Priority lines a person files on the shift planner. Create already exists
-- as atlas.fn_shift_save_day_note. These two commands let the author change
-- or remove a line they wrote. Row-Level Security (RLS) still lets the author
-- read only their own rows; writes stay on Remote Procedure Calls (RPCs).

create or replace function atlas.fn_shift_update_day_note(target_id uuid, body text)
returns uuid
language plpgsql
security definer
set search_path = atlas, public
as $$
declare
  v_me uuid := atlas.fn_shift_require_caller();
  v_body text := btrim(coalesce(fn_shift_update_day_note.body, ''));
  v_id uuid;
begin
  if fn_shift_update_day_note.target_id is null then
    raise exception 'priority is required' using errcode = '22023';
  end if;
  if v_body = '' then
    raise exception 'priority is required' using errcode = '22023';
  end if;
  update atlas.shift_day_notes as notes
     set body = v_body
   where notes.id = fn_shift_update_day_note.target_id
     and notes.person_id = v_me
  returning notes.id into v_id;
  if v_id is null then
    raise exception 'priority not found' using errcode = 'P0002';
  end if;
  return v_id;
end;
$$;

create or replace function atlas.fn_shift_delete_day_note(target_id uuid)
returns uuid
language plpgsql
security definer
set search_path = atlas, public
as $$
declare
  v_me uuid := atlas.fn_shift_require_caller();
  v_id uuid;
begin
  if fn_shift_delete_day_note.target_id is null then
    raise exception 'priority is required' using errcode = '22023';
  end if;
  delete from atlas.shift_day_notes as notes
   where notes.id = fn_shift_delete_day_note.target_id
     and notes.person_id = v_me
  returning notes.id into v_id;
  if v_id is null then
    raise exception 'priority not found' using errcode = 'P0002';
  end if;
  return v_id;
end;
$$;

revoke all on function atlas.fn_shift_update_day_note(uuid, text) from public;
revoke all on function atlas.fn_shift_delete_day_note(uuid) from public;
grant execute on function atlas.fn_shift_update_day_note(uuid, text) to authenticated, service_role;
grant execute on function atlas.fn_shift_delete_day_note(uuid) to authenticated, service_role;

notify pgrst, 'reload schema';

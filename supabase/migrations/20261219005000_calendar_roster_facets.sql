-- Locations and groups belong to a person's scheduling roster assignment, not to their tier or a client address.
create table atlas.calendar_roster_assignments (
  person_id uuid primary key references atlas.people(id) on delete cascade,
  work_location text check (work_location = btrim(work_location) and length(work_location) between 1 and 100),
  scheduling_group text check (scheduling_group = btrim(scheduling_group) and length(scheduling_group) between 1 and 100),
  version integer not null check (version > 0)
);
alter table atlas.calendar_roster_assignments enable row level security;
revoke all on atlas.calendar_roster_assignments from public, anon, authenticated, service_role;

create function atlas.fn_calendar_roster_facets() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform atlas.fn_calendar_scheduler();
  return (select coalesce(jsonb_agg(to_jsonb(a) order by a.person_id), '[]'::jsonb)
          from atlas.calendar_roster_assignments a);
end $$;

create function atlas.fn_calendar_set_roster_facets(
  roster_person uuid, location_name text, group_name text, expected_version integer
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  location_value text := nullif(btrim(location_name),'');
  group_value text := nullif(btrim(group_name),'');
  saved atlas.calendar_roster_assignments;
begin
  perform atlas.fn_calendar_scheduler();
  if expected_version is null or expected_version < 0 or length(location_value) > 100 or length(group_value) > 100 then
    raise exception 'Choose valid roster assignment values.' using errcode = '22023';
  end if;
  if not exists (select from atlas.shift_slots s where s.assignee_person_id = roster_person and s.cancelled_at is null)
     and not exists (select from atlas.fn_shift_eligible_staff('warmline') p where p.person_id = roster_person)
     and not exists (select from atlas.fn_shift_eligible_staff('respite') p where p.person_id = roster_person) then
    raise exception 'Choose a person on the scheduling roster.' using errcode = '22023';
  end if;
  if expected_version = 0 then
    insert into atlas.calendar_roster_assignments(person_id, work_location, scheduling_group, version)
      values (roster_person, location_value, group_value, 1)
      on conflict (person_id) do nothing returning * into saved;
  else
    update atlas.calendar_roster_assignments a
      set work_location = location_value, scheduling_group = group_value, version = a.version + 1
      where a.person_id = roster_person and a.version = expected_version returning * into saved;
  end if;
  if saved.person_id is null then
    raise exception 'Roster assignment changed. Reload roster assignments before saving.' using errcode = '40001';
  end if;
  return to_jsonb(saved);
end $$;

revoke all on function atlas.fn_calendar_roster_facets(), atlas.fn_calendar_set_roster_facets(uuid,text,text,integer)
  from public, anon, authenticated, service_role;
grant execute on function atlas.fn_calendar_roster_facets(), atlas.fn_calendar_set_roster_facets(uuid,text,text,integer)
  to authenticated;
notify pgrst,'reload schema';

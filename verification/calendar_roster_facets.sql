begin;

do $$
declare
  scheduler uuid := gen_random_uuid(); member uuid := gen_random_uuid(); other_person uuid := gen_random_uuid();
  person uuid; saved jsonb;
begin
  foreach person in array array[scheduler,member,other_person] loop
    insert into atlas.people(id,external_ref,first_name,last_name,display_name,person_type)
      values(person,person::text,'Roster','Fixture','Roster fixture','staff');
  end loop;
  insert into atlas.user_permission_exceptions(person_id,permission_id,effect)
    select scheduler,id,'allow' from atlas.permissions where permission_key='supervision.give'
    union all select member,id,'allow' from atlas.permissions where permission_key='respite_shifts.take';

  perform set_config('request.jwt.claims',jsonb_build_object('sub',scheduler,'role','authenticated')::text,true);
  set local role authenticated;
  if has_table_privilege('authenticated','atlas.calendar_roster_assignments','select')
     or has_table_privilege('authenticated','atlas.calendar_roster_assignments','update')
     or has_function_privilege('anon','atlas.fn_calendar_roster_facets()','execute') then
    raise exception 'Unexpected roster privileges';
  end if;
  saved := atlas.fn_calendar_set_roster_facets(member,' North ',' On call ',0);
  if saved->>'work_location' <> 'North' or saved->>'scheduling_group' <> 'On call' or saved->>'version' <> '1'
      or not atlas.fn_calendar_roster_facets() @> jsonb_build_array(saved) then
    raise exception 'Explicit assignments were not saved or listed';
  end if;
  begin
    perform atlas.fn_calendar_set_roster_facets(member,'Other','Stale',0);
    raise exception 'Stale assignment overwrote existing values';
  exception when serialization_failure then null; end;
  begin
    perform atlas.fn_calendar_set_roster_facets(other_person,'North','On call',0);
    raise exception 'Assignment accepted a non-roster person';
  exception when invalid_parameter_value then null; end;
  saved := atlas.fn_calendar_set_roster_facets(member,' ',null,1);
  if saved->>'work_location' is not null or saved->>'scheduling_group' is not null or saved->>'version' <> '2' then
    raise exception 'Clearing the fields did not advance the version';
  end if;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',member,'role','authenticated')::text,true);
  begin
    perform atlas.fn_calendar_roster_facets();
    raise exception 'Non-scheduler could read assignments';
  exception when insufficient_privilege then null; end;
  begin
    perform atlas.fn_calendar_set_roster_facets(member,'North','On call',2);
    raise exception 'Non-scheduler could edit assignments';
  exception when insufficient_privilege then null; end;
  reset role;
end $$;
rollback;

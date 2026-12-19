-- The single row holds one synthetic event for this database, or no event when off.
create table atlas.google_calendar_test (
  singleton boolean primary key default true check (singleton),
  generation uuid,
  event_id uuid,
  revision integer not null default 0,
  disabled_revision integer not null default 0 check (disabled_revision >= 0),
  starts_at timestamptz,
  revised_at timestamptz,
  confirmed_revision integer check (confirmed_revision = revision),
  check (
    (generation is null and event_id is null and revision = 0 and starts_at is null
      and revised_at is null and confirmed_revision is null)
    or (generation is not null and event_id is not null and revision >= 1
      and starts_at is not null and revised_at is not null)
  )
);
alter table atlas.google_calendar_test enable row level security;
revoke all on atlas.google_calendar_test from public, anon, authenticated, service_role;
insert into atlas.google_calendar_test default values;

create function atlas.fn_admin_google_calendar_test(action text, expected_generation uuid default null,
  expected_revision integer default null)
returns jsonb language plpgsql security definer set search_path = '' set timezone = 'UTC' as $$
declare
  fixture atlas.google_calendar_test%rowtype;
  activated_at timestamptz;
begin
  if atlas.fn_is_system_admin() is not true then
    raise exception 'System administrator required' using errcode = '42501';
  end if;

  if action = 'status' then
    select * into strict fixture from atlas.google_calendar_test where singleton;
  else
    if action is null or action not in ('enable', 'revise', 'confirm', 'disable') then
      raise exception 'Unknown calendar test action' using errcode = '22023';
    end if;
    select * into strict fixture from atlas.google_calendar_test where singleton for update;
    if action = 'enable' then
      if fixture.generation is not null or expected_generation is not null or coalesce(expected_revision, 0) <> fixture.disabled_revision then
        raise exception 'Calendar test changed; reload its status' using errcode = '40001';
      end if;
      activated_at := clock_timestamp();
      update atlas.google_calendar_test set generation = gen_random_uuid(), event_id = gen_random_uuid(),
        revision = 1, starts_at = date_trunc('hour', activated_at, 'UTC') + interval '1 hour',
        revised_at = activated_at where singleton returning * into fixture;
    else
      if fixture.generation is null or expected_generation is distinct from fixture.generation
        or expected_revision is distinct from fixture.revision then
        raise exception 'Calendar test changed; reload its status' using errcode = '40001';
      end if;
      case action
        when 'revise' then
          update atlas.google_calendar_test set starts_at = starts_at + interval '1 hour', revision = revision + 1,
            revised_at = clock_timestamp(), confirmed_revision = null where singleton returning * into fixture;
        when 'confirm' then
          -- The administrator reports observing this revision; a feed read never confirms it.
          update atlas.google_calendar_test set confirmed_revision = revision where singleton returning * into fixture;
        when 'disable' then
          update atlas.google_calendar_test set generation = null, event_id = null, revision = 0,
            disabled_revision = disabled_revision + 1, starts_at = null, revised_at = null, confirmed_revision = null
            where singleton returning * into fixture;
      end case;
    end if;
  end if;

  -- The off revision changes on each disable, even though no event exists in either off state.
  return jsonb_build_object('enabled', fixture.generation is not null, 'generation', fixture.generation,
    'revision', case when fixture.generation is null then fixture.disabled_revision else fixture.revision end,
    'starts_at', fixture.starts_at, 'ends_at', fixture.starts_at + interval '1 hour', 'confirmed_revision', fixture.confirmed_revision);
end
$$;

create function atlas.fn_read_google_calendar_test(p_generation uuid)
returns jsonb language sql stable security definer set search_path = '' set timezone = 'UTC' as $$
  select jsonb_build_object('id', event_id, 'sequence', revision, 'starts_at', starts_at,
    'ends_at', starts_at + interval '1 hour', 'revised_at', revised_at)
  from atlas.google_calendar_test where singleton and generation = p_generation
$$;

revoke all on function atlas.fn_admin_google_calendar_test(text, uuid, integer),
  atlas.fn_read_google_calendar_test(uuid) from public, anon, authenticated, service_role;
grant execute on function atlas.fn_admin_google_calendar_test(text, uuid, integer) to authenticated;
grant execute on function atlas.fn_read_google_calendar_test(uuid) to service_role;

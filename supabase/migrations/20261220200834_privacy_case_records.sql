-- Enrollee intakes, route assignments, timelines, route logs and per-enrollee
-- regulation review settings leave the shared configuration documents. Each
-- row is bound to one enrollee. Legacy mixed-person documents stay in place
-- and become unreadable to application roles.

create schema if not exists atlas_case_private;
revoke all on schema atlas_case_private from public, anon, authenticated;
grant usage on schema atlas_case_private to authenticated;

create function atlas_case_private.actor() returns uuid
language sql stable security definer set search_path = '' as $$
  select p.id from atlas.people p
  where p.id = atlas.fn_current_person_id() and p.external_ref = auth.uid()::text
    and p.status = 'active'
$$;
revoke all on function atlas_case_private.actor() from public, anon;
grant execute on function atlas_case_private.actor() to authenticated;

create function atlas_case_private.is_uuid(value text) returns boolean
language sql immutable set search_path = '' as $$
  select value ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
$$;
revoke all on function atlas_case_private.is_uuid(text) from public, anon;
grant execute on function atlas_case_private.is_uuid(text) to authenticated;

-- Staff read follows an active enrollment. Writes also require the existing
-- enrollee or regulation permission. The enrollee may read their own rows.
create function atlas_case_private.can_access_enrollee(target uuid, writing boolean, write_permission text)
returns boolean language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null
    and (select auth.jwt()->>'is_anonymous') is distinct from 'true'
    and atlas_case_private.actor() is not null
    and exists (
      select from atlas.enrollees e where e.id = target and (
        (select atlas.fn_is_system_admin())
        or (not writing and e.person_id = atlas_case_private.actor())
        or ((not writing or (select atlas.fn_has_permission(write_permission)))
          and exists (select from atlas.enrollments en
            where en.enrollee_id = e.id and en.status = 'active'
              and atlas.fn_can_access_enrollment_as_staff(en.id)))
      )
    );
$$;
revoke all on function atlas_case_private.can_access_enrollee(uuid, boolean, text) from public, anon;
grant execute on function atlas_case_private.can_access_enrollee(uuid, boolean, text) to authenticated;

create table atlas.enrollee_case_intakes (
  enrollee_id uuid primary key references atlas.enrollees(id) on delete cascade,
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  check (jsonb_typeof(payload) = 'object' and payload->>'enrolleeId' = enrollee_id::text)
);
create table atlas.enrollee_route_assignments (
  enrollee_id uuid primary key references atlas.enrollees(id) on delete cascade,
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  check (jsonb_typeof(payload) = 'object' and payload->>'enrolleeId' = enrollee_id::text)
);
create table atlas.enrollee_timeline_configs (
  enrollee_id uuid primary key references atlas.enrollees(id) on delete cascade,
  enrollment_id uuid references atlas.enrollments(id) on delete set null,
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  check (jsonb_typeof(payload) = 'object')
);
create table atlas.enrollee_route_log_events (
  id text primary key,
  enrollee_id uuid not null references atlas.enrollees(id) on delete cascade,
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  check (jsonb_typeof(payload) = 'object' and payload->>'id' = id and payload->>'enrolleeId' = enrollee_id::text)
);
create index enrollee_route_log_events_enrollee on atlas.enrollee_route_log_events(enrollee_id, updated_at desc);
create table atlas.enrollee_regulation_review_settings (
  enrollee_id uuid primary key references atlas.enrollees(id) on delete cascade,
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  check (jsonb_typeof(payload) = 'object' and payload->>'enrolleeId' = enrollee_id::text)
);

create table atlas_case_private.unmapped_legacy_records (
  source_key text not null,
  source_id text not null,
  payload jsonb not null,
  primary key (source_key, source_id)
);
alter table atlas_case_private.unmapped_legacy_records enable row level security;
revoke all on atlas_case_private.unmapped_legacy_records from public, anon, authenticated;

do $$
declare
  relation text;
begin
  foreach relation in array array[
    'enrollee_case_intakes','enrollee_route_assignments','enrollee_timeline_configs',
    'enrollee_route_log_events','enrollee_regulation_review_settings'
  ] loop
    execute format('alter table atlas.%I enable row level security', relation);
    execute format('revoke all on atlas.%I from public, anon, authenticated', relation);
    execute format('grant select, insert, update, delete on atlas.%I to authenticated', relation);
  end loop;
end $$;

create policy case_intake_read on atlas.enrollee_case_intakes for select to authenticated
  using (atlas_case_private.can_access_enrollee(enrollee_id, false, 'enrollee_profile.write'));
create policy case_intake_insert on atlas.enrollee_case_intakes for insert to authenticated
  with check (atlas_case_private.can_access_enrollee(enrollee_id, true, 'enrollee_profile.write'));
create policy case_intake_update on atlas.enrollee_case_intakes for update to authenticated
  using (atlas_case_private.can_access_enrollee(enrollee_id, true, 'enrollee_profile.write'))
  with check (atlas_case_private.can_access_enrollee(enrollee_id, true, 'enrollee_profile.write'));
create policy case_intake_delete on atlas.enrollee_case_intakes for delete to authenticated
  using (atlas_case_private.can_access_enrollee(enrollee_id, true, 'enrollee_profile.write'));

create policy route_assignment_read on atlas.enrollee_route_assignments for select to authenticated
  using (atlas_case_private.can_access_enrollee(enrollee_id, false, 'enrollee_profile.write'));
create policy route_assignment_insert on atlas.enrollee_route_assignments for insert to authenticated
  with check (atlas_case_private.can_access_enrollee(enrollee_id, true, 'enrollee_profile.write'));
create policy route_assignment_update on atlas.enrollee_route_assignments for update to authenticated
  using (atlas_case_private.can_access_enrollee(enrollee_id, true, 'enrollee_profile.write'))
  with check (atlas_case_private.can_access_enrollee(enrollee_id, true, 'enrollee_profile.write'));
create policy route_assignment_delete on atlas.enrollee_route_assignments for delete to authenticated
  using (atlas_case_private.can_access_enrollee(enrollee_id, true, 'enrollee_profile.write'));

create policy timeline_config_read on atlas.enrollee_timeline_configs for select to authenticated
  using (atlas_case_private.can_access_enrollee(enrollee_id, false, 'enrollee_profile.write'));
create policy timeline_config_insert on atlas.enrollee_timeline_configs for insert to authenticated
  with check (atlas_case_private.can_access_enrollee(enrollee_id, true, 'enrollee_profile.write'));
create policy timeline_config_update on atlas.enrollee_timeline_configs for update to authenticated
  using (atlas_case_private.can_access_enrollee(enrollee_id, true, 'enrollee_profile.write'))
  with check (atlas_case_private.can_access_enrollee(enrollee_id, true, 'enrollee_profile.write'));
create policy timeline_config_delete on atlas.enrollee_timeline_configs for delete to authenticated
  using (atlas_case_private.can_access_enrollee(enrollee_id, true, 'enrollee_profile.write'));

create policy route_log_read on atlas.enrollee_route_log_events for select to authenticated
  using (atlas_case_private.can_access_enrollee(enrollee_id, false, 'enrollee_profile.write'));
create policy route_log_insert on atlas.enrollee_route_log_events for insert to authenticated
  with check (atlas_case_private.can_access_enrollee(enrollee_id, true, 'enrollee_profile.write'));
create policy route_log_update on atlas.enrollee_route_log_events for update to authenticated
  using (atlas_case_private.can_access_enrollee(enrollee_id, true, 'enrollee_profile.write'))
  with check (atlas_case_private.can_access_enrollee(enrollee_id, true, 'enrollee_profile.write'));
create policy route_log_delete on atlas.enrollee_route_log_events for delete to authenticated
  using (atlas_case_private.can_access_enrollee(enrollee_id, true, 'enrollee_profile.write'));

create policy regulation_review_read on atlas.enrollee_regulation_review_settings for select to authenticated
  using (atlas_case_private.can_access_enrollee(enrollee_id, false, 'regulation_variables.write'));
create policy regulation_review_insert on atlas.enrollee_regulation_review_settings for insert to authenticated
  with check (atlas_case_private.can_access_enrollee(enrollee_id, true, 'regulation_variables.write'));
create policy regulation_review_update on atlas.enrollee_regulation_review_settings for update to authenticated
  using (atlas_case_private.can_access_enrollee(enrollee_id, true, 'regulation_variables.write'))
  with check (atlas_case_private.can_access_enrollee(enrollee_id, true, 'regulation_variables.write'));
create policy regulation_review_delete on atlas.enrollee_regulation_review_settings for delete to authenticated
  using (atlas_case_private.can_access_enrollee(enrollee_id, true, 'regulation_variables.write'));

create function atlas_case_private.keep_enrollee() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.enrollee_id is distinct from old.enrollee_id then
    raise exception 'Record subject cannot change' using errcode = '42501';
  end if;
  -- Route-log identity lives on a text key; other case tables have no id column.
  if tg_table_name = 'enrollee_route_log_events' then
    if tg_op = 'UPDATE' and new.id is distinct from old.id then
      raise exception 'Route log identity cannot change' using errcode = '42501';
    end if;
  end if;
  new.updated_at := now();
  return new;
end
$$;
revoke all on function atlas_case_private.keep_enrollee() from public, anon, authenticated;
create trigger keep_enrollee before update on atlas.enrollee_case_intakes
  for each row execute function atlas_case_private.keep_enrollee();
create trigger keep_enrollee before update on atlas.enrollee_route_assignments
  for each row execute function atlas_case_private.keep_enrollee();
create trigger keep_enrollee before update on atlas.enrollee_timeline_configs
  for each row execute function atlas_case_private.keep_enrollee();
create trigger keep_enrollee before update on atlas.enrollee_route_log_events
  for each row execute function atlas_case_private.keep_enrollee();
create trigger keep_enrollee before update on atlas.enrollee_regulation_review_settings
  for each row execute function atlas_case_private.keep_enrollee();

-- Copy a keyed document only when the suffix is a real enrollee. Ambiguous
-- keys stay in the private quarantine with the original payload.
insert into atlas.enrollee_case_intakes(enrollee_id, payload)
select e.id, d.payload || jsonb_build_object('enrolleeId', e.id::text)
from atlas.app_config_documents d
join atlas.enrollees e on e.id::text = substr(d.config_key, length('enrollee_intake:') + 1)
where d.surface = 'singlepane' and d.version = 'runtime-v1'
  and starts_with(d.config_key, 'enrollee_intake:')
  and atlas_case_private.is_uuid(substr(d.config_key, length('enrollee_intake:') + 1))
  and jsonb_typeof(d.payload) = 'object'
on conflict (enrollee_id) do nothing;

insert into atlas_case_private.unmapped_legacy_records(source_key, source_id, payload)
select d.config_key, d.id::text, d.payload
from atlas.app_config_documents d
where d.surface = 'singlepane' and d.version = 'runtime-v1'
  and starts_with(d.config_key, 'enrollee_intake:')
  and not exists (
    select from atlas.enrollee_case_intakes i
    where i.enrollee_id::text = substr(d.config_key, length('enrollee_intake:') + 1)
  );

insert into atlas.enrollee_route_assignments(enrollee_id, payload)
select e.id, d.payload || jsonb_build_object('enrolleeId', e.id::text)
from atlas.app_config_documents d
join atlas.enrollees e on e.id::text = substr(d.config_key, length('route_assignment:') + 1)
where d.surface = 'singlepane' and d.version = 'runtime-v1'
  and starts_with(d.config_key, 'route_assignment:')
  and atlas_case_private.is_uuid(substr(d.config_key, length('route_assignment:') + 1))
  and jsonb_typeof(d.payload) = 'object'
on conflict (enrollee_id) do nothing;

insert into atlas_case_private.unmapped_legacy_records(source_key, source_id, payload)
select d.config_key, d.id::text, d.payload
from atlas.app_config_documents d
where d.surface = 'singlepane' and d.version = 'runtime-v1'
  and starts_with(d.config_key, 'route_assignment:')
  and not exists (
    select from atlas.enrollee_route_assignments i
    where i.enrollee_id::text = substr(d.config_key, length('route_assignment:') + 1)
  );

insert into atlas.enrollee_timeline_configs(enrollee_id, enrollment_id, payload)
select mapped.enrollee_id, mapped.enrollment_id, mapped.payload
from (
  select distinct on (coalesce(en.enrollee_id, e.id))
    coalesce(en.enrollee_id, e.id) as enrollee_id,
    en.id as enrollment_id,
    d.payload
  from atlas.app_config_documents d
  left join atlas.enrollments en
    on d.config_key = 'timeline_config:enrollment:' || en.id::text
  left join atlas.enrollees e
    on d.config_key = 'timeline_config:enrollee:' || e.id::text
  where d.surface = 'singlepane' and d.version = 'runtime-v1'
    and starts_with(d.config_key, 'timeline_config:')
    and jsonb_typeof(d.payload) = 'object'
    and coalesce(en.enrollee_id, e.id) is not null
  order by coalesce(en.enrollee_id, e.id), (en.id is not null) desc, d.updated_at desc, d.id
) mapped
on conflict (enrollee_id) do nothing;

insert into atlas_case_private.unmapped_legacy_records(source_key, source_id, payload)
select d.config_key, d.id::text, d.payload
from atlas.app_config_documents d
where d.surface = 'singlepane' and d.version = 'runtime-v1'
  and starts_with(d.config_key, 'timeline_config:')
  and not exists (
    select from atlas.enrollee_timeline_configs t
    where d.config_key in (
      'timeline_config:enrollee:' || t.enrollee_id::text,
      'timeline_config:enrollment:' || coalesce(t.enrollment_id::text, '')
    )
  );

insert into atlas.enrollee_route_log_events(id, enrollee_id, payload)
select event->>'id', e.id, event || jsonb_build_object('enrolleeId', e.id::text)
from atlas.app_config_documents d
cross join lateral jsonb_array_elements(case when jsonb_typeof(d.payload) = 'array' then d.payload else '[]'::jsonb end) event
join atlas.enrollees e on e.id::text = event->>'enrolleeId'
where d.surface = 'singlepane' and d.config_key = 'route_logs' and d.version = 'runtime-v1'
  and nullif(event->>'id', '') is not null
  and atlas_case_private.is_uuid(event->>'enrolleeId')
on conflict (id) do nothing;

insert into atlas_case_private.unmapped_legacy_records(source_key, source_id, payload)
select 'route_logs', coalesce(event->>'id', d.id::text), event
from atlas.app_config_documents d
cross join lateral jsonb_array_elements(case when jsonb_typeof(d.payload) = 'array' then d.payload else jsonb_build_array(d.payload) end) event
where d.surface = 'singlepane' and d.config_key = 'route_logs' and d.version = 'runtime-v1'
  and not exists (select from atlas.enrollee_route_log_events r where r.id = event->>'id');

insert into atlas.enrollee_regulation_review_settings(enrollee_id, payload)
select e.id, setting.value || jsonb_build_object('enrolleeId', e.id::text)
from atlas.app_config_documents d
cross join lateral jsonb_each(case when jsonb_typeof(d.payload->'enrolleeSettings') = 'object'
  then d.payload->'enrolleeSettings' else '{}'::jsonb end) setting
join atlas.enrollees e on e.id::text = setting.key
where d.surface = 'singlepane' and d.config_key = 'regulation_review_settings' and d.version = 'runtime-v1'
  and jsonb_typeof(setting.value) = 'object'
on conflict (enrollee_id) do nothing;

insert into atlas_case_private.unmapped_legacy_records(source_key, source_id, payload)
select 'regulation_review_settings', setting.key, setting.value
from atlas.app_config_documents d
cross join lateral jsonb_each(case when jsonb_typeof(d.payload->'enrolleeSettings') = 'object'
  then d.payload->'enrolleeSettings' else '{}'::jsonb end) setting
where d.surface = 'singlepane' and d.config_key = 'regulation_review_settings' and d.version = 'runtime-v1'
  and not exists (select from atlas.enrollee_regulation_review_settings s where s.enrollee_id::text = setting.key);

-- Shared defaults keep cadence only. Per-enrollee names leave this document.
update atlas.app_config_documents
set payload = (payload - 'enrolleeSettings') || jsonb_build_object('enrolleeSettings', '{}'::jsonb)
where surface = 'singlepane' and config_key = 'regulation_review_settings' and version = 'runtime-v1'
  and payload ? 'enrolleeSettings';

-- Mixed-person and identity-bearing configuration keys stay stored and unread.
-- Each exact key has its own restrictive clause so catalog screens can evaluate it.
create policy case_record_route_logs_quarantine on atlas.app_config_documents as restrictive for all to public
  using (config_key <> 'route_logs') with check (config_key <> 'route_logs');
create policy case_record_account_settings_quarantine on atlas.app_config_documents as restrictive for all to public
  using (config_key <> 'account_settings') with check (config_key <> 'account_settings');
create policy case_record_admin_registry_quarantine on atlas.app_config_documents as restrictive for all to public
  using (config_key <> 'admin_portal_registry') with check (config_key <> 'admin_portal_registry');
create policy case_record_intake_quarantine on atlas.app_config_documents as restrictive for all to public
  using (not starts_with(config_key, 'enrollee_intake:'))
  with check (not starts_with(config_key, 'enrollee_intake:'));
create policy case_record_route_assignment_quarantine on atlas.app_config_documents as restrictive for all to public
  using (not starts_with(config_key, 'route_assignment:'))
  with check (not starts_with(config_key, 'route_assignment:'));
create policy case_record_timeline_quarantine on atlas.app_config_documents as restrictive for all to public
  using (not starts_with(config_key, 'timeline_config:'))
  with check (not starts_with(config_key, 'timeline_config:'));
create policy case_record_regulation_names_quarantine on atlas.app_config_documents as restrictive for all to public
  using (
    config_key <> 'regulation_review_settings'
    or coalesce(payload->'enrolleeSettings', '{}'::jsonb) = '{}'::jsonb
  )
  with check (
    config_key <> 'regulation_review_settings'
    or coalesce(payload->'enrolleeSettings', '{}'::jsonb) = '{}'::jsonb
  );

drop policy if exists app_config_documents_authenticated_select on atlas.app_config_documents;
drop policy if exists app_config_documents_singlepane_scoped_insert on atlas.app_config_documents;
drop policy if exists app_config_documents_singlepane_scoped_update on atlas.app_config_documents;
drop policy if exists app_config_documents_admin_write on atlas.app_config_documents;

create policy app_config_documents_scoped_select on atlas.app_config_documents
  for select to authenticated
  using (
    atlas.fn_is_system_admin()
    or config_key = 'account_settings:' || (select auth.uid())::text
    or (
      config_key <> 'account_settings'
      and not starts_with(config_key, 'account_settings:')
      and config_key <> 'admin_portal_registry'
      and not starts_with(config_key, 'partner_troubleshooting_grant:')
    )
    or (
      starts_with(config_key, 'partner_troubleshooting_grant:')
      and atlas_case_private.is_uuid(substr(config_key, length('partner_troubleshooting_grant:') + 1))
      and atlas.fn_can_access_partner_scope(substr(config_key, length('partner_troubleshooting_grant:') + 1)::uuid)
    )
  );

create policy app_config_documents_own_settings_insert on atlas.app_config_documents
  for insert to authenticated
  with check (
    surface = 'singlepane' and version = 'runtime-v1'
    and config_key = 'account_settings:' || (select auth.uid())::text
  );
create policy app_config_documents_own_settings_update on atlas.app_config_documents
  for update to authenticated
  using (
    surface = 'singlepane' and version = 'runtime-v1'
    and config_key = 'account_settings:' || (select auth.uid())::text
  )
  with check (
    surface = 'singlepane' and version = 'runtime-v1'
    and config_key = 'account_settings:' || (select auth.uid())::text
  );

create policy app_config_documents_admin_write on atlas.app_config_documents
  for all to authenticated
  using (atlas.fn_is_system_admin())
  with check (atlas.fn_is_system_admin());

create policy app_config_documents_regulation_defaults_write on atlas.app_config_documents
  for all to authenticated
  using (
    surface = 'singlepane' and version = 'runtime-v1'
    and config_key = 'regulation_review_settings'
    and (atlas.fn_is_system_admin() or atlas.fn_has_permission('regulation_variables.write'))
  )
  with check (
    surface = 'singlepane' and version = 'runtime-v1'
    and config_key = 'regulation_review_settings'
    and (atlas.fn_is_system_admin() or atlas.fn_has_permission('regulation_variables.write'))
    and coalesce(payload->'enrolleeSettings', '{}'::jsonb) = '{}'::jsonb
  );

revoke delete on atlas.app_config_documents from authenticated;

-- The admin registry remains available to a system administrator through a
-- dedicated reader so the quarantined mixed-person document is not reopened.
create function atlas.fn_admin_portal_registry()
returns jsonb language sql stable security definer set search_path = '' as $$
  select d.payload from atlas.app_config_documents d
  where atlas.fn_is_system_admin()
    and d.surface = 'singlepane' and d.config_key = 'admin_portal_registry' and d.version = 'runtime-v1'
  order by d.updated_at desc, d.id desc limit 1
$$;
create function atlas.fn_save_admin_portal_registry(p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if atlas.fn_is_system_admin() is not true then
    raise exception 'Administrator registry requires a system administrator' using errcode = '42501';
  end if;
  if jsonb_typeof(p_payload) is distinct from 'object' then
    raise exception 'Administrator registry must be an object' using errcode = '22023';
  end if;
  insert into atlas.app_config_documents(surface, config_key, version, payload)
  values ('singlepane', 'admin_portal_registry', 'runtime-v1', p_payload)
  on conflict (surface, config_key, version) do update set payload = excluded.payload, updated_at = now();
  return p_payload;
end
$$;
-- Signed-in staff receive role overlays only. People emails and custom enrollee
-- rows stay inside the administrator reader.
create function atlas.fn_workspace_role_policies()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(d.payload->'rolePolicies', '{}'::jsonb)
  from atlas.app_config_documents d
  where atlas_case_private.actor() is not null
    and d.surface = 'singlepane' and d.config_key = 'admin_portal_registry' and d.version = 'runtime-v1'
  order by d.updated_at desc, d.id desc limit 1
$$;
revoke all on function atlas.fn_admin_portal_registry(), atlas.fn_save_admin_portal_registry(jsonb),
  atlas.fn_workspace_role_policies() from public, anon;
grant execute on function atlas.fn_admin_portal_registry(), atlas.fn_save_admin_portal_registry(jsonb),
  atlas.fn_workspace_role_policies() to authenticated;

notify pgrst, 'reload schema';

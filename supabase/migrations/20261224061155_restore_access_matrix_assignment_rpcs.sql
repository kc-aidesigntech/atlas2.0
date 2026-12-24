-- Restore the many-to-many assignment Remote Procedure Calls (RPCs) and
-- atlas.partner_contact_assignments. Version 20260503182646 is recorded on
-- some hosted projects with an empty statement list, so those objects never
-- landed. Later wrappers still call the missing functions.
--
-- Also grant SELECT on atlas.route_plans and atlas.route_plan_stops.
-- Row-Level Security (RLS) policies already exist; authenticated currently
-- has no table privilege, so PostgREST answers 403 / 42501.

-- ---------------------------------------------------------------------------
-- Partner contact assignment table
-- ---------------------------------------------------------------------------

create table if not exists atlas.partner_contact_assignments (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references atlas.partners(id) on delete cascade,
  person_id uuid not null references atlas.people(id) on delete cascade,
  starts_on date not null default current_date,
  ends_on date,
  is_primary boolean not null default false,
  created_at timestamptz not null default now(),
  unique (partner_id, person_id, starts_on)
);

create index if not exists idx_partner_contact_assignments_partner
  on atlas.partner_contact_assignments(partner_id, starts_on desc);
create index if not exists idx_partner_contact_assignments_person
  on atlas.partner_contact_assignments(person_id, starts_on desc);
create unique index if not exists ux_partner_contact_assignments_active_pair
  on atlas.partner_contact_assignments(partner_id, person_id)
  where ends_on is null;
create index if not exists idx_partner_contact_assignments_active_partner
  on atlas.partner_contact_assignments (partner_id, person_id)
  where ends_on is null;

-- Copies each active partner's current primary_contact_email onto an open
-- assignment row when that person exists and no open pair is stored yet.
insert into atlas.partner_contact_assignments (partner_id, person_id, starts_on, ends_on, is_primary)
select
  part.id,
  p.id,
  current_date,
  null,
  true
from atlas.partners part
join atlas.people p
  on part.primary_contact_email is not null
 and p.email is not null
 and lower(p.email) = lower(part.primary_contact_email)
where part.is_active = true
  and not exists (
    select 1
    from atlas.partner_contact_assignments existing
    where existing.partner_id = part.id
      and existing.person_id = p.id
      and existing.ends_on is null
  );

alter table atlas.partner_contact_assignments enable row level security;

drop policy if exists partner_contact_assignments_select_scoped on atlas.partner_contact_assignments;
create policy partner_contact_assignments_select_scoped
  on atlas.partner_contact_assignments
  for select
  to authenticated
  using (
    atlas.fn_is_system_admin()
    or person_id = atlas.fn_current_person_id()
  );

revoke all on atlas.partner_contact_assignments from anon, authenticated;
grant select on atlas.partner_contact_assignments to authenticated;

drop trigger if exists trg_audit_partner_contact_assignments on atlas.partner_contact_assignments;
create trigger trg_audit_partner_contact_assignments
after insert or update or delete on atlas.partner_contact_assignments
for each row execute function atlas.fn_log_audit_with_actor();

-- The invoker view now reads open assignment rows. Column names stay the
-- same so atlas.v_dw_rls_principal_scope can keep its dependency.
create or replace view atlas.v_active_partner_contact_edges
with (security_invoker = true)
as
select
  pca.partner_id,
  part.organization_name as partner_name,
  pca.person_id as contact_person_id,
  contact.display_name as contact_name,
  contact.email as contact_email,
  pca.is_primary,
  pca.starts_on
from atlas.partner_contact_assignments pca
join atlas.partners part on part.id = pca.partner_id
join atlas.people contact on contact.id = pca.person_id
where pca.ends_on is null;

grant select on atlas.v_active_partner_contact_edges to authenticated;

-- ---------------------------------------------------------------------------
-- Many-to-many save RPCs used by Admin controls
-- ---------------------------------------------------------------------------

-- Reconciles the open navigator assignments for one enrollment.
create or replace function atlas.fn_access_matrix_save_enrollment_navigators(
  target_enrollment_id uuid,
  target_navigator_person_ids uuid[]
)
returns void
language plpgsql
security definer
set search_path = atlas, public
as $$
declare
  normalized_ids uuid[] := coalesce(target_navigator_person_ids, '{}'::uuid[]);
begin
  perform atlas.fn_require_admin_claim();

  -- Open rows whose navigator is absent from the request close with ends_on = today.
  update atlas.navigator_assignments
  set ends_on = current_date
  where enrollment_id = target_enrollment_id
    and ends_on is null
    and not (navigator_person_id = any(normalized_ids));

  insert into atlas.navigator_assignments (id, enrollment_id, navigator_person_id, starts_on, ends_on, station_id)
  select gen_random_uuid(), target_enrollment_id, ids.person_id, current_date, null, null
  from (
    select distinct person_id
    from unnest(normalized_ids) as person_id
  ) ids
  where not exists (
    select 1
    from atlas.navigator_assignments current_row
    where current_row.enrollment_id = target_enrollment_id
      and current_row.navigator_person_id = ids.person_id
      and current_row.ends_on is null
  );
end;
$$;

-- One-navigator wrapper: a null person id clears every open assignment.
create or replace function atlas.fn_access_matrix_save_enrollment_navigator(
  target_enrollment_id uuid,
  target_navigator_person_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = atlas, public
as $$
begin
  perform atlas.fn_access_matrix_save_enrollment_navigators(
    target_enrollment_id,
    case
      when target_navigator_person_id is null then '{}'::uuid[]
      else array[target_navigator_person_id]
    end
  );
end;
$$;

-- Reconciles the open supervisor assignments for one navigator.
create or replace function atlas.fn_access_matrix_save_navigator_supervisors(
  target_navigator_person_id uuid,
  target_supervisor_person_ids uuid[]
)
returns void
language plpgsql
security definer
set search_path = atlas, public
as $$
declare
  normalized_ids uuid[] := coalesce(target_supervisor_person_ids, '{}'::uuid[]);
begin
  perform atlas.fn_require_admin_claim();

  -- Open rows whose supervisor is absent from the request close with ends_on = today.
  update atlas.supervisor_navigator_assignments
  set ends_on = current_date
  where navigator_person_id = target_navigator_person_id
    and ends_on is null
    and not (supervisor_person_id = any(normalized_ids));

  insert into atlas.supervisor_navigator_assignments (id, navigator_person_id, supervisor_person_id, starts_on, ends_on)
  select gen_random_uuid(), target_navigator_person_id, ids.person_id, current_date, null
  from (
    select distinct person_id
    from unnest(normalized_ids) as person_id
  ) ids
  where not exists (
    select 1
    from atlas.supervisor_navigator_assignments current_row
    where current_row.navigator_person_id = target_navigator_person_id
      and current_row.supervisor_person_id = ids.person_id
      and current_row.ends_on is null
  );
end;
$$;

-- One-supervisor wrapper: a null person id clears every open assignment.
create or replace function atlas.fn_access_matrix_save_supervisor_assignment(
  target_navigator_person_id uuid,
  target_supervisor_person_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = atlas, public
as $$
begin
  perform atlas.fn_access_matrix_save_navigator_supervisors(
    target_navigator_person_id,
    case
      when target_supervisor_person_id is null then '{}'::uuid[]
      else array[target_supervisor_person_id]
    end
  );
end;
$$;

-- Reconciles partner contact edges, marks one primary, and writes partners.primary_contact_*.
create or replace function atlas.fn_access_matrix_save_partner_contacts(
  target_partner_id uuid,
  target_primary_contact_person_ids uuid[]
)
returns void
language plpgsql
security definer
set search_path = atlas, public
as $$
declare
  normalized_ids uuid[] := coalesce(target_primary_contact_person_ids, '{}'::uuid[]);
  selected_primary record;
begin
  perform atlas.fn_require_admin_claim();

  -- Open contact rows absent from the request close with ends_on = today.
  update atlas.partner_contact_assignments
  set ends_on = current_date, is_primary = false
  where partner_id = target_partner_id
    and ends_on is null
    and not (person_id = any(normalized_ids));

  insert into atlas.partner_contact_assignments (id, partner_id, person_id, starts_on, ends_on, is_primary)
  select gen_random_uuid(), target_partner_id, ids.person_id, current_date, null, false
  from (
    select distinct person_id
    from unnest(normalized_ids) as person_id
  ) ids
  where not exists (
    select 1
    from atlas.partner_contact_assignments existing
    where existing.partner_id = target_partner_id
      and existing.person_id = ids.person_id
      and existing.ends_on is null
  );

  update atlas.partner_contact_assignments
  set is_primary = false
  where partner_id = target_partner_id
    and ends_on is null;

  if array_length(normalized_ids, 1) is null then
    update atlas.partners
    set
      primary_contact_first_name = null,
      primary_contact_last_name = null,
      primary_contact_email = null,
      updated_at = now()
    where id = target_partner_id;
    return;
  end if;

  -- The alphabetically first remaining contact becomes the stored primary.
  select p.id, p.first_name, p.last_name, p.email
  into selected_primary
  from atlas.people p
  where p.id = any(normalized_ids)
  order by p.display_name asc nulls last, p.email asc nulls last
  limit 1;

  if selected_primary is null then
    raise exception 'primary contact person not found'
      using errcode = 'P0002';
  end if;

  update atlas.partner_contact_assignments
  set is_primary = true
  where partner_id = target_partner_id
    and person_id = selected_primary.id
    and ends_on is null;

  update atlas.partners
  set
    primary_contact_first_name = selected_primary.first_name,
    primary_contact_last_name = selected_primary.last_name,
    primary_contact_email = selected_primary.email,
    updated_at = now()
  where id = target_partner_id;
end;
$$;

-- One-contact wrapper: a null person id clears every open contact.
create or replace function atlas.fn_access_matrix_save_partner_primary_contact(
  target_partner_id uuid,
  target_primary_contact_person_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = atlas, public
as $$
begin
  perform atlas.fn_access_matrix_save_partner_contacts(
    target_partner_id,
    case
      when target_primary_contact_person_id is null then '{}'::uuid[]
      else array[target_primary_contact_person_id]
    end
  );
end;
$$;

revoke all on function atlas.fn_access_matrix_save_enrollment_navigators(uuid, uuid[]) from public;
revoke all on function atlas.fn_access_matrix_save_enrollment_navigator(uuid, uuid) from public;
revoke all on function atlas.fn_access_matrix_save_navigator_supervisors(uuid, uuid[]) from public;
revoke all on function atlas.fn_access_matrix_save_supervisor_assignment(uuid, uuid) from public;
revoke all on function atlas.fn_access_matrix_save_partner_contacts(uuid, uuid[]) from public;
revoke all on function atlas.fn_access_matrix_save_partner_primary_contact(uuid, uuid) from public;

grant execute on function atlas.fn_access_matrix_save_enrollment_navigators(uuid, uuid[]) to authenticated;
grant execute on function atlas.fn_access_matrix_save_enrollment_navigator(uuid, uuid) to authenticated;
grant execute on function atlas.fn_access_matrix_save_navigator_supervisors(uuid, uuid[]) to authenticated;
grant execute on function atlas.fn_access_matrix_save_supervisor_assignment(uuid, uuid) to authenticated;
grant execute on function atlas.fn_access_matrix_save_partner_contacts(uuid, uuid[]) to authenticated;
grant execute on function atlas.fn_access_matrix_save_partner_primary_contact(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Route-plan reads: privilege for authenticated; RLS still scopes the rows.
-- ---------------------------------------------------------------------------

grant select on atlas.route_plans to authenticated;
grant select on atlas.route_plan_stops to authenticated;

notify pgrst, 'reload schema';

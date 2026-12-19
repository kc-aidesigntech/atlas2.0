-- Pilot roster: one mock person at each Residency tier, plus the three
-- traditional enrollees. Every seeded person has atlas.people.is_pilot true.
-- atlas.fn_disable_pilot_roster sets those people inactive, cancels their
-- enrollments, and closes their assignments so go-live can hide the set.
--
-- These rows are people records, not Auth logins. No password is created.
-- Tier standing is written through atlas.fn_tier_apply.

alter table atlas.people
  add column if not exists is_pilot boolean not null default false;

comment on column atlas.people.is_pilot is
  'True for the mock tier positions and the three traditional pilot enrollees. Go-live disables every row with this mark.';

grant select (is_pilot) on atlas.people to authenticated;

-- Readers of the enrollee roster keep only people whose status is active.
create or replace view atlas.v_singlepane_enrollee_profiles as
with active_z_codes as (
  select
    ez.enrollment_id,
    array_agg(z.z_code order by z.z_code) as z_code_tags,
    jsonb_agg(
      jsonb_build_object(
        'enrolleeZCodeId', ez.id,
        'parentCode', upper('Z' || substring(z.z_code from 2 for 2)),
        'zCode', z.z_code,
        'title', z.title,
        'description', coalesce(z.description, ''),
        'isResolved', ez.is_resolved,
        'resolutionAt', ez.resolution_at,
        'resolutionPartnerId', ez.resolution_partner_id,
        'resolutionPartnerName', rp.organization_name,
        'resolutionNote', ez.resolution_note
      )
      order by z.z_code
    ) as active_z_code_details
  from atlas.enrollee_z_codes ez
  join atlas.z_codes z on z.id = ez.z_code_id
  left join atlas.partners rp on rp.id = ez.resolution_partner_id
  where ez.ended_at is null
  group by ez.enrollment_id
),
completed_parents as (
  select
    resolved_by_parent.enrollment_id,
    array_agg(resolved_by_parent.parent_code order by resolved_by_parent.parent_code) as completed_parent_codes
  from (
    select
      ez.enrollment_id,
      upper('Z' || substring(z.z_code from 2 for 2)) as parent_code
    from atlas.enrollee_z_codes ez
    join atlas.z_codes z on z.id = ez.z_code_id
    where ez.ended_at is null
    group by ez.enrollment_id, upper('Z' || substring(z.z_code from 2 for 2))
    having bool_and(coalesce(ez.is_resolved, false))
  ) resolved_by_parent
  group by resolved_by_parent.enrollment_id
)
select
  e.id as enrollee_id,
  en.id as enrollment_id,
  p.display_name as full_name,
  coalesce(e.dob::text, '') as dob,
  coalesce(e.case_id, '') as case_id,
  coalesce(p.email, '') as email,
  e.avatar_url,
  coalesce(nav.display_name, 'unassigned') as assigned_navigator,
  coalesce(az.z_code_tags, '{}'::text[]) as z_code_tags,
  en.start_date::text as enrollment_start_iso,
  en.target_duration_months,
  e.current_phase,
  coalesce(az.active_z_code_details, '[]'::jsonb) as active_z_code_details,
  coalesce(cp.completed_parent_codes, '{}'::text[]) as completed_parent_codes
from atlas.enrollments en
join atlas.enrollees e on e.id = en.enrollee_id
join atlas.people p on p.id = e.person_id
left join lateral (
  select current_assignment.navigator_person_id
  from atlas.navigator_assignments current_assignment
  where current_assignment.enrollment_id = en.id
    and current_assignment.ends_on is null
  order by current_assignment.starts_on desc, current_assignment.id desc
  limit 1
) na on true
left join atlas.people nav on nav.id = na.navigator_person_id
left join active_z_codes az on az.enrollment_id = en.id
left join completed_parents cp on cp.enrollment_id = en.id
where en.status = 'active'
  and p.status = 'active';

alter view atlas.v_singlepane_enrollee_profiles set (security_invoker = true);

create or replace view atlas.v_navigator_assigned_enrollees as
select
  na.navigator_person_id,
  en.id as enrollment_id,
  e.id as enrollee_id,
  p.display_name as enrollee_name,
  e.case_id,
  e.current_phase,
  e.avatar_url
from atlas.enrollments en
join atlas.enrollees e on e.id = en.enrollee_id
join atlas.people p on p.id = e.person_id
join lateral (
  select current_assignment.navigator_person_id
  from atlas.navigator_assignments current_assignment
  where current_assignment.enrollment_id = en.id
    and current_assignment.ends_on is null
  order by current_assignment.starts_on desc, current_assignment.id desc
  limit 1
) na on true
where en.status = 'active'
  and p.status = 'active';

alter view atlas.v_navigator_assigned_enrollees set (security_invoker = true);

create or replace function atlas.fn_list_active_enrollment_roster()
returns table (
  enrollment_id uuid,
  enrollment_status text,
  start_date date,
  target_duration_months integer,
  enrollee_id uuid,
  enrollee_person_id uuid,
  enrollee_name text,
  enrollee_email text,
  case_id text,
  current_phase text,
  county_id uuid,
  county_name text,
  dob text,
  avatar_url text,
  navigator_person_ids uuid[],
  navigator_names text[],
  assigned_navigator text,
  z_code_tags text[],
  active_z_code_details jsonb,
  completed_parent_codes text[]
)
language sql
stable
security definer
set search_path = atlas, public
as $$
  with current_person as (
    select atlas.fn_current_person_id() as person_id
  ),
  is_admin as (
    select atlas.fn_is_system_admin() as value
  ),
  accessible_enrollments as (
    select en.id as enrollment_id
    from atlas.enrollments en
    join atlas.enrollees e on e.id = en.enrollee_id
    join atlas.people p on p.id = e.person_id
    cross join is_admin ia
    where en.status = 'active'
      and p.status = 'active'
      and ia.value

    union

    select na.enrollment_id
    from atlas.navigator_assignments na
    join atlas.enrollments en on en.id = na.enrollment_id
    join atlas.enrollees e on e.id = en.enrollee_id
    join atlas.people p on p.id = e.person_id
    cross join current_person cp
    cross join is_admin ia
    where not ia.value
      and cp.person_id is not null
      and na.navigator_person_id = cp.person_id
      and na.ends_on is null
      and en.status = 'active'
      and p.status = 'active'

    union

    select na.enrollment_id
    from atlas.navigator_assignments na
    join atlas.enrollments en on en.id = na.enrollment_id
    join atlas.enrollees e on e.id = en.enrollee_id
    join atlas.people p on p.id = e.person_id
    join atlas.supervisor_navigator_assignments sna
      on sna.navigator_person_id = na.navigator_person_id
     and sna.ends_on is null
    cross join current_person cp
    cross join is_admin ia
    where not ia.value
      and cp.person_id is not null
      and sna.supervisor_person_id = cp.person_id
      and na.ends_on is null
      and en.status = 'active'
      and p.status = 'active'
  ),
  active_z_codes as (
    select
      ez.enrollment_id,
      array_agg(z.z_code order by z.z_code) as z_code_tags,
      jsonb_agg(
        jsonb_build_object(
          'enrolleeZCodeId', ez.id,
          'parentCode', upper('Z' || substring(z.z_code from 2 for 2)),
          'zCode', z.z_code,
          'title', z.title,
          'description', coalesce(z.description, ''),
          'isResolved', ez.is_resolved,
          'resolutionAt', ez.resolution_at,
          'resolutionPartnerId', ez.resolution_partner_id,
          'resolutionPartnerName', rp.organization_name,
          'resolutionNote', ez.resolution_note,
          'codeReviewStatus', ez.code_review_status,
          'confidenceLevel', ez.confidence_level
        )
        order by z.z_code
      ) as active_z_code_details
    from atlas.enrollee_z_codes ez
    join accessible_enrollments ae on ae.enrollment_id = ez.enrollment_id
    join atlas.z_codes z on z.id = ez.z_code_id
    left join atlas.partners rp on rp.id = ez.resolution_partner_id
    where ez.ended_at is null
    group by ez.enrollment_id
  ),
  completed_parents as (
    select
      resolved_by_parent.enrollment_id,
      array_agg(resolved_by_parent.parent_code order by resolved_by_parent.parent_code) as completed_parent_codes
    from (
      select
        ez.enrollment_id,
        upper('Z' || substring(z.z_code from 2 for 2)) as parent_code
      from atlas.enrollee_z_codes ez
      join accessible_enrollments ae on ae.enrollment_id = ez.enrollment_id
      join atlas.z_codes z on z.id = ez.z_code_id
      where ez.ended_at is null
      group by ez.enrollment_id, upper('Z' || substring(z.z_code from 2 for 2))
      having bool_and(coalesce(ez.is_resolved, false))
    ) resolved_by_parent
    group by resolved_by_parent.enrollment_id
  ),
  active_navigators as (
    select
      na.enrollment_id,
      array_agg(distinct na.navigator_person_id) as navigator_person_ids,
      array_agg(distinct nav.display_name order by nav.display_name) as navigator_names
    from atlas.navigator_assignments na
    join accessible_enrollments ae on ae.enrollment_id = na.enrollment_id
    left join atlas.people nav on nav.id = na.navigator_person_id
    where na.ends_on is null
    group by na.enrollment_id
  )
  select
    en.id as enrollment_id,
    en.status as enrollment_status,
    en.start_date,
    en.target_duration_months,
    e.id as enrollee_id,
    p.id as enrollee_person_id,
    p.display_name as enrollee_name,
    coalesce(p.email, '') as enrollee_email,
    e.case_id,
    e.current_phase,
    e.county_id,
    c.county_name,
    coalesce(e.dob::text, '') as dob,
    e.avatar_url,
    coalesce(active_navigators.navigator_person_ids, '{}'::uuid[]) as navigator_person_ids,
    coalesce(active_navigators.navigator_names, '{}'::text[]) as navigator_names,
    coalesce(array_to_string(active_navigators.navigator_names, ', '), 'unassigned') as assigned_navigator,
    coalesce(active_z_codes.z_code_tags, '{}'::text[]) as z_code_tags,
    coalesce(active_z_codes.active_z_code_details, '[]'::jsonb) as active_z_code_details,
    coalesce(completed_parents.completed_parent_codes, '{}'::text[]) as completed_parent_codes
  from atlas.enrollments en
  join accessible_enrollments ae on ae.enrollment_id = en.id
  join atlas.enrollees e on e.id = en.enrollee_id
  join atlas.people p on p.id = e.person_id
  left join atlas.counties c on c.id = e.county_id
  left join active_navigators on active_navigators.enrollment_id = en.id
  left join active_z_codes on active_z_codes.enrollment_id = en.id
  left join completed_parents on completed_parents.enrollment_id = en.id
  where en.status = 'active'
    and p.status = 'active';
$$;

-- Disables every person marked is_pilot. A second call leaves already inactive
-- rows as they are and returns the number of people newly set inactive.
create or replace function atlas.fn_disable_pilot_roster()
returns integer
language plpgsql
security definer
set search_path = atlas, public
as $$
declare
  v_count integer := 0;
begin
  if not atlas.fn_is_system_admin() then
    raise exception 'disabling the pilot roster requires a system administrator' using errcode = '42501';
  end if;

  update atlas.enrollments en
  set status = 'cancelled'
  from atlas.enrollees e
  join atlas.people p on p.id = e.person_id
  where en.enrollee_id = e.id
    and p.is_pilot
    and en.status = 'active';

  update atlas.navigator_assignments na
  set ends_on = current_date
  from atlas.people p
  where p.is_pilot
    and na.ends_on is null
    and (na.navigator_person_id = p.id or exists (
      select 1
      from atlas.enrollments en
      join atlas.enrollees e on e.id = en.enrollee_id
      where en.id = na.enrollment_id
        and e.person_id = p.id
    ));

  update atlas.supervisor_navigator_assignments sna
  set ends_on = current_date
  from atlas.people p
  where p.is_pilot
    and sna.ends_on is null
    and (sna.supervisor_person_id = p.id or sna.navigator_person_id = p.id);

  update atlas.people_role_assignments pra
  set ends_on = current_date - 1,
      is_primary = false
  from atlas.people p
  where p.id = pra.person_id
    and p.is_pilot
    and pra.ends_on is null;

  update atlas.people_tiers pt
  set tier_status = 'alum',
      left_at = coalesce(pt.left_at, now())
  from atlas.people p
  where p.id = pt.person_id
    and p.is_pilot
    and pt.tier_status = 'active';

  update atlas.people
  set status = 'inactive',
      updated_at = now()
  where is_pilot
    and status = 'active';

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function atlas.fn_disable_pilot_roster() from public;
grant execute on function atlas.fn_disable_pilot_roster() to authenticated;

-- Mock staff, one person per tier. Status is left alone on a re-run so a
-- disabled roster stays disabled.
insert into atlas.people (
  id, external_ref, first_name, last_name, display_name, email, person_type, status, is_pilot
)
values
  ('b1107000-0000-4000-8000-000000000001', 'pilot:tier:t1', 'Pilot', 'Candidate', 'Pilot Candidate', 'pilot.t1@pilot.atlas.local', 'staff', 'active', true),
  ('b1107000-0000-4000-8000-000000000002', 'pilot:tier:t2', 'Pilot', 'Apprentice', 'Pilot Apprentice', 'pilot.t2@pilot.atlas.local', 'staff', 'active', true),
  ('b1107000-0000-4000-8000-000000000003', 'pilot:tier:t2b', 'Pilot', 'Resident', 'Pilot Peer Resident', 'pilot.t2b@pilot.atlas.local', 'staff', 'active', true),
  ('b1107000-0000-4000-8000-000000000004', 'pilot:tier:t3', 'Pilot', 'Travel', 'Pilot Travel Peer', 'pilot.t3@pilot.atlas.local', 'staff', 'active', true),
  ('b1107000-0000-4000-8000-000000000005', 'pilot:tier:t3a', 'Pilot', 'Navigator', 'Pilot Peer Navigator', 'pilot.t3a@pilot.atlas.local', 'staff', 'active', true),
  ('b1107000-0000-4000-8000-000000000006', 'pilot:tier:t4', 'Pilot', 'Supervisor', 'Pilot Supervisor', 'pilot.t4@pilot.atlas.local', 'staff', 'active', true),
  ('b1107000-0000-4000-8000-000000000007', 'pilot:tier:t4plus', 'Pilot', 'Coordinator', 'Pilot Coordinator', 'pilot.t4plus@pilot.atlas.local', 'staff', 'active', true)
on conflict (id) do update
set display_name = excluded.display_name,
    email = excluded.email,
    is_pilot = true,
    updated_at = now();

select atlas.fn_tier_apply('b1107000-0000-4000-8000-000000000001', 't1');
select atlas.fn_tier_apply('b1107000-0000-4000-8000-000000000002', 't2');
select atlas.fn_tier_apply('b1107000-0000-4000-8000-000000000003', 't2b');
select atlas.fn_tier_apply('b1107000-0000-4000-8000-000000000004', 't3');
select atlas.fn_tier_apply('b1107000-0000-4000-8000-000000000005', 't3a');
select atlas.fn_tier_apply('b1107000-0000-4000-8000-000000000006', 't4');
select atlas.fn_tier_apply('b1107000-0000-4000-8000-000000000007', 't4plus');

insert into atlas.people (
  id, external_ref, first_name, last_name, display_name, email, phone, person_type, status, is_pilot
)
values
  ('b1107000-0000-4000-8000-000000000101', 'pilot:enrollee:sandra-morrison', 'Sandra', 'Morrison', 'Sandra Morrison', 'sandra.morrison@example.atlas', '206-555-0201', 'enrollee', 'active', true),
  ('b1107000-0000-4000-8000-000000000102', 'pilot:enrollee:marcus-thompson', 'Marcus', 'Thompson', 'Marcus Thompson', 'marcus.thompson@example.atlas', '213-555-0202', 'enrollee', 'active', true),
  ('b1107000-0000-4000-8000-000000000103', 'pilot:enrollee:elena-rodriguez', 'Elena', 'Rodriguez', 'Elena Rodriguez', 'elena.rodriguez@example.atlas', '503-555-0203', 'enrollee', 'active', true)
on conflict (id) do update
set display_name = excluded.display_name,
    email = excluded.email,
    phone = excluded.phone,
    is_pilot = true,
    updated_at = now();

insert into atlas.people_role_assignments (id, person_id, role_id, is_primary, starts_on, ends_on)
select gen_random_uuid(), p.id, r.id, true, current_date, null
from atlas.people p
join atlas.roles r on r.role_key = 'enrollee'
where p.id in (
  'b1107000-0000-4000-8000-000000000101',
  'b1107000-0000-4000-8000-000000000102',
  'b1107000-0000-4000-8000-000000000103'
)
and not exists (
  select 1
  from atlas.people_role_assignments pra
  where pra.person_id = p.id
    and pra.role_id = r.id
    and pra.ends_on is null
);

insert into atlas.enrollees (id, person_id, case_id, dob, current_phase)
values
  ('b1107000-0000-4000-8000-000000000201', 'b1107000-0000-4000-8000-000000000101', 'ATLAS-EX-001', '1989-03-15', 'regulation'),
  ('b1107000-0000-4000-8000-000000000202', 'b1107000-0000-4000-8000-000000000102', 'ATLAS-EX-002', '1995-07-22', 'readiness'),
  ('b1107000-0000-4000-8000-000000000203', 'b1107000-0000-4000-8000-000000000103', 'ATLAS-EX-003', '2001-11-08', 'renewal')
on conflict (id) do update
set case_id = excluded.case_id,
    dob = excluded.dob,
    current_phase = excluded.current_phase,
    updated_at = now();

insert into atlas.enrollments (id, enrollee_id, start_date, target_duration_months, status)
values
  ('b1107000-0000-4000-8000-000000000301', 'b1107000-0000-4000-8000-000000000201', current_date, 9, 'active'),
  ('b1107000-0000-4000-8000-000000000302', 'b1107000-0000-4000-8000-000000000202', current_date, 9, 'active'),
  ('b1107000-0000-4000-8000-000000000303', 'b1107000-0000-4000-8000-000000000203', current_date, 9, 'active')
on conflict (id) do nothing;

insert into atlas.enrollee_z_codes (enrollment_id, z_code_id, is_resolved, source, effective_at)
select v.enrollment_id, z.id, false, 'pilot_seed', current_date
from (
  values
    ('b1107000-0000-4000-8000-000000000301'::uuid, 'Z59.1'),
    ('b1107000-0000-4000-8000-000000000302'::uuid, 'Z56.2'),
    ('b1107000-0000-4000-8000-000000000303'::uuid, 'Z59.1'),
    ('b1107000-0000-4000-8000-000000000303'::uuid, 'Z56.2'),
    ('b1107000-0000-4000-8000-000000000303'::uuid, 'Z60.4')
) as v(enrollment_id, z_code)
join atlas.z_codes z on z.z_code = v.z_code
where not exists (
  select 1
  from atlas.enrollee_z_codes ez
  where ez.enrollment_id = v.enrollment_id
    and ez.z_code_id = z.id
    and ez.ended_at is null
);

insert into atlas.navigator_assignments (enrollment_id, navigator_person_id, starts_on, ends_on, station_id)
select en.id, 'b1107000-0000-4000-8000-000000000005', current_date, null, null
from atlas.enrollments en
where en.id in (
  'b1107000-0000-4000-8000-000000000301',
  'b1107000-0000-4000-8000-000000000302',
  'b1107000-0000-4000-8000-000000000303'
)
and not exists (
  select 1
  from atlas.navigator_assignments na
  where na.enrollment_id = en.id
    and na.navigator_person_id = 'b1107000-0000-4000-8000-000000000005'
    and na.ends_on is null
);

insert into atlas.supervisor_navigator_assignments (supervisor_person_id, navigator_person_id, starts_on, ends_on)
select 'b1107000-0000-4000-8000-000000000006', 'b1107000-0000-4000-8000-000000000005', current_date, null
where not exists (
  select 1
  from atlas.supervisor_navigator_assignments sna
  where sna.supervisor_person_id = 'b1107000-0000-4000-8000-000000000006'
    and sna.navigator_person_id = 'b1107000-0000-4000-8000-000000000005'
    and sna.ends_on is null
);

notify pgrst, 'reload schema';

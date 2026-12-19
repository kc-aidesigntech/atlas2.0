-- Lead monitor: a referral becomes an unowned lead, a holder of leads.engage
-- claims it, and admission creates the enrollee.
--
-- atlas.fn_intake_lead inserts the unowned lead. The public referral form calls
-- it as anon. atlas.fn_claim_lead sets the owner. atlas.fn_admit_lead checks
-- coverage and the single case agreement (SCA), writes the person, enrollee,
-- and enrollment, and sets the lead to referred.
--
-- Row-Level Security (RLS) on atlas.leads is unchanged: leads.engage reads and
-- writes. These functions are security definer and enforce that key, except
-- intake, which anon may call and which cannot set an owner.

alter table atlas.leads
  add column if not exists intake_record_id text;

create unique index if not exists leads_intake_record_id_key
  on atlas.leads (intake_record_id)
  where intake_record_id is not null;

comment on column atlas.leads.intake_record_id is
  'The public referral intake event id this lead was opened from. Null for a lead created on the leads screen.';

-- Staff updates cannot mark a lead referred. Admission does that.
create or replace function atlas.fn_upsert_lead(payload jsonb)
returns uuid
language plpgsql
security definer
set search_path = atlas, public
as $$
declare
  v_caller uuid := atlas.fn_current_person_id();
  v_payload jsonb := coalesce(payload, '{}'::jsonb);
  v_lead_id uuid := nullif(v_payload ->> 'id', '')::uuid;
  v_stage text := nullif(lower(btrim(v_payload ->> 'stage')), '');
  v_coverage text := nullif(btrim(v_payload ->> 'coverage_name'), '');
  v_sca text := nullif(lower(btrim(v_payload ->> 'sca_status')), '');
begin
  if not (atlas.fn_is_system_admin() or atlas.fn_has_permission('leads.engage')) then
    raise exception 'lead changes require leads.engage' using errcode = '42501';
  end if;
  if jsonb_typeof(v_payload) <> 'object' then
    raise exception 'payload must be a JSON object' using errcode = '22023';
  end if;
  if v_stage is not null and v_stage not in ('new', 'contacted', 'engaged', 'referred', 'closed') then
    raise exception 'unknown lead stage %', v_stage using errcode = '22023';
  end if;
  if v_stage = 'referred' then
    raise exception 'admit the lead to refer it for scheduling' using errcode = '22023';
  end if;
  if v_sca is not null and v_sca not in ('needed', 'cleared') then
    raise exception 'unknown single case agreement status %', v_sca using errcode = '22023';
  end if;

  if v_lead_id is null then
    if nullif(btrim(v_payload ->> 'display_name'), '') is null then
      raise exception 'display_name is required for a new lead' using errcode = '22023';
    end if;

    insert into atlas.leads (
      person_id, display_name, phone, email, source, stage, owner_person_id, notes, last_contact_at,
      coverage_name, insurance_number, sca_status
    )
    values (
      nullif(v_payload ->> 'person_id', '')::uuid,
      btrim(v_payload ->> 'display_name'),
      nullif(btrim(v_payload ->> 'phone'), ''),
      nullif(btrim(v_payload ->> 'email'), ''),
      nullif(btrim(v_payload ->> 'source'), ''),
      coalesce(v_stage, 'new'),
      coalesce(nullif(v_payload ->> 'owner_person_id', '')::uuid, v_caller),
      nullif(v_payload ->> 'notes', ''),
      nullif(v_payload ->> 'last_contact_at', '')::timestamptz,
      v_coverage,
      nullif(btrim(v_payload ->> 'insurance_number'), ''),
      coalesce(v_sca, case when v_coverage is not null and v_coverage <> 'uninsured' then 'needed' else null end)
    )
    returning id into v_lead_id;

    return v_lead_id;
  end if;

  if not exists (select 1 from atlas.leads l where l.id = v_lead_id) then
    raise exception 'lead not found' using errcode = 'P0002';
  end if;

  update atlas.leads l
  set
    person_id = case when v_payload ? 'person_id' then nullif(v_payload ->> 'person_id', '')::uuid else l.person_id end,
    display_name = case when v_payload ? 'display_name' then coalesce(nullif(btrim(v_payload ->> 'display_name'), ''), l.display_name) else l.display_name end,
    phone = case when v_payload ? 'phone' then nullif(btrim(v_payload ->> 'phone'), '') else l.phone end,
    email = case when v_payload ? 'email' then nullif(btrim(v_payload ->> 'email'), '') else l.email end,
    source = case when v_payload ? 'source' then nullif(btrim(v_payload ->> 'source'), '') else l.source end,
    stage = coalesce(v_stage, l.stage),
    owner_person_id = case when v_payload ? 'owner_person_id' then nullif(v_payload ->> 'owner_person_id', '')::uuid else l.owner_person_id end,
    notes = case when v_payload ? 'notes' then nullif(btrim(v_payload ->> 'notes'), '') else l.notes end,
    last_contact_at = case when v_payload ? 'last_contact_at' then nullif(v_payload ->> 'last_contact_at', '')::timestamptz else l.last_contact_at end,
    coverage_name = case when v_payload ? 'coverage_name' then v_coverage else l.coverage_name end,
    insurance_number = case when v_payload ? 'insurance_number' then nullif(btrim(v_payload ->> 'insurance_number'), '') else l.insurance_number end,
    sca_status = case
      when v_payload ? 'sca_status' then v_sca
      when v_payload ? 'coverage_name' and l.sca_status is null and v_coverage is not null and v_coverage <> 'uninsured' then 'needed'
      else l.sca_status
    end
  where l.id = v_lead_id;

  return v_lead_id;
end;
$$;

-- Opens one unowned lead from a referral. A repeated intake_record_id returns
-- the lead already opened from that referral.
create or replace function atlas.fn_intake_lead(payload jsonb)
returns uuid
language plpgsql
security definer
set search_path = atlas, public
as $$
declare
  v_payload jsonb := coalesce(payload, '{}'::jsonb);
  v_name text := nullif(btrim(v_payload ->> 'display_name'), '');
  v_coverage text := nullif(lower(btrim(v_payload ->> 'coverage_name')), '');
  v_intake text := nullif(btrim(v_payload ->> 'intake_record_id'), '');
  v_lead_id uuid;
begin
  if jsonb_typeof(v_payload) <> 'object' then
    raise exception 'payload must be a JSON object' using errcode = '22023';
  end if;
  if v_name is null then
    raise exception 'display_name is required for a new lead' using errcode = '22023';
  end if;
  if v_coverage is not null and v_coverage not in ('medicaid', 'medicare', 'private', 'uninsured', 'other') then
    raise exception 'unknown coverage plan %', v_coverage using errcode = '22023';
  end if;

  if v_intake is not null then
    select l.id into v_lead_id from atlas.leads l where l.intake_record_id = v_intake;
    if v_lead_id is not null then
      return v_lead_id;
    end if;
  end if;

  insert into atlas.leads (
    display_name, phone, email, source, stage, owner_person_id, notes,
    coverage_name, insurance_number, sca_status, intake_record_id
  )
  values (
    v_name,
    nullif(btrim(v_payload ->> 'phone'), ''),
    nullif(btrim(v_payload ->> 'email'), ''),
    nullif(btrim(v_payload ->> 'source'), ''),
    'new',
    null,
    nullif(btrim(v_payload ->> 'notes'), ''),
    v_coverage,
    nullif(btrim(v_payload ->> 'insurance_number'), ''),
    case when v_coverage is not null and v_coverage <> 'uninsured' then 'needed' else null end,
    v_intake
  )
  returning id into v_lead_id;

  return v_lead_id;
end;
$$;

-- The caller takes an unowned lead. A lead that already has an owner is left as it is
-- only when that owner is the caller.
create or replace function atlas.fn_claim_lead(lead_id uuid)
returns uuid
language plpgsql
security definer
set search_path = atlas, public
as $$
declare
  v_caller uuid := atlas.fn_current_person_id();
  v_owner uuid;
  v_stage text;
begin
  if not (atlas.fn_is_system_admin() or atlas.fn_has_permission('leads.engage')) then
    raise exception 'lead pickup requires leads.engage' using errcode = '42501';
  end if;
  if v_caller is null then
    raise exception 'lead pickup requires a signed-in person' using errcode = '42501';
  end if;

  select l.owner_person_id, l.stage into v_owner, v_stage
  from atlas.leads l
  where l.id = lead_id
  for update;

  if not found then
    raise exception 'lead not found' using errcode = 'P0002';
  end if;
  if v_stage in ('referred', 'closed') then
    raise exception 'this lead is no longer open for pickup' using errcode = '22023';
  end if;
  if v_owner is not null and v_owner <> v_caller then
    raise exception 'this lead already has an owner' using errcode = '22023';
  end if;

  update atlas.leads
  set owner_person_id = v_caller
  where id = lead_id;

  return lead_id;
end;
$$;

-- Admits one owned lead: coverage and the agreement must be ready, then the
-- person becomes an enrollee. The owner is assigned when their active tier can
-- hold an enrollee (t3a, t4, t4plus). A t2b owner leaves the enrollment unassigned.
create or replace function atlas.fn_admit_lead(lead_id uuid)
returns uuid
language plpgsql
security definer
set search_path = atlas, public
as $$
declare
  v_caller uuid := atlas.fn_current_person_id();
  v_lead atlas.leads%rowtype;
  v_first text;
  v_last text;
  v_person_id uuid;
  v_enrollee_id uuid;
  v_enrollment_id uuid;
  v_owner_tier text;
  v_case_id text;
begin
  if not (atlas.fn_is_system_admin() or atlas.fn_has_permission('leads.engage')) then
    raise exception 'lead admission requires leads.engage' using errcode = '42501';
  end if;

  select * into v_lead from atlas.leads l where l.id = lead_id for update;
  if not found then
    raise exception 'lead not found' using errcode = 'P0002';
  end if;
  if v_lead.stage = 'closed' then
    raise exception 'a closed lead cannot be admitted' using errcode = '22023';
  end if;
  if v_lead.owner_person_id is null then
    raise exception 'pick up the lead before admitting it' using errcode = '22023';
  end if;
  if v_lead.owner_person_id <> v_caller and not atlas.fn_is_system_admin() then
    raise exception 'only the lead owner can admit this lead' using errcode = '42501';
  end if;
  if v_lead.stage = 'referred' and v_lead.person_id is not null then
    return v_lead.person_id;
  end if;
  if nullif(btrim(v_lead.coverage_name), '') is null then
    raise exception 'record coverage before admitting this lead' using errcode = '22023';
  end if;
  if v_lead.coverage_name <> 'uninsured' and nullif(btrim(v_lead.insurance_number), '') is null then
    raise exception 'record the insurance number before admitting this lead' using errcode = '22023';
  end if;
  if v_lead.coverage_name <> 'uninsured' and v_lead.sca_status is distinct from 'cleared' then
    raise exception 'clear the single case agreement before admitting this lead' using errcode = '22023';
  end if;

  v_first := split_part(btrim(v_lead.display_name), ' ', 1);
  v_last := nullif(btrim(substring(btrim(v_lead.display_name) from length(v_first) + 1)), '');
  if v_last is null then
    v_last := v_first;
  end if;
  v_case_id := 'LEAD-' || upper(substr(replace(v_lead.id::text, '-', ''), 1, 8));

  if v_lead.person_id is not null then
    v_person_id := v_lead.person_id;
  else
    insert into atlas.people (
      external_ref, first_name, last_name, display_name, email, phone, person_type, status
    )
    values (
      'lead:' || v_lead.id::text,
      v_first,
      v_last,
      btrim(v_lead.display_name),
      nullif(btrim(v_lead.email), ''),
      nullif(btrim(v_lead.phone), ''),
      'enrollee',
      'active'
    )
    on conflict (external_ref) do update
    set display_name = excluded.display_name,
        email = coalesce(excluded.email, atlas.people.email),
        phone = coalesce(excluded.phone, atlas.people.phone),
        updated_at = now()
    returning id into v_person_id;
  end if;

  insert into atlas.enrollees (person_id, case_id, current_phase)
  values (v_person_id, v_case_id, 'regulation')
  on conflict (person_id) do update
  set case_id = coalesce(atlas.enrollees.case_id, excluded.case_id),
      updated_at = now()
  returning id into v_enrollee_id;

  select en.id into v_enrollment_id
  from atlas.enrollments en
  where en.enrollee_id = v_enrollee_id
    and en.status = 'active'
  order by en.created_at desc
  limit 1;

  if v_enrollment_id is null then
    insert into atlas.enrollments (enrollee_id, start_date, target_duration_months, status)
    values (v_enrollee_id, current_date, 9, 'active')
    returning id into v_enrollment_id;
  end if;

  select pt.tier_key into v_owner_tier
  from atlas.people_tiers pt
  where pt.person_id = v_lead.owner_person_id
    and pt.tier_status = 'active'
  limit 1;

  -- The assignment row is the same one fn_navigator_assign_enrollment_to_self
  -- and the supervisor assignment path write. t3a, t4, and t4plus can hold an
  -- enrollee. t2b cannot, so the enrollment stays unassigned.
  if v_owner_tier in ('t3a', 't4', 't4plus') then
    if not exists (
      select 1
      from atlas.navigator_assignments na
      where na.enrollment_id = v_enrollment_id
        and na.navigator_person_id = v_lead.owner_person_id
        and na.ends_on is null
    ) then
      insert into atlas.navigator_assignments (enrollment_id, navigator_person_id, starts_on, ends_on, station_id)
      values (v_enrollment_id, v_lead.owner_person_id, current_date, null, null);
    end if;
  end if;

  update atlas.leads
  set person_id = v_person_id,
      stage = 'referred'
  where id = v_lead.id;

  return v_person_id;
end;
$$;

revoke all on function atlas.fn_intake_lead(jsonb) from public;
grant execute on function atlas.fn_intake_lead(jsonb) to anon, authenticated;

revoke all on function atlas.fn_claim_lead(uuid) from public;
grant execute on function atlas.fn_claim_lead(uuid) to authenticated;

revoke all on function atlas.fn_admit_lead(uuid) from public;
grant execute on function atlas.fn_admit_lead(uuid) to authenticated;

-- Open referral events that are not yet leads become unowned leads.
insert into atlas.leads (
  display_name, phone, email, source, stage, owner_person_id, notes,
  coverage_name, insurance_number, sca_status, intake_record_id
)
select
  btrim(e.payload ->> 'fullName'),
  nullif(btrim(e.payload ->> 'phone'), ''),
  nullif(btrim(e.payload ->> 'email'), ''),
  nullif(btrim(e.payload ->> 'referrerOrganization'), ''),
  'new',
  null,
  nullif(btrim(concat_ws(' | ', nullif(btrim(e.payload ->> 'backgroundNotes'), ''), nullif(btrim(e.payload ->> 'referrerMessage'), ''))), ''),
  parsed.coverage_name,
  parsed.insurance_number,
  case when parsed.coverage_name is not null and parsed.coverage_name <> 'uninsured' then 'needed' else null end,
  e.external_record_id
from atlas.public_referral_intake_events e
cross join lateral (
  select
    case
      when lower(btrim(substring(coalesce(e.payload ->> 'referrerMessage', '') from 'authorized coverage: ([^|]+)')))
        in ('medicaid', 'medicare', 'private', 'uninsured', 'other')
      then lower(btrim(substring(coalesce(e.payload ->> 'referrerMessage', '') from 'authorized coverage: ([^|]+)')))
      else null
    end as coverage_name,
    nullif(btrim(substring(coalesce(e.payload ->> 'referrerMessage', '') from 'insurance number: ([^|]+)')), '') as insurance_number
) parsed
where e.event_type = 'referral'
  and coalesce(e.payload ->> 'status', 'available') in ('available', 'accepted')
  and nullif(btrim(e.payload ->> 'fullName'), '') is not null
  and not exists (
    select 1 from atlas.leads l where l.intake_record_id = e.external_record_id
  );

notify pgrst, 'reload schema';

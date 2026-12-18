-- A covered lead can be queued for a single case agreement (SCA). Clearing
-- that agreement is what lets the lead move on to admission and scheduling.

alter table atlas.leads
  add column if not exists coverage_name text,
  add column if not exists insurance_number text,
  add column if not exists sca_status text;

alter table atlas.leads drop constraint if exists leads_sca_status_check;
alter table atlas.leads
  add constraint leads_sca_status_check
  check (sca_status is null or sca_status in ('needed', 'cleared'));

comment on column atlas.leads.coverage_name is
  'Authorized coverage plan: medicaid, medicare, private, uninsured, or other.';
comment on column atlas.leads.insurance_number is
  'Member number for the named coverage plan.';
comment on column atlas.leads.sca_status is
  'needed once coverage is named (except uninsured); cleared when the single case agreement (SCA) is done.';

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
    notes = case when v_payload ? 'notes' then nullif(v_payload ->> 'notes', '') else l.notes end,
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

notify pgrst, 'reload schema';

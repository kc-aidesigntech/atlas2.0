-- Public callers receive a receipt, never an intake row or a lead identifier.
create schema if not exists atlas_referral_private;
revoke all on schema atlas_referral_private from public, anon, authenticated;
grant usage on schema atlas_referral_private to authenticated;

create function atlas_referral_private.actor() returns uuid
language sql stable security definer set search_path = '' as $$
  select p.id from atlas.people p where p.id = atlas.fn_current_person_id()
    and p.external_ref = auth.uid()::text and p.status = 'active'
$$;
revoke all on function atlas_referral_private.actor() from public, anon, authenticated;
grant execute on function atlas_referral_private.actor() to authenticated;

alter table atlas.public_referral_intake_events
  add column submitted_by_account_id uuid,
  add column claimed_by_person_id uuid references atlas.people(id) on delete set null;
create index public_referral_account_idx on atlas.public_referral_intake_events(submitted_by_account_id, submitted_at desc)
  where submitted_by_account_id is not null;

revoke all on atlas.public_referral_intake_events from public, anon, authenticated;
drop policy if exists public_referral_intake_events_insert_public on atlas.public_referral_intake_events;
drop policy if exists public_referral_intake_events_select_staff on atlas.public_referral_intake_events;
drop policy if exists public_referral_intake_events_update_staff on atlas.public_referral_intake_events;
revoke all on function atlas.fn_intake_lead(jsonb) from public, anon, authenticated;
revoke all on function atlas.fn_claim_referral_queue_to_enrollment(text,text,text,text,text,text,text,text,jsonb)
  from public, anon, authenticated;

-- Only canonical event content supplies a missing lead. Existing owners and edits remain unchanged.
create function atlas_referral_private.open_lead(record_id text, r jsonb)
returns void language plpgsql set search_path = '' as $$
declare
  coverage text := lower(btrim(case when r ? 'coverageName' then r->>'coverageName'
    else substring(r->>'referrerMessage' from '(?i)authorized coverage:\s*([^|]+)') end));
  insurance text := nullif(btrim(case when r ? 'insuranceNumber' then r->>'insuranceNumber'
    else substring(r->>'referrerMessage' from '(?i)insurance number:\s*([^|]+)') end), '');
begin
  if coverage not in ('medicaid','medicare','private','uninsured','other') then coverage := null; end if;
  insert into atlas.leads(display_name, phone, email, source, notes, coverage_name, insurance_number, sca_status, intake_record_id)
  values (btrim(r->>'fullName'), nullif(btrim(r->>'phone'), ''), nullif(btrim(r->>'email'), ''),
    coalesce(nullif(btrim(r->>'referrerOrganization'), ''), 'referral'),
    nullif(concat_ws(' | ', nullif(r->>'backgroundNotes',''), nullif(r->>'referrerMessage','')), ''),
    nullif(coverage, ''), insurance, case when nullif(coverage,'') <> 'uninsured' then 'needed' end, record_id)
  on conflict (intake_record_id) where intake_record_id is not null do nothing;
end $$;
revoke all on function atlas_referral_private.open_lead(text,jsonb) from public, anon, authenticated;

select atlas_referral_private.open_lead(e.external_record_id, e.payload)
from atlas.public_referral_intake_events e
where e.event_type = 'referral' and e.source = 'public_landing'
  and e.payload->>'status' in ('available','accepted') and nullif(btrim(e.payload->>'fullName'),'') is not null
  and not exists (select from atlas.leads l where l.intake_record_id = e.external_record_id);

create function atlas.fn_submit_public_referral(p_kind text, p_record jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  receipt text := p_record->>'id';
  person uuid;
  stored atlas.public_referral_intake_events%rowtype;
  mutable_keys text[] := array['status','claimedAtIso','claimedByNavigatorName'];
begin
  if p_kind is null or p_kind not in ('referral','partner_inquiry') or receipt is null
    or receipt !~ ('^pickup-' || case p_kind when 'referral' then 'referral' else 'inquiry' end ||
      '-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$')
    or jsonb_typeof(p_record) is distinct from 'object' or octet_length(p_record::text) > 131072
    or nullif(btrim(p_record->>'fullName'),'') is null or p_record->>'status' is distinct from 'available'
    or jsonb_typeof(p_record->'zCodeTags') is distinct from 'array'
    or nullif(p_record->>'coverageName','') not in ('medicaid','medicare','private','uninsured','other')
    or p_record - array['id','fullName','dob','caseId','email','phone','demographicsSummary','referredAtIso',
      'referrerName','referrerOrganization','backgroundNotes','referrerMessage','zCodeTags','status',
      'claimedByNavigatorName','claimedAtIso','coverageName','insuranceNumber'] <> '{}'::jsonb then
    raise exception 'Invalid referral submission' using errcode = '22023';
  end if;
  p_record := p_record || '{"claimedAtIso":null,"claimedByNavigatorName":null}'::jsonb;
  if auth.uid() is not null then person := atlas_referral_private.actor(); end if;
  insert into atlas.public_referral_intake_events(external_record_id, event_type, source, payload,
    submitted_by_account_id, submitted_by_person_id, referrer_person_id)
  values(receipt, p_kind, 'public_landing', p_record, auth.uid(), person, person)
  on conflict (external_record_id) do nothing;
  if found and exists (select from atlas.leads l where l.intake_record_id = receipt) then
    raise exception 'Submission receipt does not match' using errcode = '22023';
  end if;
  select * into strict stored from atlas.public_referral_intake_events where external_record_id = receipt for update;
  if stored.event_type <> p_kind or stored.source <> 'public_landing'
    or stored.submitted_by_account_id is distinct from auth.uid()
    or (stored.payload - mutable_keys) is distinct from (p_record - mutable_keys) then
    raise exception 'Submission receipt does not match' using errcode = '22023';
  end if;
  if p_kind = 'referral' and not exists(select from atlas.leads l where l.intake_record_id = receipt) then
    if stored.payload->>'status' not in ('available','accepted') then
      raise exception 'Incomplete historical intake requires staff review' using errcode = '22023';
    end if;
    perform atlas_referral_private.open_lead(receipt, stored.payload);
  end if;
  return true;
end $$;
revoke all on function atlas.fn_submit_public_referral(text,jsonb) from public, anon, authenticated;
grant execute on function atlas.fn_submit_public_referral(text,jsonb) to anon, authenticated;

-- Direct lead reads require both a mapped staff identity and an authorized relationship.
revoke all on atlas.leads from public, anon, authenticated;
grant select on atlas.leads to authenticated;
drop policy if exists leads_permission_select on atlas.leads;
drop policy if exists leads_self_select on atlas.leads;
drop policy if exists leads_admin_all on atlas.leads;
create policy lead_detail_owner on atlas.leads for select to authenticated using (
  (select atlas_referral_private.actor()) is not null
  and (select atlas.fn_has_permission('leads.engage'))
  and (owner_person_id = (select atlas_referral_private.actor()) or (select atlas.fn_is_system_admin()))
);

create function atlas.fn_lead_pickup_cards()
returns table(id uuid, display_name text, stage text, updated_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select l.id, l.display_name, l.stage, l.updated_at from atlas.leads l
  where atlas_referral_private.actor() is not null
    and atlas.fn_has_permission('leads.engage') and l.owner_person_id is null and l.stage not in ('closed','referred')
    and not exists (select from atlas.public_referral_intake_events e where e.external_record_id = l.intake_record_id
      and e.payload->>'status' in ('claimed','archived'))
  order by l.updated_at desc, l.id
$$;
create function atlas.fn_my_wallet_leads()
returns table(id uuid, display_name text, stage text, coverage_name text, sca_status text)
language sql stable security invoker set search_path = '' as $$
  select l.id, l.display_name, l.stage, l.coverage_name, l.sca_status from atlas.leads l
  where l.owner_person_id = atlas_referral_private.actor() and l.stage not in ('closed','referred')
  order by l.updated_at desc, l.id
$$;

create function atlas.fn_referral_pickup_cards()
returns table(record_id text, display_name text, organization text, submitted_at timestamptz, status text)
language sql stable security definer set search_path = '' as $$
  select e.external_record_id, e.payload->>'fullName', e.payload->>'referrerOrganization', e.submitted_at,
    e.payload->>'status' from atlas.public_referral_intake_events e
  left join atlas.leads l on l.intake_record_id = e.external_record_id
  where auth.uid() is not null and e.source = 'public_landing' and e.payload->>'status' <> 'archived' and (
    (e.submitted_by_account_id = auth.uid() and atlas.fn_has_permission('referral.submit'))
    or (atlas_referral_private.actor() is not null and atlas.fn_has_permission('pickup.claim') and (
      (e.payload->>'status' in ('available','accepted') and l.owner_person_id is null
        and (e.event_type = 'partner_inquiry' or l.stage not in ('closed','referred')))
      or (e.claimed_by_person_id = atlas_referral_private.actor() and e.payload->>'status' = 'claimed')
    ))
  )
  order by e.submitted_at desc, e.id limit 100
$$;

-- The original admission command still enforces coverage and creates the enrollment.
alter function atlas.fn_upsert_lead(jsonb) set schema atlas_referral_private;
alter function atlas.fn_admit_lead(uuid) set schema atlas_referral_private;
revoke all on function atlas_referral_private.fn_upsert_lead(jsonb), atlas_referral_private.fn_admit_lead(uuid)
  from public, anon, authenticated;
create function atlas.fn_upsert_lead(payload jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me uuid := atlas_referral_private.actor();
  owner uuid;
begin
  if auth.uid() is null or me is null or atlas.fn_has_permission('leads.engage') is not true then
    raise exception 'Lead access denied' using errcode = '42501';
  end if;
  if nullif(payload->>'id','') is not null then
    select l.owner_person_id into owner from atlas.leads l where l.id = (payload->>'id')::uuid for update;
    if not found or (owner is distinct from me and atlas.fn_is_system_admin() is not true) then
      raise exception 'Pick up the lead before editing it' using errcode = '42501';
    end if;
  end if;
  if nullif(payload->>'id','') is not null and payload ? 'owner_person_id' and nullif(payload->>'owner_person_id','')::uuid is distinct from me
    and atlas.fn_is_system_admin() is not true then
    raise exception 'Lead reassignment denied' using errcode = '42501';
  end if;
  if payload ? 'person_id' and atlas.fn_is_system_admin() is not true then
    raise exception 'Lead identity changes denied' using errcode = '42501';
  end if;
  return atlas_referral_private.fn_upsert_lead(payload);
end $$;
create function atlas.fn_admit_lead(lead_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
begin
  if atlas_referral_private.actor() is null or atlas.fn_has_permission('leads.engage') is not true then
    raise exception 'Lead access denied' using errcode = '42501';
  end if;
  if not exists (select from atlas.leads l where l.id = lead_id and
    (l.owner_person_id = atlas_referral_private.actor() or atlas.fn_is_system_admin())) then
    raise exception 'Lead admission denied' using errcode = '42501';
  end if;
  return atlas_referral_private.fn_admit_lead(lead_id);
end $$;

-- Both pickup screens lock the event before the lead and assign the same person.
create or replace function atlas.fn_claim_lead(lead_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me uuid := atlas_referral_private.actor();
  receipt text;
  event_status text;
  event_owner uuid;
begin
  if auth.uid() is null or me is null or atlas.fn_has_permission('leads.engage') is not true then
    raise exception 'Lead pickup denied' using errcode = '42501';
  end if;
  select l.intake_record_id into receipt from atlas.leads l where l.id = lead_id;
  if receipt is not null then
    select e.payload->>'status', e.claimed_by_person_id into event_status, event_owner
    from atlas.public_referral_intake_events e where e.external_record_id = receipt for update;
    if event_status = 'archived' or (event_status = 'claimed' and event_owner is distinct from me) then
      raise exception 'Lead is unavailable' using errcode = '42501';
    end if;
  end if;
  update atlas.leads l set owner_person_id = me where l.id = lead_id
    and (l.owner_person_id is null or l.owner_person_id = me) and l.stage not in ('closed','referred');
  if not found then raise exception 'Lead is unavailable' using errcode = '42501'; end if;
  if receipt is not null and event_status is distinct from 'claimed' then
    update atlas.public_referral_intake_events e set claimed_by_person_id = me,
      payload = e.payload || jsonb_build_object('status','claimed','claimedAtIso',now())
      where e.external_record_id = receipt;
  end if;
  return lead_id;
end $$;
create function atlas.fn_set_referral_pickup_status(p_record_id text, p_status text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  me uuid := atlas_referral_private.actor();
  e atlas.public_referral_intake_events%rowtype;
  lead atlas.leads%rowtype;
begin
  if auth.uid() is null or me is null or atlas.fn_has_permission('pickup.claim') is not true then
    raise exception 'Referral pickup denied' using errcode = '42501';
  end if;
  if p_status is null or p_status not in ('accepted','archived','claimed') then
    raise exception 'Invalid pickup action' using errcode = '22023';
  end if;
  select * into e from atlas.public_referral_intake_events where external_record_id = p_record_id and source = 'public_landing' for update;
  if not found then raise exception 'Referral is unavailable' using errcode = '42501'; end if;
  if e.payload->>'status' = p_status and e.claimed_by_person_id = me then return true; end if;
  if coalesce(e.payload->>'status','') not in ('available','accepted') then
    raise exception 'Referral is unavailable' using errcode = '42501';
  end if;
  if e.event_type = 'referral' then
    select * into lead from atlas.leads where intake_record_id = p_record_id for update;
    if not found or (lead.owner_person_id is not null and lead.owner_person_id <> me) then
      raise exception 'Referral is unavailable' using errcode = '42501';
    end if;
    if p_status = 'claimed' then perform atlas.fn_claim_lead(lead.id); return true; end if;
    if lead.stage in ('referred','closed') then raise exception 'Lead is no longer open' using errcode = '22023'; end if;
    if p_status = 'archived' then update atlas.leads set stage = 'closed' where id = lead.id; end if;
  end if;
  update atlas.public_referral_intake_events set payload = payload || jsonb_build_object('status',p_status),
    claimed_by_person_id = case when p_status in ('claimed','archived') then me else null end
    where external_record_id = p_record_id;
  return true;
end $$;

-- Legacy proofs sort object keys and preserve every field and array element.
create function atlas_referral_private.canonical_json(v jsonb)
returns text language sql immutable strict set search_path = '' as $$
  select case jsonb_typeof(v)
    when 'object' then (select '{'||coalesce(string_agg(to_json(k)::text||':'||atlas_referral_private.canonical_json(x),',' order by k collate "C"),'')||'}' from jsonb_each(v) as t(k,x))
    when 'array' then (select '['||coalesce(string_agg(atlas_referral_private.canonical_json(x),',' order by n),'')||']' from jsonb_array_elements(v) with ordinality as t(x,n))
    else v::text end
$$;
revoke all on function atlas_referral_private.canonical_json(jsonb) from public, anon, authenticated;

-- A custodian supplies a verified open legacy referral through a protected database connection.
-- No application role can call this repair, and no submitter identity is inferred from the device.
create function atlas_referral_private.restore_verified_device_referral(p_record jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  receipt text := p_record->>'id';
  kind text;
  original atlas.public_referral_intake_events%rowtype;
begin
  kind := case when receipt ~ '^pickup-referral-[a-z0-9]+$' then 'referral'
               when receipt ~ '^pickup-inquiry-[a-z0-9]+$' then 'partner_inquiry' end;
  if kind is null or nullif(btrim(p_record->>'fullName'),'') is null
    or coalesce(p_record->>'status','') not in ('available','accepted') then
    raise exception 'Ambiguous or terminal legacy record requires individual review' using errcode = '22023';
  end if;
  insert into atlas.public_referral_intake_events(external_record_id,event_type,source,payload)
    values(receipt, kind, 'public_landing', p_record) on conflict (external_record_id) do nothing;
  if found and exists(select from atlas.leads l where l.intake_record_id = receipt) then
    raise exception 'Unlinked existing lead requires individual review' using errcode = '22023';
  end if;
  select * into strict original from atlas.public_referral_intake_events e where e.external_record_id = receipt for update;
  if original.payload <> p_record or original.event_type <> kind or original.source <> 'public_landing' then
    raise exception 'Conflicting legacy intake requires individual review' using errcode = '22023';
  end if;
  if kind = 'referral' then perform atlas_referral_private.open_lead(receipt, original.payload); end if;
end $$;
revoke all on function atlas_referral_private.restore_verified_device_referral(jsonb) from public, anon, authenticated, service_role;

create function atlas.fn_confirm_legacy_referral(p_record_id text, p_digest text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
begin
  if atlas_referral_private.actor() is null or atlas.fn_is_system_admin() is not true then
    raise exception 'Reconciliation requires a coordinator' using errcode = '42501';
  end if;
  return exists(select from atlas.public_referral_intake_events e where e.external_record_id = p_record_id
    and e.source = 'public_landing' and encode(sha256(convert_to(atlas_referral_private.canonical_json(e.payload),'UTF8')),'hex') = p_digest
    and e.event_type = case when starts_with(p_record_id,'pickup-inquiry-') then 'partner_inquiry'
      when starts_with(p_record_id,'pickup-referral-') then 'referral' end
    and (e.event_type = 'partner_inquiry' or exists (select from atlas.leads l where l.intake_record_id = e.external_record_id)));
end $$;

revoke all on function atlas.fn_lead_pickup_cards(), atlas.fn_my_wallet_leads(), atlas.fn_referral_pickup_cards(),
  atlas.fn_upsert_lead(jsonb), atlas.fn_admit_lead(uuid), atlas.fn_claim_lead(uuid),
  atlas.fn_set_referral_pickup_status(text,text), atlas.fn_confirm_legacy_referral(text,text) from public, anon, authenticated;
grant execute on function atlas.fn_lead_pickup_cards(), atlas.fn_my_wallet_leads(), atlas.fn_referral_pickup_cards(),
  atlas.fn_upsert_lead(jsonb), atlas.fn_admit_lead(uuid), atlas.fn_claim_lead(uuid),
  atlas.fn_set_referral_pickup_status(text,text), atlas.fn_confirm_legacy_referral(text,text) to authenticated;
notify pgrst, 'reload schema';

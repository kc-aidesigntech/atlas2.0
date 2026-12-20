-- Neither key grants a tier access by default. Existing permission assignments,
-- per-person exceptions, and the system administrator check remain authoritative.
insert into atlas.permissions (permission_key, description)
values
  ('scribe.process', 'Send encounter transcription and note requests through the approved Scribe processor.'),
  ('alayacare.read', 'Request caller-scoped records from the approved AlayaCare broker.')
on conflict (permission_key) do nothing;

-- A verified session must also map to this active person, not just match a display name or email.
create or replace function atlas.fn_can_use_processor(target_permission_key text)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null
    and exists (select from atlas.people p where p.id = atlas.fn_current_person_id()
      and p.external_ref = auth.uid()::text and p.status = 'active')
    and target_permission_key in ('pickup.claim', 'supervision.give', 'scribe.process', 'alayacare.read')
    and atlas.fn_has_permission(target_permission_key) is true
$$;
revoke all on function atlas.fn_can_use_processor(text) from public, anon, authenticated;
grant execute on function atlas.fn_can_use_processor(text) to authenticated;

-- After admission, only the authorized owner (or system administrator) with enrollment
-- access can read these source fields. Legacy messages can also contain contact and
-- insurance fields; only their category segment is returned, never the whole message.
create or replace function atlas.fn_admitted_referral_inference(p_lead_id uuid)
returns table (enrollment_id uuid, situation_categories text[], background_notes text)
language sql stable security definer set search_path = '' as $$
  select en.id, case
    when jsonb_typeof(e.payload->'zCodeTags') = 'array' and e.payload->'zCodeTags' <> '[]'::jsonb then
      array(select jsonb_array_elements_text(e.payload->'zCodeTags'))
    else regexp_split_to_array(coalesce(substring(e.payload->>'referrerMessage'
      from '(?i)(?:^|\|)\s*situation categories:\s*([^|]*)'), ''), '\s*,\s*')
    end, coalesce(e.payload->>'backgroundNotes', '')
  from atlas.leads l
  join atlas.public_referral_intake_events e on e.external_record_id = l.intake_record_id
    and e.event_type = 'referral' and e.source = 'public_landing'
  join atlas.enrollees pe on pe.person_id = l.person_id
  join atlas.enrollments en on en.enrollee_id = pe.id and en.status = 'active'
  where l.id = p_lead_id and l.stage = 'referred' and l.owner_person_id is not null
    and atlas.fn_can_use_processor('pickup.claim')
    and (l.owner_person_id = atlas.fn_current_person_id() or atlas.fn_is_system_admin())
    and atlas.fn_can_access_enrollment_as_staff(en.id)
    and not exists (select from atlas.enrollee_z_codes z where z.enrollment_id = en.id
      and z.source in ('atlas_referral_local', 'atlas_referral_processor'))
  order by en.created_at desc, en.id limit 1
$$;
revoke all on function atlas.fn_admitted_referral_inference(uuid) from public, anon, authenticated;
grant execute on function atlas.fn_admitted_referral_inference(uuid) to authenticated;
notify pgrst, 'reload schema';

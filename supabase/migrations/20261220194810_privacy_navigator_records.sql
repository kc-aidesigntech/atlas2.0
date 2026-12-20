-- Intentional Peer Support (IPS) and Connect, Recognize, Encourage, Acknowledge,
-- Train, and Empower (C.R.E.A.T.E.) records. Existing display names are labels,
-- not evidence of who wrote a record: the new identity columns stay null on old rows.
-- Row-Level Security (RLS) and Remote Procedure Calls (RPCs) below use the bound
-- account identity, not those labels.
create schema atlas_navigator_private;
revoke all on schema atlas_navigator_private from public, anon, authenticated;
grant usage on schema atlas_navigator_private to authenticated;

create function atlas_navigator_private.actor() returns uuid
language sql stable security definer set search_path = '' as $$
  select p.id from atlas.people p
  where p.id = atlas.fn_current_person_id() and p.external_ref = auth.uid()::text
    and p.status = 'active'
$$;
revoke all on function atlas_navigator_private.actor() from public, anon;
grant execute on function atlas_navigator_private.actor() to authenticated;

alter table atlas.navigator_ipscc_encounter_submissions
  add column navigator_person_id uuid references atlas.people(id),
  add column navigator_assignment_id uuid references atlas.navigator_assignments(id);
alter table atlas.navigator_ips_self_assessments
  add column navigator_person_id uuid references atlas.people(id);
alter table atlas.navigator_ips_self_assessments
  alter column navigator_person_id set default atlas_navigator_private.actor();
alter table atlas.supervisor_ips_assessments
  add column navigator_person_id uuid references atlas.people(id),
  add column supervisor_person_id uuid references atlas.people(id);
alter table atlas.supervisor_ips_assessments
  alter column supervisor_person_id set default atlas_navigator_private.actor();
alter table atlas.navigator_create_sessions
  add column navigator_person_id uuid references atlas.people(id),
  add column supervisor_person_id uuid references atlas.people(id);
alter table atlas.navigator_create_reflections
  add column navigator_person_id uuid references atlas.people(id),
  add column supervisor_person_id uuid references atlas.people(id),
  drop constraint navigator_create_reflections_navigator_name_unique,
  add constraint navigator_reflection_party_key unique (navigator_person_id, supervisor_person_id);

create index navigator_encounter_owner on atlas.navigator_ipscc_encounter_submissions(navigator_person_id, navigator_assignment_id);
create index navigator_self_assessment_owner on atlas.navigator_ips_self_assessments(navigator_person_id, submitted_at desc);
create index navigator_supervisor_assessment_pair on atlas.supervisor_ips_assessments(navigator_person_id, supervisor_person_id);
create index navigator_session_pair on atlas.navigator_create_sessions(navigator_person_id, supervisor_person_id, session_at desc);

drop policy "navigator ipscc authenticated read" on atlas.navigator_ipscc_encounter_submissions;
drop policy "navigator ipscc authenticated write" on atlas.navigator_ipscc_encounter_submissions;
drop policy "navigator ips self authenticated read" on atlas.navigator_ips_self_assessments;
drop policy "navigator ips self authenticated write" on atlas.navigator_ips_self_assessments;
drop policy "supervisor ips authenticated read" on atlas.supervisor_ips_assessments;
drop policy "supervisor ips authenticated write" on atlas.supervisor_ips_assessments;
drop policy "navigator create authenticated read" on atlas.navigator_create_sessions;
drop policy "navigator create authenticated write" on atlas.navigator_create_sessions;
drop policy "navigator create reflections authenticated read" on atlas.navigator_create_reflections;
drop policy "navigator create reflections authenticated write" on atlas.navigator_create_reflections;
revoke all on atlas.navigator_ipscc_encounter_submissions, atlas.navigator_ips_self_assessments,
  atlas.supervisor_ips_assessments, atlas.navigator_create_sessions, atlas.navigator_create_reflections
  from public, anon, authenticated;
grant select, insert, update on atlas.navigator_ips_self_assessments, atlas.supervisor_ips_assessments,
  atlas.navigator_create_sessions, atlas.navigator_create_reflections to authenticated;

-- Only the caller's active pairs leave this lookup. The supervisor's roster
-- shows an assigned-enrollee count when the supervisor has enrollee access.
create function atlas.fn_my_navigator_record_edges()
returns table(navigator_person_id uuid, navigator_name text, supervisor_person_id uuid, supervisor_name text,
              caller_person_id uuid, assigned_enrollee_count bigint)
language sql stable security definer set search_path = '' as $$
  select distinct n.id, n.display_name, s.id, s.display_name, me.id,
    case when s.id = me.id and (select atlas.fn_has_permission('enrollee_profile.write')) then
      (select count(distinct en.enrollee_id) from atlas.navigator_assignments na
       join atlas.enrollments en on en.id = na.enrollment_id and en.status = 'active'
       where na.navigator_person_id = n.id and na.starts_on <= current_date and na.ends_on is null)
    else 0 end
  from atlas.supervisor_navigator_assignments a
  join atlas.people n on n.id = a.navigator_person_id and n.status = 'active'
  join atlas.people s on s.id = a.supervisor_person_id and s.status = 'active'
  cross join (select atlas_navigator_private.actor() as id) me
  where a.starts_on <= current_date and a.ends_on is null and n.id <> s.id
    and ((me.id = n.id and (select atlas.fn_has_permission('supervision.receive')))
      or (me.id = s.id and (select atlas.fn_has_permission('supervision.give'))))
$$;
revoke all on function atlas.fn_my_navigator_record_edges() from public, anon;
grant execute on function atlas.fn_my_navigator_record_edges() to authenticated;

create policy navigator_self_only on atlas.navigator_ips_self_assessments for all to authenticated
  using (navigator_person_id = (select atlas_navigator_private.actor()) and (select atlas.fn_has_permission('supervision.receive')))
  with check (navigator_person_id = (select atlas_navigator_private.actor()) and (select atlas.fn_has_permission('supervision.receive')));
create policy supervised_assessment_read on atlas.supervisor_ips_assessments for select to authenticated
  using ((navigator_person_id, supervisor_person_id) in
    (select e.navigator_person_id, e.supervisor_person_id from atlas.fn_my_navigator_record_edges() e));
create policy supervised_assessment_author on atlas.supervisor_ips_assessments for all to authenticated
  using (supervisor_person_id = (select atlas_navigator_private.actor()) and
    (navigator_person_id, supervisor_person_id) in
    (select e.navigator_person_id, e.supervisor_person_id from atlas.fn_my_navigator_record_edges() e))
  with check (supervisor_person_id = (select atlas_navigator_private.actor()) and
    (navigator_person_id, supervisor_person_id) in
    (select e.navigator_person_id, e.supervisor_person_id from atlas.fn_my_navigator_record_edges() e));
create policy session_parties on atlas.navigator_create_sessions for all to authenticated
  using ((navigator_person_id, supervisor_person_id) in
    (select e.navigator_person_id, e.supervisor_person_id from atlas.fn_my_navigator_record_edges() e))
  with check ((navigator_person_id, supervisor_person_id) in
    (select e.navigator_person_id, e.supervisor_person_id from atlas.fn_my_navigator_record_edges() e));
create policy reflection_parties on atlas.navigator_create_reflections for all to authenticated
  using ((navigator_person_id, supervisor_person_id) in
    (select e.navigator_person_id, e.supervisor_person_id from atlas.fn_my_navigator_record_edges() e))
  with check ((navigator_person_id, supervisor_person_id) in
    (select e.navigator_person_id, e.supervisor_person_id from atlas.fn_my_navigator_record_edges() e));

-- An update cannot republish a note to a different participant, even if the
-- writer is assigned to both people. Display labels come from the directory.
create function atlas_navigator_private.bind_record_parties() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if new.id <> old.id or new.navigator_person_id is distinct from old.navigator_person_id
       or (to_jsonb(new)->'supervisor_person_id') is distinct from (to_jsonb(old)->'supervisor_person_id') then
      raise exception 'Record participants cannot change' using errcode = '42501';
    end if;
  end if;
  select p.display_name into new.navigator_name from atlas.people p where p.id = new.navigator_person_id;
  if tg_table_name in ('supervisor_ips_assessments','navigator_create_sessions') then
    select p.display_name into new.supervisor_name from atlas.people p where p.id = new.supervisor_person_id;
  end if;
  return new;
end
$$;
revoke all on function atlas_navigator_private.bind_record_parties() from public, anon, authenticated;
create trigger bind_parties before insert or update on atlas.navigator_ips_self_assessments
  for each row execute function atlas_navigator_private.bind_record_parties();
create trigger bind_parties before insert or update on atlas.supervisor_ips_assessments
  for each row execute function atlas_navigator_private.bind_record_parties();
create trigger bind_parties before insert or update on atlas.navigator_create_sessions
  for each row execute function atlas_navigator_private.bind_record_parties();
create trigger bind_parties before insert or update on atlas.navigator_create_reflections
  for each row execute function atlas_navigator_private.bind_record_parties();

create function atlas_navigator_private.session_submission() returns trigger
language plpgsql set search_path = '' as $$
declare
  me uuid := atlas_navigator_private.actor();
begin
  if tg_op = 'INSERT' then
    if new.status <> 'open' or new.closed_at is not null or new.closed_by_name <> '' then
      raise exception 'New sessions open before either participant submits' using errcode = '42501';
    end if;
    new.opened_by_role := case when me = new.supervisor_person_id then 'supervisor' else 'navigator' end;
    new.opened_by_name := case when me = new.supervisor_person_id then new.supervisor_name else new.navigator_name end;
  else
    if old.status <> 'open' then
      raise exception 'Closed sessions cannot be edited' using errcode = '42501';
    end if;
    new.opened_by_name := old.opened_by_name;
    new.opened_by_role := old.opened_by_role;
  end if;
  if me = new.navigator_person_id then
    if new.status <> 'open' or new.closed_at is not null or new.closed_by_name <> '' or
       (new.supervisor_submission, new.supervisor_signature, new.supervisor_signed_at)
       is distinct from (
         case when tg_op = 'INSERT' then '' else coalesce(old.supervisor_submission,'') end,
         case when tg_op = 'INSERT' then '' else coalesce(old.supervisor_signature,'') end,
         case when tg_op = 'INSERT' then null else old.supervisor_signed_at end
       ) then
      raise exception 'Only the assigned supervisor can submit their side or close a session' using errcode = '42501';
    end if;
  elsif me = new.supervisor_person_id then
    if (new.supervisee_submission, new.peer_specialist_signature, new.peer_specialist_signed_at)
       is distinct from (
         case when tg_op = 'INSERT' then '' else coalesce(old.supervisee_submission,'') end,
         case when tg_op = 'INSERT' then '' else coalesce(old.peer_specialist_signature,'') end,
         case when tg_op = 'INSERT' then null else old.peer_specialist_signed_at end
       ) then
      raise exception 'Only the assigned navigator can submit their side' using errcode = '42501';
    end if;
    new.closed_by_name := case when new.status = 'closed' then new.supervisor_name else '' end;
    new.closed_at := case when new.status = 'closed' then now() else null end;
  else
    raise exception 'Session participant required' using errcode = '42501';
  end if;
  return new;
end
$$;
revoke all on function atlas_navigator_private.session_submission() from public, anon, authenticated;
create trigger check_submission before insert or update on atlas.navigator_create_sessions
  for each row execute function atlas_navigator_private.session_submission();

-- The source sessions of a derived narrative are visible to the same pair.
create function atlas_navigator_private.reflection_sources() returns trigger
language plpgsql set search_path = '' as $$
begin
  if jsonb_typeof(new.source_session_ids) <> 'array' or exists (
    select from jsonb_array_elements_text(new.source_session_ids) ids(id)
    where not exists (select from atlas.navigator_create_sessions s where s.id::text = ids.id
      and s.navigator_person_id = new.navigator_person_id and s.supervisor_person_id = new.supervisor_person_id)
  ) or (new.source_latest_session_id <> '' and not new.source_session_ids ? new.source_latest_session_id) then
    raise exception 'Reflection sources must be sessions of these participants' using errcode = '42501';
  end if;
  if atlas_navigator_private.actor() = new.navigator_person_id
    and (new.source_latest_session_id = '' or new.supervisor_overridden_at is not null or new.supervisor_overridden_by <> '') then
    raise exception 'Supervisor override requires the assigned supervisor' using errcode = '42501';
  end if;
  return new;
end
$$;
revoke all on function atlas_navigator_private.reflection_sources() from public, anon, authenticated;
create trigger check_sources before insert or update on atlas.navigator_create_reflections
  for each row execute function atlas_navigator_private.reflection_sources();

-- Only this command writes encounter responses. A missing enrollment resolves
-- only when the caller has one active assignment to that enrollee.
create function atlas.fn_submit_navigator_encounter(record_id uuid, target_enrollee uuid, target_enrollment uuid,
  scores jsonb, instrument_key text, encounter_note text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me uuid := atlas_navigator_private.actor();
  edge record;
  saved uuid;
begin
  if me is null or not atlas.fn_has_permission('enrollee_profile.write') then
    raise exception 'Current enrollment assignment required' using errcode = '42501';
  end if;
  begin
    select a.id, e.id as enrollment, n.display_name as navigator, p.display_name as enrollee into strict edge
    from atlas.navigator_assignments a join atlas.enrollments e on e.id = a.enrollment_id
    join atlas.enrollees subject on subject.id = e.enrollee_id
    join atlas.people p on p.id = subject.person_id join atlas.people n on n.id = a.navigator_person_id
    where a.navigator_person_id = me and a.starts_on <= current_date and a.ends_on is null
      and e.status = 'active' and e.enrollee_id = target_enrollee and (target_enrollment is null or e.id = target_enrollment);
  exception when no_data_found or too_many_rows then
    raise exception 'Current unambiguous enrollment assignment required' using errcode = '42501';
  end;
  if record_id is null or instrument_key is null or instrument_key not in ('ips-competency-scale-v1','legacy-competency-aligned')
     or jsonb_typeof(scores) is distinct from 'array' then
    raise exception 'Invalid encounter submission' using errcode = '22023';
  end if;
  if jsonb_array_length(scores) <> 10 or exists (select from jsonb_array_elements(scores) v
      where jsonb_typeof(v) <> 'number' or v::text !~ '^[1-5]$') then
    raise exception 'Ten ratings from one through five are required' using errcode = '22023';
  end if;
  insert into atlas.navigator_ipscc_encounter_submissions as r
    (id, navigator_person_id, navigator_assignment_id, navigator_name, enrollee_id, enrollee_name, enrollment_id,
     submitted_by, item_scores, instrument, note)
  values (record_id, me, edge.id, edge.navigator, target_enrollee::text, edge.enrollee, edge.enrollment::text,
    'enrollee', scores, instrument_key, coalesce(encounter_note,''))
  on conflict (id) do nothing returning r.id into saved;
  if saved is null and not exists (select from atlas.navigator_ipscc_encounter_submissions r
    where r.id = record_id and r.navigator_person_id = me and r.navigator_assignment_id = edge.id) then
    raise exception 'Record unavailable' using errcode = '42501';
  end if;
  return record_id;
end
$$;

-- The administrative ledger reads bound responses. Assigned navigators read
-- their receipts/notes and, at ten responses to one instrument, its item means.
-- No caller-supplied filters enter the calculation and no raw response leaves it for a navigator.
create function atlas.fn_my_navigator_encounters()
returns table(id uuid, navigator_person_id uuid, navigator_name text, enrollee_id text, enrollee_name text,
  enrollment_id text, submitted_at timestamptz, submitted_by text, instrument text, note text,
  item_scores jsonb, instrument_item_means jsonb)
language sql stable security definer set search_path = '' as $$
  with caller as (select atlas_navigator_private.actor() as me, atlas.fn_is_system_admin() as ledger,
    atlas.fn_has_permission('enrollee_profile.write') as permitted),
  visible as materialized (
    select r.*, c.ledger from atlas.navigator_ipscc_encounter_submissions r
    join atlas.navigator_assignments a on a.id = r.navigator_assignment_id and a.navigator_person_id = r.navigator_person_id
    join atlas.enrollments e on e.id = a.enrollment_id cross join caller c
    where c.me is not null
      and r.enrollment_id = e.id::text and r.enrollee_id = e.enrollee_id::text
      and (c.ledger or (c.permitted and r.navigator_person_id = c.me and e.status = 'active'
                        and a.starts_on <= current_date and a.ends_on is null))
  ), means as (
    select instrument, jsonb_agg(mean order by ord) as items from (
      select r.instrument, item.ord, round(avg(item.score::numeric), 3) as mean
      from visible r cross join lateral jsonb_array_elements_text(r.item_scores) with ordinality item(score, ord)
      where not r.ledger group by r.instrument, item.ord having count(*) >= 10
    ) items group by instrument
  )
  select r.id,r.navigator_person_id,r.navigator_name,r.enrollee_id,r.enrollee_name,r.enrollment_id,r.submitted_at,
    r.submitted_by,r.instrument,r.note,case when r.ledger then r.item_scores else '[]'::jsonb end,m.items
  from visible r left join means m on m.instrument = r.instrument order by r.submitted_at desc
$$;
revoke all on function atlas.fn_submit_navigator_encounter(uuid,uuid,uuid,jsonb,text,text),
  atlas.fn_my_navigator_encounters() from public, anon;
grant execute on function atlas.fn_submit_navigator_encounter(uuid,uuid,uuid,jsonb,text,text),
  atlas.fn_my_navigator_encounters() to authenticated;

-- The sponsor pad needs only the most recent self-assessment and closed
-- session time per active sponsee; it does not receive session or assessment text.
create function atlas.fn_my_sponsee_form_activity(person_ids uuid[])
returns table(person_id uuid, latest_self_at timestamptz, latest_closed_session_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select sp.sponsored_person_id,
    (select max(a.submitted_at) from atlas.navigator_ips_self_assessments a where a.navigator_person_id = sp.sponsored_person_id),
    (select max(s.submitted_at) from atlas.navigator_create_sessions s where s.navigator_person_id = sp.sponsored_person_id
      and s.supervisor_person_id is not null and s.status = 'closed')
  from atlas.sponsorships sp
  where sp.sponsor_person_id = (select atlas_navigator_private.actor()) and (select atlas.fn_has_permission('sponsorship.give'))
    and sp.sponsored_person_id = any(person_ids) and sp.status = 'active' and sp.started_at <= now()
    and (sp.ended_at is null or sp.ended_at > now())
$$;
revoke all on function atlas.fn_my_sponsee_form_activity(uuid[]) from public, anon;
grant execute on function atlas.fn_my_sponsee_form_activity(uuid[]) to authenticated;

-- The old shared snapshot is retained in place, including every note. No
-- browser role can read, rewrite or move it, regardless of other permissive policies.
create policy navigator_program_snapshot_quarantine on atlas.app_config_documents as restrictive for all to public
  using (config_key <> 'navigator_program_state') with check (config_key <> 'navigator_program_state');

-- Only scheduling rules migrate out of the snapshot, separate from submissions.
-- Changing these rules is the existing administrator action; account reads
-- and writes of the residual personal forms use a separate owner-only table.
create table atlas.navigator_interval_schedule (
  singleton boolean primary key default true check (singleton),
  rules jsonb not null check (jsonb_typeof(rules) = 'array')
);
insert into atlas.navigator_interval_schedule(rules)
select payload->'intervalAssessmentRules' from atlas.app_config_documents
where surface = 'singlepane' and config_key = 'navigator_program_state' and version = 'runtime-v1'
  and jsonb_typeof(payload->'intervalAssessmentRules') = 'array';
alter table atlas.navigator_interval_schedule enable row level security;
revoke all on atlas.navigator_interval_schedule from public, anon, authenticated;
grant select,insert,update on atlas.navigator_interval_schedule to authenticated;
create policy navigator_schedule_read on atlas.navigator_interval_schedule for select to authenticated
  using ((select atlas_navigator_private.actor()) is not null and (select atlas.fn_has_permission('supervision.receive')));
create policy navigator_schedule_manage on atlas.navigator_interval_schedule for all to authenticated
  using ((select atlas_navigator_private.actor()) is not null and (select atlas.fn_is_system_admin()))
  with check ((select atlas_navigator_private.actor()) is not null and (select atlas.fn_is_system_admin()));

create table atlas.navigator_personal_program_state (
  person_id uuid primary key default atlas_navigator_private.actor() references atlas.people(id),
  self_assessments jsonb not null default '[]' check (jsonb_typeof(self_assessments) = 'array'),
  supervision_sessions jsonb not null default '[]' check (jsonb_typeof(supervision_sessions) = 'array')
);
alter table atlas.navigator_personal_program_state enable row level security;
revoke all on atlas.navigator_personal_program_state from public, anon, authenticated;
grant select,insert,update on atlas.navigator_personal_program_state to authenticated;
create policy navigator_personal_program_owner on atlas.navigator_personal_program_state for all to authenticated
  using (person_id = (select atlas_navigator_private.actor()) and (select atlas.fn_has_permission('supervision.receive')))
  with check (person_id = (select atlas_navigator_private.actor()) and (select atlas.fn_has_permission('supervision.receive')));

notify pgrst, 'reload schema';

-- Run with psql against a disposable local Atlas database, either immediately
-- before the roster cutover (also tests the backfill) or after the migration.
-- Both fixture people and all writes roll back, including a test cutover.
\set ON_ERROR_STOP on
select to_regclass('atlas.respite_shifts_legacy') is null as before_cutover \gset
begin;
insert into atlas.people(id, external_ref, first_name, last_name, display_name)
values ('b0010000-0000-4000-8000-000000000001', 'b0010000-0000-4000-8000-000000000001', 'Roster', 'One', 'Roster One'),
       ('b0010000-0000-4000-8000-000000000002', 'b0010000-0000-4000-8000-000000000002', 'Roster', 'Two', 'Roster Two');
insert into atlas.user_permission_exceptions(person_id, permission_id, effect)
select p.id, k.id, 'allow' from atlas.people p cross join atlas.permissions k
where p.id in ('b0010000-0000-4000-8000-000000000001', 'b0010000-0000-4000-8000-000000000002')
  and k.permission_key = 'respite_shifts.take';

\if :before_cutover
-- Start fixtures before cutover.
insert into atlas.shift_slots(id, kind, label, starts_at, ends_at, status, assignee_person_id, note)
values ('b0020000-0000-4000-8000-000000000001', 'respite', 'Archive check',
        '2025-01-03T08:00Z', '2025-01-03T09:00Z', 'covered', 'b0010000-0000-4000-8000-000000000001', 'planner note'),
       ('b0020000-0000-4000-8000-000000000003', 'respite', 'Archive check',
        '2025-01-03T08:00Z', '2025-01-03T09:00Z', 'covered', 'b0010000-0000-4000-8000-000000000002', null);
insert into atlas.shift_slots(id, kind, label, starts_at, ends_at, status, assignee_person_id, offered_by_person_id)
values ('b0020000-0000-4000-8000-000000000002', 'respite', 'Offer check', '2025-01-05T08:00Z', '2025-01-05T09:00Z',
        'offered', 'b0010000-0000-4000-8000-000000000001', 'b0010000-0000-4000-8000-000000000001');
insert into atlas.respite_shifts(person_id, site, starts_at, ends_at, status, note, updated_at)
values
 ('b0010000-0000-4000-8000-000000000001','Archive check','2025-01-03T08:00Z','2025-01-03T09:00Z','completed','first note','2025-01-03T09:02Z'),
 ('b0010000-0000-4000-8000-000000000001','ARCHIVE CHECK ','2025-01-03T08:00Z','2025-01-03T09:00Z','completed','second note','2025-01-03T09:03Z'),
 ('b0010000-0000-4000-8000-000000000002','Archive check','2025-01-03T08:00Z','2025-01-03T09:00Z','scheduled','coworker note','2025-01-03T07:00Z'),
 ('b0010000-0000-4000-8000-000000000002','Release check','2025-01-04T08:00Z','2025-01-04T09:00Z','cancelled','released note','2025-01-04T05:00Z'),
 ('b0010000-0000-4000-8000-000000000001','Offer check','2025-01-05T08:00Z','2025-01-05T09:00Z','scheduled','existing offer','2025-01-04T05:00Z'),
 ('b0010000-0000-4000-8000-000000000002','Offer check','2025-01-05T08:00Z','2025-01-05T09:00Z','completed','coworker finished','2025-01-05T09:10Z');
\ir ../supabase/migrations/20261218210000_calendar_legacy_roster.sql
do $$
begin
  if (select count(*) from atlas.shift_slots where lower(btrim(label)) = 'archive check') <> 2
     or (select count(*) from atlas.respite_shifts_legacy where mapped_slot_id = 'b0020000-0000-4000-8000-000000000001') <> 2
     or not exists (select from atlas.shift_slots where id = 'b0020000-0000-4000-8000-000000000001'
       and assignee_person_id = 'b0010000-0000-4000-8000-000000000001' and completed_at = '2025-01-03T09:03Z'
       and note = E'planner note\nfirst note\nsecond note')
     or not exists (select from atlas.respite_shifts_legacy where site = 'ARCHIVE CHECK '
       and note = 'second note' and status = 'completed' and updated_at = '2025-01-03T09:03Z') then
    raise exception 'Duplicate merge lost the existing identifier, holder, original notes or completion history';
  end if;
  if not exists (
    select from atlas.respite_shifts_legacy r join atlas.shift_slots s on s.id = r.mapped_slot_id
    where r.site = 'Archive check' and r.person_id = 'b0010000-0000-4000-8000-000000000002'
      and s.id = 'b0020000-0000-4000-8000-000000000003' and s.assignee_person_id = r.person_id
      and s.status = 'covered' and s.completed_at is null and s.note = 'coworker note'
  ) then
    raise exception 'Same-window coworker did not keep their own existing slot and history';
  end if;
  if (select count(*) from atlas.shift_slots where label = 'Offer check') <> 2 or not exists (
    select from atlas.respite_shifts_legacy r join atlas.shift_slots s on s.id = r.mapped_slot_id
    where r.site = 'Offer check' and r.person_id = 'b0010000-0000-4000-8000-000000000002'
      and s.id = r.id and s.assignee_person_id = r.person_id and s.note = 'coworker finished'
      and s.status = 'covered' and s.completed_at = '2025-01-05T09:10Z'
  ) then
    raise exception 'Legacy-only coworker was not imported as a separate completed slot';
  end if;
  if not exists (select from atlas.shift_slots where label = 'Release check' and status = 'open'
    and assignee_person_id is null and released_by_person_id = 'b0010000-0000-4000-8000-000000000002'
    and completed_at is null and note = 'released note') then
    raise exception 'Legacy cancellation was not preserved as a released slot';
  end if;
  if not exists (select from atlas.shift_slots where id = 'b0020000-0000-4000-8000-000000000002' and status = 'offered'
    and offered_by_person_id = assignee_person_id and note = 'existing offer' and completed_at is null) then
    raise exception 'Matching legacy schedule overwrote an existing offer';
  end if;
end;
$$;
-- End fixtures before cutover.
\endif

set local role authenticated;
do $$
declare
  a uuid := 'b0010000-0000-4000-8000-000000000001';
  b uuid := 'b0010000-0000-4000-8000-000000000002';
  slot_id uuid;
  lo timestamptz := now() + interval '30 days';
  hi timestamptz := lo + interval '2 hours';
  wallet jsonb;
begin
  if has_table_privilege('atlas.respite_shifts_legacy', 'INSERT,UPDATE,DELETE,SELECT')
    or has_table_privilege('atlas.respite_shifts', 'INSERT,UPDATE,DELETE') then
    raise exception 'An application role can still write the legacy roster or access its archive';
  end if;
  perform set_config('request.jwt.claims', jsonb_build_object('role','authenticated','sub',a)::text, true);
  slot_id := atlas.fn_respite_self_schedule('Roster action check', lo, hi, 'retained note');
  if not exists (select from atlas.shift_slots s where s.id = slot_id and s.assignee_person_id = a and s.status = 'covered') then
    raise exception 'Self-scheduling failed to assign the caller';
  end if;
  perform atlas.fn_shift_offer(slot_id);
  if not exists (select from atlas.shift_slots s where s.id = slot_id and s.status = 'offered' and s.assignee_person_id = a) then
    raise exception 'Offering the slot released its assignee';
  end if;
  perform set_config('request.jwt.claims', jsonb_build_object('role','authenticated','sub',b)::text, true);
  begin
    perform atlas.fn_respite_finish_or_release(slot_id, true);
    raise exception 'A non-holder completed a shift';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claims', jsonb_build_object('role','authenticated','sub',a)::text, true);
  perform atlas.fn_respite_finish_or_release(slot_id, false);
  if (select count(*) from atlas.shift_slots s where s.id = slot_id and s.kind = 'respite' and s.status = 'open'
    and s.completed_at is null and s.ends_at > now() and s.assignee_person_id is null and s.offered_by_person_id is null) <> 1 then
    raise exception 'Released shift is not in the wallet pickup count';
  end if;
  wallet := atlas.fn_wallet_overview()->'respite_shifts';
  if not wallet @> jsonb_build_array(jsonb_build_object('id',slot_id,'status','cancelled')) then
    raise exception 'Released shift missing from former holder history';
  end if;
  perform set_config('request.jwt.claims', jsonb_build_object('role','authenticated','sub',b)::text, true);
  perform atlas.fn_shift_take(slot_id);
  begin
    perform atlas.fn_shift_take(slot_id);
    raise exception 'Repeated claim succeeded';
  exception when insufficient_privilege then null;
  end;
  perform atlas.fn_respite_finish_or_release(slot_id, true);
  if not exists (select from atlas.shift_slots s where s.id = slot_id and s.completed_at is not null
    and s.assignee_person_id = b and s.status = 'covered' and s.note = 'retained note')
    or not (atlas.fn_wallet_overview()->'respite_shifts') @> jsonb_build_array(jsonb_build_object('id',slot_id,'status','completed'))
    or (atlas.fn_shift_planner_load(lo,hi)->'slots') @> jsonb_build_array(jsonb_build_object('id',slot_id)) then
    raise exception 'Completion lost history or left the slot on the active planner';
  end if;
  begin
    perform atlas.fn_shift_offer(slot_id);
    raise exception 'A completed shift was offered';
  exception when object_not_in_prerequisite_state or insufficient_privilege or no_data_found then null;
  end;
  perform set_config('request.jwt.claims', jsonb_build_object('role','authenticated','sub',a)::text, true);
  if (atlas.fn_wallet_overview()->'respite_shifts') @> jsonb_build_array(jsonb_build_object('id',slot_id)) then
    raise exception 'Former holder still has the reassigned shift in their wallet';
  end if;
end;
$$;
rollback;

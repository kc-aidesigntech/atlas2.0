-- Each planner slot now carries the assignee's current Residency tier so the
-- team calendar can print initials in the position color. The load stays
-- read-only. Structured Query Language (SQL) still checks the caller.

create or replace function atlas.fn_shift_planner_load(range_start timestamptz, range_end timestamptz)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := atlas.fn_shift_require_caller();
  supervise boolean := atlas.fn_has_permission('supervision.give');
  respite boolean := atlas.fn_has_permission('respite_shifts.take');
  warmline boolean := atlas.fn_has_permission('warmline_agent.access');
begin
  if range_start is null or range_end is null or range_end <= range_start then
    raise exception 'range is required' using errcode = '22023';
  end if;
  return jsonb_build_object(
    'person_id', me,
    'standing', atlas.fn_shift_standing_status(me),
    'slots', coalesce((
      select jsonb_agg(to_jsonb(row_data) order by row_data.starts_at) from (
        select s.id, s.kind, s.label, s.starts_at, s.ends_at, s.status, s.assignee_person_id,
               p.display_name as assignee_name, pt.tier_key as assignee_tier_key,
               s.offered_by_person_id, s.sourced_by_person_id, s.note
        from atlas.shift_slots s
        left join atlas.people p on p.id = s.assignee_person_id
        left join atlas.people_tiers pt on pt.person_id = s.assignee_person_id
        where s.completed_at is null and s.starts_at < range_end and s.ends_at > range_start
          and (supervise or s.assignee_person_id = me or (s.kind = 'respite' and respite) or (s.kind = 'warmline' and warmline))
      ) row_data
    ), '[]'::jsonb),
    'unavailability', coalesce((
      select jsonb_agg(to_jsonb(row_data) order by row_data.starts_at) from (
        select u.id, u.starts_at, u.ends_at, u.note from atlas.shift_unavailability u
        where u.person_id = me and u.starts_at < range_end and u.ends_at > range_start
      ) row_data
    ), '[]'::jsonb),
    'swaps', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', sw.id, 'status', sw.status, 'proposer_person_id', sw.proposer_person_id, 'proposer_name', proposer.display_name,
        'counterparty_person_id', sw.counterparty_person_id, 'counterparty_name', counterparty.display_name,
        'slot_id', sw.slot_id, 'slot_label', mine.label, 'slot_starts_at', mine.starts_at,
        'counter_slot_id', sw.counter_slot_id, 'counter_label', theirs.label, 'counter_starts_at', theirs.starts_at
      ) order by sw.created_at desc)
      from atlas.shift_swaps sw join atlas.people proposer on proposer.id = sw.proposer_person_id
      join atlas.people counterparty on counterparty.id = sw.counterparty_person_id
      join atlas.shift_slots mine on mine.id = sw.slot_id join atlas.shift_slots theirs on theirs.id = sw.counter_slot_id
      where sw.status = 'proposed' and (sw.proposer_person_id = me or sw.counterparty_person_id = me or supervise)
    ), '[]'::jsonb),
    'notices', coalesce((
      select jsonb_agg(to_jsonb(row_data) order by row_data.created_at desc) from (
        select n.id, n.kind, n.subject_id, n.title, n.body, n.payload, n.read_at, n.created_at from atlas.staff_notices n
        where n.recipient_person_id = me and n.read_at is null and n.created_at > now() - interval '30 days'
      ) row_data
    ), '[]'::jsonb),
    'reports', coalesce((
      select jsonb_agg(to_jsonb(row_data) order by row_data.submitted_at desc) from (
        select r.id, r.slot_id, r.person_id, r.kind, r.will_do, r.success_measure, r.did_do, r.met_measures,
               r.stucks, r.day_mark, r.supervision_flag, r.submitted_at,
               s.label as slot_label, s.kind as slot_kind, s.starts_at, s.ends_at
        from atlas.shift_reports r join atlas.shift_slots s on s.id = r.slot_id
        where r.person_id = me or (supervise and s.starts_at < range_end and s.ends_at > range_start)
      ) row_data
    ), '[]'::jsonb),
    'day_notes', coalesce((
      select jsonb_agg(to_jsonb(row_data) order by row_data.on_date desc, row_data.created_at) from (
        select dn.id, dn.on_date, dn.body, dn.created_at from atlas.shift_day_notes dn where dn.person_id = me
      ) row_data
    ), '[]'::jsonb),
    'attendance', case when supervise then coalesce((
      select jsonb_agg(to_jsonb(row_data) order by row_data.logged_at desc) from (
        select a.id, a.slot_id, a.person_id, p.display_name as person_name, a.kind, a.note, a.logged_at
        from atlas.shift_attendance a join atlas.people p on p.id = a.person_id join atlas.shift_slots s on s.id = a.slot_id
        where s.starts_at < range_end and s.ends_at > range_start
      ) row_data
    ), '[]'::jsonb) else '[]'::jsonb end
  );
end;
$$;

notify pgrst, 'reload schema';

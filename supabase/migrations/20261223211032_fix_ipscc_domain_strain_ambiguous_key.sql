-- Qualify every competency_key in atlas.fn_my_ipscc_domain_strain.
-- The function returns a table whose first column is also named competency_key,
-- so an unqualified reference in the body is ambiguous and PostgREST answers 400.

create or replace function atlas.fn_my_ipscc_domain_strain()
returns table (
  competency_key text,
  competency_number integer,
  label text,
  mapped_domain text,
  self_moving_average numeric,
  self_last_three numeric[],
  enrollee_moving_average numeric,
  enrollee_last_three numeric[],
  enrollee_submission_count integer,
  enrollee_averages_revealed boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := atlas_navigator_private.actor();
  encounter_count integer := 0;
  privacy_floor integer := 10;
begin
  if me is null then
    return;
  end if;

  select count(*)::integer into encounter_count
  from atlas.navigator_ipscc_encounter_submissions r
  join atlas.navigator_assignments a
    on a.id = r.navigator_assignment_id and a.navigator_person_id = r.navigator_person_id
  join atlas.enrollments e on e.id = a.enrollment_id
  where r.navigator_person_id = me
    and r.enrollment_id = e.id::text
    and r.enrollee_id = e.enrollee_id::text
    and e.status = 'active'
    and a.starts_on <= current_date
    and a.ends_on is null
    and atlas.fn_has_permission('enrollee_profile.write');

  return query
  with crosswalk as (
    select c.*
    from atlas.ipscc_domain_crosswalk c
  ),
  self_rows as (
    select
      s.submitted_at,
      c.competency_key as competency_key,
      atlas.fn_ipscc_strain_from_score((s.competency_scores ->> c.competency_key)::numeric) as strain
    from atlas.navigator_ips_self_assessments s
    cross join crosswalk c
    where s.navigator_person_id = me
      and atlas.fn_has_permission('supervision.receive')
      and (s.competency_scores ->> c.competency_key) ~ '^[0-9]+(\.[0-9]+)?$'
  ),
  self_ranked as (
    select
      self_rows.competency_key as competency_key,
      self_rows.strain,
      row_number() over (partition by self_rows.competency_key order by self_rows.submitted_at desc) as recency
    from self_rows
    where self_rows.strain is not null
  ),
  self_agg as (
    select
      self_ranked.competency_key as competency_key,
      round(avg(self_ranked.strain) filter (where self_ranked.recency <= 3), 2) as moving_average,
      coalesce(array_agg(self_ranked.strain order by self_ranked.recency) filter (where self_ranked.recency <= 3), array[]::numeric[]) as last_three
    from self_ranked
    group by self_ranked.competency_key
  ),
  encounters as (
    select
      r.submitted_at,
      r.instrument,
      r.item_scores,
      row_number() over (order by r.submitted_at, r.id) as seq
    from atlas.navigator_ipscc_encounter_submissions r
    join atlas.navigator_assignments a
      on a.id = r.navigator_assignment_id and a.navigator_person_id = r.navigator_person_id
    join atlas.enrollments e on e.id = a.enrollment_id
    where r.navigator_person_id = me
      and r.enrollment_id = e.id::text
      and r.enrollee_id = e.enrollee_id::text
      and e.status = 'active'
      and a.starts_on <= current_date
      and a.ends_on is null
      and atlas.fn_has_permission('enrollee_profile.write')
  ),
  encounter_scores as (
    select
      e.seq,
      c.competency_key as competency_key,
      atlas.fn_ipscc_strain_from_score(
        case
          when e.instrument = 'ips-competency-scale-v1'
            then atlas.fn_ipscc_average_items(e.item_scores, c.poc_item_indexes)
          else atlas.fn_ipscc_average_items(e.item_scores, array[c.competency_number])
        end
      ) as strain
    from encounters e
    cross join crosswalk c
  ),
  running as (
    select
      encounter_scores.competency_key as competency_key,
      encounter_scores.seq,
      round(avg(encounter_scores.strain) over (partition by encounter_scores.competency_key order by encounter_scores.seq), 2) as running_average
    from encounter_scores
    where encounter_scores.strain is not null
  ),
  enrollee_points as (
    select
      running.competency_key as competency_key,
      running.running_average as strain,
      row_number() over (partition by running.competency_key order by running.seq desc) as recency
    from running
    where encounter_count >= privacy_floor
      and running.seq >= privacy_floor
  ),
  enrollee_agg as (
    select
      enrollee_points.competency_key as competency_key,
      round(avg(enrollee_points.strain) filter (where enrollee_points.recency <= 3), 2) as moving_average,
      coalesce(array_agg(enrollee_points.strain order by enrollee_points.recency) filter (where enrollee_points.recency <= 3), array[]::numeric[]) as last_three
    from enrollee_points
    group by enrollee_points.competency_key
  )
  select
    c.competency_key,
    c.competency_number,
    c.label,
    c.mapped_domain,
    s.moving_average,
    coalesce(s.last_three, array[]::numeric[]),
    e.moving_average,
    coalesce(e.last_three, array[]::numeric[]),
    encounter_count,
    encounter_count >= privacy_floor
  from crosswalk c
  left join self_agg s on s.competency_key = c.competency_key
  left join enrollee_agg e on e.competency_key = c.competency_key
  order by c.sort_order;
end
$$;

revoke all on function atlas.fn_my_ipscc_domain_strain() from public, anon;
grant execute on function atlas.fn_my_ipscc_domain_strain() to authenticated;

notify pgrst, 'reload schema';

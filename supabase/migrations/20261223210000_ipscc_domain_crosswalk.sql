-- Crosswalk from the ten Intentional Peer Support Core Competencies (IPSCC)
-- to the three radial-load spokes: habitat, work, and social networks.
--
-- Strain on this chart is inverted from the 1-5 IPSCC score so a higher
-- number is worse: strain = 6 - score. The wallet chart overlays the
-- enrollee moving average with the navigator self-assessment moving average.
--
-- Row-Level Security (RLS): every signed-in person reads the crosswalk.
-- Writes stay in this migration. The Remote Procedure Call (RPC)
-- atlas.fn_my_ipscc_domain_strain returns only the caller's own aggregates.
-- Enrollee item scores never leave that function for a navigator.

create table if not exists atlas.ipscc_domain_crosswalk (
  competency_key text primary key,
  competency_number integer not null unique check (competency_number between 1 and 10),
  label text not null check (length(btrim(label)) > 0),
  mapped_domain text not null check (mapped_domain in ('habitat', 'work', 'socialNetworks')),
  poc_item_indexes integer[] not null check (cardinality(poc_item_indexes) >= 1),
  sort_order integer not null unique check (sort_order between 1 and 10)
);

comment on table atlas.ipscc_domain_crosswalk is
  'Maps each Intentional Peer Support Core Competencies (IPSCC) competency onto habitat, work, or social networks for the My Wallet radial chart.';
comment on column atlas.ipscc_domain_crosswalk.mapped_domain is
  'Spoke that receives this competency: habitat, work, or socialNetworks.';
comment on column atlas.ipscc_domain_crosswalk.poc_item_indexes is
  'Point-of-care item numbers that roll up into this competency on the IPS Competency Scale.';

alter table atlas.ipscc_domain_crosswalk enable row level security;

drop policy if exists ipscc_domain_crosswalk_select on atlas.ipscc_domain_crosswalk;
create policy ipscc_domain_crosswalk_select on atlas.ipscc_domain_crosswalk
  for select to authenticated
  using (true);

revoke all on table atlas.ipscc_domain_crosswalk from public, anon, authenticated;
grant select on table atlas.ipscc_domain_crosswalk to authenticated;
grant select, insert, update, delete on table atlas.ipscc_domain_crosswalk to service_role;

insert into atlas.ipscc_domain_crosswalk
  (competency_key, competency_number, label, mapped_domain, poc_item_indexes, sort_order)
values
  ('competency_3_worldview_awareness', 3, 'Worldview awareness', 'habitat', array[5], 3),
  ('competency_8_self_reflection', 8, 'Self-reflection', 'habitat', array[1, 2], 8),
  ('competency_2_learning_together', 2, 'Learning together', 'work', array[3], 2),
  ('competency_6_hope_and_possibility', 6, 'Hope and possibility', 'work', array[4, 10], 6),
  ('competency_7_moving_towards', 7, 'Moving towards', 'work', array[6, 8, 10], 7),
  ('competency_1_connection', 1, 'Connection', 'socialNetworks', array[1, 2, 3, 4, 9, 10], 1),
  ('competency_4_relationship_focus', 4, 'Relationship focus', 'socialNetworks', array[2, 4, 9], 4),
  ('competency_5_mutuality', 5, 'Mutuality', 'socialNetworks', array[4, 5, 7, 9], 5),
  ('competency_9_feedback', 9, 'Give and receive feedback', 'socialNetworks', array[3, 7], 9),
  ('competency_10_co_reflection', 10, 'Co-reflection', 'socialNetworks', array[9, 10], 10)
on conflict (competency_key) do update set
  competency_number = excluded.competency_number,
  label = excluded.label,
  mapped_domain = excluded.mapped_domain,
  poc_item_indexes = excluded.poc_item_indexes,
  sort_order = excluded.sort_order;

-- Average the named items, clamped to the 1-5 IPSCC scale. Null when no item is present.
create or replace function atlas.fn_ipscc_average_items(scores jsonb, item_indexes integer[])
returns numeric
language sql
immutable
set search_path = ''
as $$
  select round(avg(least(5, greatest(1, (scores ->> (idx - 1))::numeric))), 2)
  from unnest(item_indexes) as idx
  where jsonb_typeof(scores) = 'array'
    and jsonb_array_length(scores) >= idx
    and (scores ->> (idx - 1)) ~ '^[0-9]+(\.[0-9]+)?$'
$$;

revoke all on function atlas.fn_ipscc_average_items(jsonb, integer[]) from public, anon;
grant execute on function atlas.fn_ipscc_average_items(jsonb, integer[]) to authenticated;

-- Invert a 1-5 IPSCC score so 5 is the most strain. Null stays null.
create or replace function atlas.fn_ipscc_strain_from_score(score numeric)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select case
    when score is null then null
    else round(6 - least(5, greatest(1, score)), 2)
  end
$$;

revoke all on function atlas.fn_ipscc_strain_from_score(numeric) from public, anon;
grant execute on function atlas.fn_ipscc_strain_from_score(numeric) to authenticated;

-- Caller's own IPSCC strain by competency. Enrollee last-three values are
-- running averages after the ten-submission privacy floor, never raw ratings.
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
      c.competency_key,
      atlas.fn_ipscc_strain_from_score((s.competency_scores ->> c.competency_key)::numeric) as strain
    from atlas.navigator_ips_self_assessments s
    cross join crosswalk c
    where s.navigator_person_id = me
      and atlas.fn_has_permission('supervision.receive')
      and (s.competency_scores ->> c.competency_key) ~ '^[0-9]+(\.[0-9]+)?$'
  ),
  self_ranked as (
    select
      competency_key,
      strain,
      row_number() over (partition by competency_key order by submitted_at desc) as recency
    from self_rows
    where strain is not null
  ),
  self_agg as (
    select
      competency_key,
      round(avg(strain) filter (where recency <= 3), 2) as moving_average,
      coalesce(array_agg(strain order by recency) filter (where recency <= 3), array[]::numeric[]) as last_three
    from self_ranked
    group by competency_key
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
      c.competency_key,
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
      competency_key,
      seq,
      round(avg(strain) over (partition by competency_key order by seq), 2) as running_average
    from encounter_scores
    where strain is not null
  ),
  enrollee_points as (
    select
      competency_key,
      running_average as strain,
      row_number() over (partition by competency_key order by seq desc) as recency
    from running
    where encounter_count >= privacy_floor
      and seq >= privacy_floor
  ),
  enrollee_agg as (
    select
      competency_key,
      round(avg(strain) filter (where recency <= 3), 2) as moving_average,
      coalesce(array_agg(strain order by recency) filter (where recency <= 3), array[]::numeric[]) as last_three
    from enrollee_points
    group by competency_key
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

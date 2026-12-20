-- Synthetic dependency slice for the referral migration. No external connections or records.
create schema atlas;
create schema auth;
create role anon;
create role authenticated;
create role service_role;
grant usage on schema atlas, auth to anon, authenticated;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('fixture.uid', true),'')::uuid
$$;
create table atlas.people(id uuid primary key default gen_random_uuid(), external_ref text unique, email text,
  first_name text, last_name text, display_name text, phone text, person_type text, status text default 'active', updated_at timestamptz);
create function atlas.fn_current_person_id() returns uuid language sql stable security definer set search_path = '' as $$
  select id from atlas.people where external_ref = auth.uid()::text or email = nullif(current_setting('fixture.email',true),'')
  order by case when external_ref = auth.uid()::text then 0 else 1 end limit 1
$$;
create function atlas.fn_is_system_admin() returns boolean language sql stable as $$
  select current_setting('fixture.admin', true) = 'yes'
$$;
create function atlas.fn_has_permission(k text) returns boolean language sql stable as $$
  select coalesce(atlas.fn_is_system_admin(),false) or k = any(string_to_array(coalesce(current_setting('fixture.keys',true),''),','))
$$;
create table atlas.public_referral_intake_events(
  id uuid primary key default gen_random_uuid(), external_record_id text not null unique, event_type text not null,
  source text not null, payload jsonb not null, submitted_by_person_id uuid, referrer_person_id uuid,
  submitted_by_email text, submitted_at timestamptz default now());
create table atlas.leads(id uuid primary key default gen_random_uuid(), person_id uuid, display_name text not null,
  phone text, email text, source text, stage text default 'new', owner_person_id uuid, notes text,
  last_contact_at timestamptz, updated_at timestamptz default now());
alter table atlas.public_referral_intake_events enable row level security;
alter table atlas.leads enable row level security;
grant select,insert,update on atlas.public_referral_intake_events to authenticated;
grant insert on atlas.public_referral_intake_events to anon;
grant all on atlas.leads to authenticated;
create policy leads_permission_select on atlas.leads for select to authenticated using (true);
create function atlas.fn_claim_referral_queue_to_enrollment(text,text,text,text,text,text,text,text,jsonb)
returns void language sql as $$ select $$;
create table atlas.enrollees(id uuid primary key default gen_random_uuid(), person_id uuid unique, case_id text, current_phase text, updated_at timestamptz);
create table atlas.enrollments(id uuid primary key default gen_random_uuid(), enrollee_id uuid, start_date date,
  target_duration_months int, status text, created_at timestamptz default now());
create table atlas.people_tiers(person_id uuid, tier_key text, tier_status text);
create table atlas.navigator_assignments(enrollment_id uuid, navigator_person_id uuid, starts_on date, ends_on date, station_id uuid);
\ir ../supabase/migrations/20261218120000_lead_coverage_sca.sql
\ir ../supabase/migrations/20261218190000_lead_monitor.sql

insert into atlas.people(id, external_ref, display_name, email) values
('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','Synthetic duplicate name','one@example.invalid'),
('10000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000002','Synthetic duplicate name','two@example.invalid');
-- The earlier two-call submitter wrote an event, then lost the lead write.
insert into atlas.public_referral_intake_events(external_record_id,event_type,source,payload)
values ('pickup-referral-old','referral','public_landing','{"id":"pickup-referral-old","status":"available","fullName":"Synthetic Legacy","zCodeTags":[]}');

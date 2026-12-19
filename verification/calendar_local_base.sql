-- These tables supply the pre-migration Atlas directory and the local identity provider.
create schema atlas;
create schema auth;
create role anon;
create role authenticated;
create role service_role bypassrls;
grant usage on schema atlas, auth to anon, authenticated, service_role;

create table auth.users (
  id uuid primary key, email text unique, raw_app_meta_data jsonb, raw_user_meta_data jsonb,
  banned_until timestamptz, deleted_at timestamptz, is_anonymous boolean default false
);
-- The test session supplies the same JSON Web Token (JWT) claims read by the Supabase helpers.
create function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claim', true), ''),
                  nullif(current_setting('request.jwt.claims', true), ''))::jsonb
$$;
create function auth.uid() returns uuid language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''), auth.jwt()->>'sub')::uuid
$$;
create table atlas.people (
  id uuid primary key default gen_random_uuid(), external_ref text unique, email text,
  first_name text, last_name text, display_name text, person_type text default 'staff',
  status text default 'active', updated_at timestamptz default now()
);
create table atlas.roles (
  id uuid primary key default gen_random_uuid(), role_key text unique not null, role_name text not null
);
insert into atlas.roles(role_key,role_name) values ('partner','Partner');
create table atlas.people_role_assignments (
  id uuid primary key default gen_random_uuid(), person_id uuid not null references atlas.people(id),
  role_id uuid not null references atlas.roles(id), starts_on date not null default current_date,
  ends_on date, is_primary boolean not null default false
);
-- The historical feature migrations reference these unrelated tables; the scenarios leave them empty.
create table atlas.partners (id uuid primary key);
create table atlas.z_codes (id uuid primary key);
create table atlas.partner_z_code_capabilities (id uuid primary key);
create table atlas.navigator_competency_assessments (id uuid primary key);
create table atlas.public_referral_intake_events (id uuid primary key);

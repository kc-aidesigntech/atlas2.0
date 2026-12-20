-- Disposable Storage catalog stand-ins. Only this fixture stores synthetic bytes in PostgreSQL.
\if :{?live_storage}
\else
create schema storage;
grant usage on schema storage to anon, authenticated;
create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(), bucket_id text, name text, fixture_bytes bytea,
  unique(bucket_id, name));
alter table storage.objects enable row level security;
grant select, insert, update, delete on storage.objects to anon, authenticated;
\endif
create table atlas.enrollees(id uuid primary key, person_id uuid references atlas.people(id), avatar_url text, updated_at timestamptz);
alter table atlas.enrollees enable row level security;
create table atlas.enrollments(id uuid primary key, enrollee_id uuid references atlas.enrollees(id), status text);
create table atlas.navigator_assignments(enrollment_id uuid, navigator_person_id uuid, ends_on date);
create table atlas.supervisor_navigator_assignments(supervisor_person_id uuid, navigator_person_id uuid, ends_on date);
create table atlas.permissions(id uuid primary key, permission_key text);
create table atlas.role_permissions(role_id uuid, permission_id uuid);
create table atlas.user_permission_exceptions(person_id uuid, permission_id uuid, effect text, starts_at timestamptz, ends_at timestamptz);
create table atlas.app_config_documents(id uuid primary key default gen_random_uuid(), surface text default 'singlepane',
  config_key text, version text default 'runtime-v1', payload jsonb, updated_at timestamptz default now());
create function public.fixture_id(n int) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(n::text,12,'0'))::uuid
$$;
create function public.fixture_require(ok boolean, label text) returns void language plpgsql as $$
begin
  if ok is distinct from true then raise exception 'Fixture failed: %', label; end if;
end $$;
create function public.fixture_denied(statement text) returns boolean language plpgsql as $$
begin
  execute statement;
  return false;
exception when insufficient_privilege or check_violation then return true;
end $$;

insert into auth.users(id) select fixture_id(n) from generate_series(1,9) n;
insert into atlas.people(id, external_ref, email) select fixture_id(100+n), fixture_id(n)::text, 'actor-' || n || '@example.test'
from generate_series(1,9) n;
insert into atlas.roles(id,role_key,role_name) values (fixture_id(201),'t3a','Peer Navigator'),(fixture_id(202),'t4','Supervisor');
insert into atlas.permissions values(fixture_id(210),'enrollee_profile.write');
insert into atlas.role_permissions values(fixture_id(201),fixture_id(210)),(fixture_id(202),fixture_id(210));
insert into atlas.people_role_assignments(person_id,role_id) values
  (fixture_id(102),fixture_id(201)),(fixture_id(103),fixture_id(202)),(fixture_id(104),fixture_id(201));
insert into atlas.enrollees(id,person_id) values(fixture_id(51),fixture_id(101)),(fixture_id(52),fixture_id(107));
insert into atlas.enrollments values(fixture_id(61),fixture_id(51),'active'),(fixture_id(62),fixture_id(52),'active');
insert into atlas.navigator_assignments values(fixture_id(61),fixture_id(102),null),(fixture_id(62),fixture_id(104),null);
insert into atlas.supervisor_navigator_assignments values(fixture_id(103),fixture_id(102),null);

-- Synthetic catalog fixtures for scripts/test-commission-evidence.py, never a project migration.
create schema atlas;
create schema auth;
create schema storage;
create role anon;
create role authenticated;
grant usage on schema atlas, storage to anon, authenticated;
create table auth.users (id uuid primary key, email text);
create table atlas.people (id uuid primary key, external_ref text);
create table atlas.authorization_settings (setting_key text, enabled boolean);
create table storage.buckets (id text primary key, public boolean not null);
insert into storage.buckets values ('profile-images',false);
create table storage.objects (bucket_id text, name text, holder name);
alter table storage.objects enable row level security;
grant select on storage.objects to anon, authenticated;
create schema atlas_media_private;
grant usage on schema atlas_media_private to authenticated;
create function atlas_media_private.can_access_object(key text, writing boolean)
returns boolean language sql stable as $$ select split_part(key,'/',2)=current_user $$;
create policy private_sample on storage.objects for select to authenticated
  using (bucket_id='profile-images' and atlas_media_private.can_access_object(name,false));
create table atlas.app_config_documents (
  config_key text, holder name, surface text default 'singlepane', version text default 'runtime-v1'
);
alter table atlas.app_config_documents enable row level security;
grant select,insert,update on atlas.app_config_documents to authenticated;
create policy own_config on atlas.app_config_documents to authenticated using (holder=current_user);
create policy quarantine on atlas.app_config_documents as restrictive for all to public
  using (config_key<>'navigator_program_state') with check (config_key<>'navigator_program_state');
insert into atlas.app_config_documents(config_key,holder) values ('navigator_program_state','authenticated'),('route_logs','sample_peer');
do $$
declare t text;
begin
  foreach t in array array['navigator_ipscc_encounter_submissions','navigator_ips_self_assessments',
    'supervisor_ips_assessments','navigator_create_sessions','navigator_create_reflections','profile_images','account_profile_images',
    'enrollee_case_intakes','enrollee_route_assignments','enrollee_timeline_configs',
    'enrollee_route_log_events','enrollee_regulation_review_settings']
  loop
    execute format('create table atlas.%I (holder name, mark text)', t);
    execute format('alter table atlas.%I enable row level security', t);
    if t <> 'navigator_ipscc_encounter_submissions' then
      execute format('grant select on atlas.%I to authenticated', t);
    end if;
    execute format('create policy own_sample on atlas.%I to authenticated using (holder=current_user)', t);
  end loop;
end $$;

-- Add test regressions.
create role sample_inherited;
grant sample_inherited to authenticated;
grant insert (mark) on atlas.navigator_ipscc_encounter_submissions to sample_inherited;
create policy renamed_policy on atlas.navigator_ipscc_encounter_submissions
  for insert to sample_inherited with check (true);
grant delete on atlas.navigator_ips_self_assessments to public;
create policy public_delete on atlas.navigator_ips_self_assessments for delete using (true);
grant update on atlas.navigator_create_sessions to authenticated;
create policy legacy_update on atlas.navigator_create_sessions for update to authenticated using (true);
grant truncate on atlas.navigator_create_reflections to authenticated;
create policy legacy_key_write on atlas.app_config_documents for insert to authenticated
  with check (surface='singlepane' and version='runtime-v1' and
    (config_key='route_logs' or config_key='navigator_program_state' or config_key like 'account_settings%'));
create policy legacy_config_read on atlas.app_config_documents for select to public using (true);
create policy legacy_object_list on storage.objects for select to public
  using (bucket_id='profile-images' and name like 'accounts/%');
update storage.buckets set public=true where id='profile-images';
drop table atlas.supervisor_ips_assessments;
insert into auth.users values ('a11ce000-0000-0000-0000-000000000001','renamed@example.invalid');
alter role authenticated in database postgres set log_parameter_max_length_on_error=1024;

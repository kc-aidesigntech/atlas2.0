-- The existing bucket becomes private; its object keys, versions and bytes stay in place.
update storage.buckets set public = false where id = 'profile-images';

create schema if not exists atlas_media_private;
revoke all on schema atlas_media_private from public, anon, authenticated;
grant usage on schema atlas_media_private to authenticated;

-- Only operators can recover an unmappable legacy Uniform Resource Locator (URL) or inline image.
create table atlas_media_private.unmapped_profile_media (
  source_table text not null,
  source_id uuid not null,
  prior_value text not null,
  primary key (source_table, source_id)
);
alter table atlas_media_private.unmapped_profile_media enable row level security;
revoke all on atlas_media_private.unmapped_profile_media from public, anon, authenticated;

create table atlas.account_profile_images (
  user_id uuid primary key references auth.users(id) on delete cascade,
  storage_path text,
  legacy_data_url text,
  check (num_nonnulls(storage_path, legacy_data_url) = 1),
  check (storage_path is null or starts_with(storage_path, 'accounts/' || user_id || '/')),
  check (legacy_data_url is null or legacy_data_url ~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$')
);
alter table atlas.account_profile_images enable row level security;
revoke all on atlas.account_profile_images from public, anon, authenticated;
grant select, insert, update on atlas.account_profile_images to authenticated;
create policy account_photo_self_read on atlas.account_profile_images for select to authenticated
  using (user_id = (select auth.uid()) and (select auth.jwt()->>'is_anonymous') is distinct from 'true');
create policy account_photo_self_insert on atlas.account_profile_images for insert to authenticated
  with check (user_id = (select auth.uid()) and (select auth.jwt()->>'is_anonymous') is distinct from 'true' and legacy_data_url is null);
create policy account_photo_self_update on atlas.account_profile_images for update to authenticated
  using (user_id = (select auth.uid()) and (select auth.jwt()->>'is_anonymous') is distinct from 'true')
  with check (user_id = (select auth.uid()) and (select auth.jwt()->>'is_anonymous') is distinct from 'true' and legacy_data_url is null);

-- The definer sees the enrollee's own person link even though the roster table is staff-scoped.
create function atlas_media_private.can_access_enrollee(target uuid, writing boolean)
returns boolean language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null and (select auth.jwt()->>'is_anonymous') is distinct from 'true'
    and exists (select from atlas.people actor where actor.id = (select atlas.fn_current_person_id())
      and actor.external_ref = (select auth.uid())::text and actor.status = 'active')
    and exists (
      select from atlas.enrollees e where e.id = target and (
        (select atlas.fn_is_system_admin())
        or (not writing and e.person_id = (select atlas.fn_current_person_id()))
        or ((not writing or (select atlas.fn_has_permission('enrollee_profile.write')))
          and exists (select from atlas.enrollments en where en.enrollee_id = e.id and en.status = 'active'
            and atlas.fn_can_access_enrollment_as_staff(en.id)))
      )
    );
$$;
revoke all on function atlas_media_private.can_access_enrollee(uuid, boolean) from public, anon;
grant execute on function atlas_media_private.can_access_enrollee(uuid, boolean) to authenticated;

drop policy if exists profile_images_admin_all on atlas.profile_images;
drop policy if exists profile_images_public_select on atlas.profile_images;
drop policy if exists profile_images_public_insert on atlas.profile_images;
drop policy if exists profile_images_public_update on atlas.profile_images;
drop policy if exists profile_images_public_delete on atlas.profile_images;
drop policy if exists profile_images_authenticated_select on atlas.profile_images;
drop policy if exists profile_images_authenticated_insert on atlas.profile_images;
drop policy if exists profile_images_authenticated_update on atlas.profile_images;
drop policy if exists profile_images_authenticated_delete on atlas.profile_images;
drop policy if exists profile_images_authenticated_select_scoped on atlas.profile_images;
drop policy if exists profile_images_authenticated_insert_scoped on atlas.profile_images;
drop policy if exists profile_images_authenticated_update_scoped on atlas.profile_images;
drop policy if exists profile_images_authenticated_delete_scoped on atlas.profile_images;
revoke all on atlas.profile_images from anon, public;
create policy enrollee_photo_read on atlas.profile_images for select to authenticated
  using (atlas_media_private.can_access_enrollee(enrollee_id, false));
create policy enrollee_photo_insert on atlas.profile_images for insert to authenticated
  with check (atlas_media_private.can_access_enrollee(enrollee_id, true));
create policy enrollee_photo_update on atlas.profile_images for update to authenticated
  using (atlas_media_private.can_access_enrollee(enrollee_id, true))
  with check (atlas_media_private.can_access_enrollee(enrollee_id, true));
create policy enrollee_photo_delete on atlas.profile_images for delete to authenticated
  using (atlas_media_private.can_access_enrollee(enrollee_id, true));

-- The two current namespaces use the subject in the key. An older imported key has to be
-- named by a visible metadata row; new metadata cannot attach arbitrary imported keys.
create function atlas_media_private.can_access_object(object_name text, writing boolean)
returns boolean language sql stable security invoker set search_path = '' as $$
  select case
    when (select auth.uid()) is null or (select auth.jwt()->>'is_anonymous') = 'true' then false
    when split_part(object_name, '/', 1) = 'accounts'
      then starts_with(object_name, 'accounts/' || (select auth.uid()) || '/')
    when split_part(object_name, '/', 1) = 'enrollees' then case
      when split_part(object_name, '/', 2) ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
        then atlas_media_private.can_access_enrollee(split_part(object_name, '/', 2)::uuid, writing)
      else false end
    else not writing and exists (select from atlas.profile_images pi
      where pi.storage_bucket = 'profile-images' and pi.storage_path = object_name)
  end;
$$;
revoke all on function atlas_media_private.can_access_object(text, boolean) from public, anon;
grant execute on function atlas_media_private.can_access_object(text, boolean) to authenticated;

drop policy if exists storage_profile_images_public_read on storage.objects;
drop policy if exists storage_profile_images_public_read_accounts on storage.objects;
drop policy if exists storage_profile_images_public_insert on storage.objects;
drop policy if exists storage_profile_images_public_update on storage.objects;
drop policy if exists storage_profile_images_public_delete on storage.objects;
drop policy if exists storage_profile_images_authenticated_read on storage.objects;
drop policy if exists storage_profile_images_authenticated_insert on storage.objects;
drop policy if exists storage_profile_images_authenticated_update on storage.objects;
drop policy if exists storage_profile_images_authenticated_delete on storage.objects;
drop policy if exists storage_profile_images_admin_insert on storage.objects;
drop policy if exists storage_profile_images_admin_update on storage.objects;
drop policy if exists storage_profile_images_admin_delete on storage.objects;

create policy private_profile_media_read on storage.objects for select to authenticated
  using (bucket_id = 'profile-images' and atlas_media_private.can_access_object(name, false));
create policy private_profile_media_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'profile-images'
    and name ~ '^(accounts|enrollees)/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(jpg|png|webp)$'
    and atlas_media_private.can_access_object(name, true));
-- A failed metadata write can discard its unreferenced upload, but not a committed photo.
create policy private_profile_media_remove on storage.objects for delete to authenticated
  using (bucket_id = 'profile-images' and atlas_media_private.can_access_object(name, true)
    and not exists (select from atlas.profile_images pi where pi.storage_bucket = bucket_id and pi.storage_path = name)
    and not exists (select from atlas.account_profile_images ai where ai.storage_path = name));

-- The roster's freshness clock advances; the roster itself carries no image or address.
create or replace function atlas.fn_sync_primary_profile_image()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op <> 'INSERT' then
    update atlas.enrollees set updated_at = now() where id = old.enrollee_id;
  end if;
  if tg_op = 'INSERT' or (tg_op = 'UPDATE' and new.enrollee_id <> old.enrollee_id) then
    update atlas.enrollees set updated_at = now() where id = new.enrollee_id;
  end if;
  return null;
end;
$$;
revoke all on function atlas.fn_sync_primary_profile_image() from public, anon, authenticated;

-- This transaction-local decoder strips old hosts, query strings and signed tokens.
create function pg_temp.profile_media_key(value text) returns text
language plpgsql immutable strict set search_path = '' as $$
declare
  path text;
begin
  path := substring(value from '^(?:https?://[^/?#]+)?/storage/v1/(?:object|render/image)/(?:public|authenticated|sign)/profile-images/([^?#]+)');
  if path is null then return value; end if;
  if path ~ '%(?![0-9A-Fa-f]{2})' then return null; end if;
  select convert_from(string_agg(case when m[1] like '\%%' then decode(substr(m[1], 2), 'hex') else convert_to(m[1], 'UTF8') end,
    ''::bytea order by n), 'UTF8') into path
    from regexp_matches(path, '(%[a-fA-F0-9]{2}|[^%]+|%)', 'g') with ordinality as parts(m, n);
  return path;
exception when data_exception then return null;
end;
$$;

-- Restore URL-only roster records when the object actually belongs to that enrollee.
insert into atlas.profile_images as pi (enrollee_id, storage_bucket, storage_path, intake_status, is_primary, ready_at)
select e.id, o.bucket_id, o.name, 'ready', true, now()
from atlas.enrollees e cross join lateral (select k.bucket_id, k.name from storage.objects k
  where k.bucket_id = 'profile-images' and k.name = pg_temp.profile_media_key(e.avatar_url) limit 1) o
where starts_with(o.name, 'enrollees/' || e.id || '/')
  and not exists (select from atlas.profile_images p where p.enrollee_id = e.id and p.is_primary)
on conflict (storage_path) do update set is_primary = true, intake_status = 'ready', ready_at = now()
  where pi.enrollee_id = excluded.enrollee_id and pi.storage_bucket = excluded.storage_bucket;

insert into atlas_media_private.unmapped_profile_media
select 'enrollees', e.id, e.avatar_url from atlas.enrollees e where e.avatar_url is not null
  and not exists (select from atlas.profile_images pi join storage.objects o on o.bucket_id = pi.storage_bucket and o.name = pi.storage_path
    where pi.enrollee_id = e.id and pi.storage_bucket = 'profile-images' and pi.storage_path = pg_temp.profile_media_key(e.avatar_url));
insert into atlas_media_private.unmapped_profile_media
select 'profile_images', pi.id, pi.public_url from atlas.profile_images pi where pi.public_url is not null
  and not exists (select from storage.objects o where o.bucket_id = pi.storage_bucket and o.name = pi.storage_path
    and o.name = pg_temp.profile_media_key(pi.public_url));
update atlas.profile_images set public_url = null where public_url is not null;
update atlas.enrollees set avatar_url = null where avatar_url is not null;
alter table atlas.enrollees add constraint enrollee_photo_not_embedded check (avatar_url is null);
alter table atlas.profile_images add constraint enrollee_photo_no_public_url check (public_url is null);
alter table atlas.profile_images add constraint enrollee_photo_subject_key
  check (storage_bucket = 'profile-images' and starts_with(storage_path, 'enrollees/' || enrollee_id || '/')) not valid;

-- A scoped account document identifies the owner of inline bytes. An unscoped document can
-- identify a bucket object only by its existing account folder, never by a supplied email.
create temporary table prior_account_media on commit drop as
with docs as (
  select d.id, d.config_key, d.version, d.updated_at, d.payload->>'avatarUrl' as prior_value,
    pg_temp.profile_media_key(d.payload->>'avatarUrl') as object_key
  from atlas.app_config_documents d where d.surface = 'singlepane'
    and (d.config_key = 'account_settings' or starts_with(d.config_key, 'account_settings:'))
    and d.payload->>'avatarUrl' is not null
)
select d.*, u.id as user_id, o.name as storage_path,
  case when d.config_key = 'account_settings:' || u.id and d.prior_value ~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$'
    then d.prior_value end as legacy_data_url
from docs d left join auth.users u on u.id::text = case when d.config_key = 'account_settings'
  then split_part(d.object_key, '/', 2) else split_part(d.config_key, ':', 2) end
left join lateral (select k.name from storage.objects k where k.bucket_id = 'profile-images' and k.name = d.object_key
  and starts_with(k.name, 'accounts/' || u.id || '/') limit 1) o on true;

insert into atlas.account_profile_images (user_id, storage_path, legacy_data_url)
select distinct on (user_id) user_id, storage_path, legacy_data_url from prior_account_media
where user_id is not null and num_nonnulls(storage_path, legacy_data_url) = 1
order by user_id, (config_key <> 'account_settings') desc, (version = 'runtime-v1') desc, updated_at desc, id;
insert into atlas_media_private.unmapped_profile_media
select 'app_config_documents', p.id, p.prior_value from prior_account_media p
where not exists (select from atlas.account_profile_images a where a.user_id = p.user_id
  and (a.storage_path = p.storage_path or a.legacy_data_url = p.legacy_data_url));
update atlas.app_config_documents d set payload = d.payload - 'avatarUrl' from prior_account_media p where p.id = d.id;
alter table atlas.app_config_documents add constraint account_photo_not_embedded check (
  surface <> 'singlepane' or not (config_key = 'account_settings' or starts_with(config_key, 'account_settings:'))
  or payload->>'avatarUrl' is null);

-- The partial unique index serializes concurrent replacements; the previous blob remains private.
create function atlas.fn_set_primary_profile_image(p_enrollee_id uuid, p_storage_path text, p_mime_type text, p_file_size_bytes bigint)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  if not atlas_media_private.can_access_enrollee(p_enrollee_id, true)
    or not exists (select from storage.objects where bucket_id = 'profile-images' and name = p_storage_path
      and starts_with(name, 'enrollees/' || p_enrollee_id || '/')) then
    raise exception 'Profile image is unavailable' using errcode = '42501';
  end if;
  insert into atlas.profile_images (enrollee_id, storage_path, mime_type, file_size_bytes, intake_status, is_primary, ready_at)
  values (p_enrollee_id, p_storage_path, p_mime_type, p_file_size_bytes, 'ready', true, now())
  on conflict (enrollee_id) where is_primary do update set
    storage_bucket = excluded.storage_bucket, storage_path = excluded.storage_path, public_url = null,
    original_filename = null, mime_type = excluded.mime_type, file_size_bytes = excluded.file_size_bytes,
    intake_status = 'ready', ready_at = now(), updated_at = now();
end;
$$;
revoke all on function atlas.fn_set_primary_profile_image(uuid, text, text, bigint) from public, anon;
grant execute on function atlas.fn_set_primary_profile_image(uuid, text, text, bigint) to authenticated;
notify pgrst, 'reload schema';

create function public.fixture_actor(n int, admin boolean default false, guest boolean default false) returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object('sub',fixture_id(n), 'email','actor-' || n || '@example.test',
    'is_anonymous',guest,'app_metadata',jsonb_build_object('atlas_role',case when admin then 't4plus' end))::text,false)
$$;
create function public.fixture_sees(object_key text) returns boolean language sql stable as $$
  select exists (select from storage.objects where bucket_id='profile-images' and name=object_key)
$$;
create function public.fixture_new_key(kind text,n int) returns text language sql immutable as $$
  select kind || '/' || fixture_id(n) || '/' || fixture_id(990) || '.png'
$$;
select fixture_require((select not public from storage.buckets where id='profile-images'), 'old public route disabled at origin');
select fixture_require(not exists((select * from storage.objects except select * from fixture_before)
  union all (select * from fixture_before except select * from storage.objects)), 'every original key, id and byte preserved');
select fixture_require(not exists(select from atlas.enrollees where avatar_url is not null), 'roster has no image address');
select fixture_require(not exists(select from atlas.profile_images where public_url is not null), 'metadata has no public address');
select fixture_require(not exists(select from atlas.app_config_documents where payload ? 'avatarUrl')
  and exists(select from atlas.app_config_documents where payload->>'organization'='Fixture Station'), 'only the old avatar removed from settings');
select fixture_require((select count(*)=2 from atlas_media_private.unmapped_profile_media), 'external and mismatched account references held privately');
select fixture_require(fixture_denied($q$update atlas.enrollees set avatar_url='https://external.example.test/old.jpg'$q$)
  and fixture_denied($q$update atlas.app_config_documents set payload='{"avatarUrl":"data:image/png;base64,ZmFrZQ=="}'$q$),
  'an old writer cannot reintroduce a roster address or embed image bytes in settings');

set role anon;
select fixture_require(not exists (select from storage.objects), 'signed-out reads and listings empty');
select fixture_require(not has_table_privilege('atlas.profile_images','select')
  and not has_table_privilege('atlas.account_profile_images','select'), 'signed-out metadata denied');
reset role;
set role authenticated;
select fixture_actor(1);
select fixture_require((select count(*)=1 from atlas.profile_images) and fixture_sees('enrollees/' || fixture_id(51) || '/older file.png')
  and not fixture_sees('manual/imported.jpg'), 'self can read restored URL-only photo, not other enrollee');
select fixture_require(fixture_denied($q$insert into storage.objects(bucket_id,name) values('profile-images',fixture_new_key('enrollees',51))$q$),
  'self cannot replace an enrollee photo');

select fixture_actor(2);
select fixture_require((select count(*)=1 from atlas.profile_images) and not fixture_sees('manual/imported.jpg'), 'navigator sees assigned enrollee only');
insert into storage.objects(bucket_id,name) values('profile-images',fixture_new_key('enrollees',51));
select atlas.fn_set_primary_profile_image(fixture_id(51),fixture_new_key('enrollees',51),'image/png',3);
select atlas.fn_set_primary_profile_image(fixture_id(51),fixture_new_key('enrollees',51),'image/png',3);
select fixture_require((select count(*)=1 and bool_and(storage_path=fixture_new_key('enrollees',51) and original_filename is null)
  from atlas.profile_images where is_primary), 'retry keeps one current opaque pointer');
delete from storage.objects where name=fixture_new_key('enrollees',51);
select fixture_require(fixture_sees(fixture_new_key('enrollees',51)), 'cleanup cannot erase a committed photo');
select fixture_require(fixture_denied($q$insert into storage.objects(bucket_id,name) values('profile-images',fixture_new_key('enrollees',52))$q$)
  and fixture_denied($q$insert into storage.objects(bucket_id,name) values('profile-images','enrollees/'||fixture_id(51)||'/personal-name.jpg')$q$)
  and fixture_denied($q$insert into atlas.profile_images(enrollee_id,storage_path) values(fixture_id(51),'manual/unowned.jpg')$q$),
  'wrong subject, identifying new name and unscoped metadata denied');
select fixture_actor(3);
select fixture_require(fixture_sees(fixture_new_key('enrollees',51)) and not fixture_sees('manual/imported.jpg'), 'supervisor sees active team only');
select atlas.fn_set_primary_profile_image(fixture_id(51),fixture_new_key('enrollees',51),'image/png',3);
select fixture_actor(4);
select fixture_require(fixture_sees('manual/imported.jpg') and not fixture_sees(fixture_new_key('enrollees',51))
  and (select count(*)=1 from atlas.account_profile_images), 'unrelated navigator sees only own assigned import and own account');
select fixture_actor(5);
select fixture_require(fixture_sees('accounts/'||fixture_id(5)||'/older account.jpg') and not fixture_sees('accounts/'||fixture_id(4)||'/old.jpg')
  and not exists(select from atlas.profile_images), 'partner can read own migrated avatar only');
insert into storage.objects(bucket_id,name) values('profile-images',fixture_new_key('accounts',5));
insert into atlas.account_profile_images(user_id,storage_path) values(fixture_id(5),fixture_new_key('accounts',5))
  on conflict(user_id) do update set storage_path=excluded.storage_path, legacy_data_url=null;
select fixture_require(fixture_denied($q$insert into storage.objects(bucket_id,name) values('profile-images',fixture_new_key('accounts',6))$q$)
  and fixture_denied($q$insert into atlas.account_profile_images(user_id,storage_path) values(fixture_id(4),fixture_new_key('accounts',4)) on conflict(user_id) do update set storage_path=excluded.storage_path$q$),
  'another account cannot be changed');
select fixture_actor(6);
select fixture_require((select count(*)=1 and bool_and(legacy_data_url='data:image/png;base64,ZmFrZQ==') from atlas.account_profile_images),
  'legacy inline photo is owner-readable only');
select fixture_actor(7);
select fixture_require(fixture_sees('manual/imported.jpg') and not exists(select from atlas.account_profile_images), 'self reads scoped import, not an external image');
select fixture_actor(9,true);
select fixture_require((select count(*)=2 from atlas.profile_images) and not fixture_sees(fixture_new_key('accounts',5))
  and not has_schema_privilege('atlas_media_private','create')
  and not has_table_privilege('atlas_media_private.unmapped_profile_media','select'), 'coordinator enrollee access does not open private accounts or recovery values');
select fixture_actor(2,false,true);
select fixture_require(not exists(select from storage.objects) and not exists(select from atlas.profile_images), 'anonymous sign-in gets no identifying media');
reset role;

insert into atlas.user_permission_exceptions values(fixture_id(102),fixture_id(210),'deny',now(),null);
set role authenticated;
select fixture_actor(2);
select fixture_require(fixture_sees(fixture_new_key('enrollees',51)) and
  fixture_denied($q$select atlas.fn_set_primary_profile_image(fixture_id(51),fixture_new_key('enrollees',51),'image/png',3)$q$), 'denied write permission wins over assignment');
reset role;
update atlas.navigator_assignments set ends_on=current_date where enrollment_id=fixture_id(61);
set role authenticated;
select fixture_require(not fixture_sees(fixture_new_key('enrollees',51)), 'revoked navigator cannot reload object');
select fixture_actor(3);
select fixture_require(not fixture_sees(fixture_new_key('enrollees',51)), 'revoked navigator edge also closes supervisor access');
reset role;

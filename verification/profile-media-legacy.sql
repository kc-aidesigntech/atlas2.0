insert into storage.objects(bucket_id,name,fixture_bytes) values
 ('profile-images','enrollees/' || fixture_id(51) || '/older file.png','fixture-one'),
 ('profile-images','manual/imported.jpg','fixture-two'),
 ('profile-images','accounts/' || fixture_id(5) || '/older account.jpg','fixture-three'),
 ('profile-images','accounts/' || fixture_id(4) || '/old.jpg','fixture-four');
insert into atlas.profile_images(enrollee_id, storage_path, public_url, is_primary, intake_status)
values(fixture_id(52),'manual/imported.jpg','/storage/v1/object/public/profile-images/manual/imported.jpg',true,'ready');
update atlas.enrollees set avatar_url = 'https://storage.example.test/storage/v1/object/public/profile-images/enrollees/'
  || fixture_id(51) || '/older%20file.png' where id = fixture_id(51);
insert into atlas.app_config_documents(config_key,payload) values
 ('account_settings:' || fixture_id(5), jsonb_build_object('organization','Fixture Station','avatarUrl',
   'https://storage.example.test/storage/v1/render/image/public/profile-images/accounts/' || fixture_id(5) || '/older%20account.jpg?width=24')),
 ('account_settings',jsonb_build_object('avatarUrl','/storage/v1/object/public/profile-images/accounts/' || fixture_id(4) || '/old.jpg')),
 ('account_settings:' || fixture_id(6),jsonb_build_object('avatarUrl','data:image/png;base64,ZmFrZQ==')),
 ('account_settings:' || fixture_id(7),jsonb_build_object('avatarUrl','https://external.example.test/old.jpg')),
 ('account_settings:' || fixture_id(8),jsonb_build_object('avatarUrl',
   '/storage/v1/object/public/profile-images/accounts/' || fixture_id(5) || '/older%20account.jpg'));
create table public.fixture_before as select * from storage.objects;
select fixture_require((select public from storage.buckets where id='profile-images'), 'historical public origin');
set role anon;
select fixture_require((select count(*)=3 from storage.objects), 'historical public enrollee and account metadata');
reset role;

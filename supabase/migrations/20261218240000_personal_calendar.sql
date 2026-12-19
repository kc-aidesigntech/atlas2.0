-- One private calendar link per person. Only its Secure Hash Algorithm 256-bit
-- (SHA-256) digest reaches the database; link_id identifies a generation, not a credential.
create table atlas.personal_calendar_links (
  person_id uuid primary key references atlas.people(id) on delete cascade,
  account_id uuid not null references auth.users(id) on delete cascade,
  link_id uuid not null default gen_random_uuid(),
  token_digest text not null unique check (token_digest ~ '^[0-9a-f]{64}$')
);
alter table atlas.personal_calendar_links enable row level security;
revoke all on atlas.personal_calendar_links from public, anon, authenticated, service_role;

-- Only changes to exported fields or ownership increment the event revision.
alter table atlas.shift_slots
  add column calendar_sequence integer not null default 0,
  add column calendar_revised_at timestamptz;

create function atlas.fn_calendar_stamp_revision()
returns trigger language plpgsql set search_path = '' as $$
begin
  if (new.kind, new.starts_at, new.ends_at, new.assignee_person_id, new.completed_at, new.cancelled_at)
     is distinct from (old.kind, old.starts_at, old.ends_at, old.assignee_person_id, old.completed_at, old.cancelled_at) then
    new.calendar_sequence := old.calendar_sequence + 1;
    new.calendar_revised_at := statement_timestamp();
  else
    new.calendar_sequence := old.calendar_sequence;
    new.calendar_revised_at := old.calendar_revised_at;
  end if;
  return new;
end
$$;
create trigger trg_calendar_stamp_revision before update on atlas.shift_slots
  for each row execute function atlas.fn_calendar_stamp_revision();

-- Both the signed-in caller and the subscription owner resolve by external reference first, then email.
create function atlas.fn_person_for_identity(account_id uuid, account_email text)
returns uuid language sql stable set search_path = '' as $$
  select p.id from atlas.people p
  where p.external_ref = account_id::text or lower(p.email) = lower(nullif(account_email, ''))
  order by case when p.external_ref = account_id::text then 0 else 1 end, p.id
  limit 1
$$;
create or replace function atlas.fn_current_person_id()
returns uuid language sql stable security definer set search_path = '' as $$
  select atlas.fn_person_for_identity(auth.uid(), auth.jwt()->>'email')
$$;

-- The same admin check accepts the signed-in caller or the account read from Auth.
create function atlas.fn_is_system_admin(person_id uuid, role_claim text)
returns boolean language sql stable set search_path = '' as $$
  select atlas.fn_normalize_role_key(role_claim) = 't4plus' or exists (
    select from atlas.people_role_assignments a join atlas.roles r on r.id = a.role_id
    where a.person_id = $1 and r.role_key = 't4plus' and a.starts_on <= current_date
      and (a.ends_on is null or a.ends_on >= current_date)
  )
$$;
create or replace function atlas.fn_is_system_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select atlas.fn_is_system_admin(atlas.fn_current_person_id(), auth.jwt()->'app_metadata'->>'atlas_role')
$$;
revoke all on function atlas.fn_person_for_identity(uuid,text), atlas.fn_is_system_admin(uuid,text)
  from public, anon, authenticated, service_role;

-- A private link supplies its stored account; the reader never changes the request's identity.
create function atlas.fn_calendar_scope(owner_account uuid)
returns table(owner_person uuid, allowed_kinds text[]) language sql stable security definer set search_path = '' as $$
  select p.id, array(
    select k from unnest(array['respite', 'warmline']) k
    where atlas.fn_is_system_admin(p.id, u.raw_app_meta_data->>'atlas_role')
       or atlas.fn_person_has_permission(p.id, 'supervision.give')
       or atlas.fn_person_has_permission(p.id, atlas.fn_shift_permission_for_kind(k))
  )
  from auth.users u join atlas.people p on p.id = atlas.fn_person_for_identity(u.id, u.email)
  where u.id = owner_account and u.deleted_at is null and u.is_anonymous is not true
    and (u.banned_until is null or u.banned_until <= now()) and p.person_type = 'staff' and p.status = 'active'
$$;

create function atlas.fn_calendar_require_owner()
returns table(owner_person uuid, allowed_kinds text[]) language plpgsql stable security definer set search_path = '' as $$
declare
  current_person uuid := atlas.fn_current_person_id();
begin
  select s.owner_person, s.allowed_kinds into owner_person, allowed_kinds from atlas.fn_calendar_scope(auth.uid()) s;
  if owner_person is null or owner_person is distinct from current_person or cardinality(allowed_kinds) = 0 then
    raise exception 'Current staff schedule access required' using errcode = '42501';
  end if;
  return next;
end
$$;

-- No month window or client-supplied person. Drafts never enter shift_slots.
create function atlas.fn_calendar_events(owner_person uuid, allowed_kinds text[])
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', s.id, 'kind', s.kind, 'starts_at', s.starts_at, 'ends_at', s.ends_at,
    'sequence', s.calendar_sequence, 'revised_at', coalesce(s.calendar_revised_at, s.created_at)
  ) order by s.starts_at, s.id), '[]'::jsonb)
  from atlas.shift_slots s
  where s.assignee_person_id = owner_person and s.status in ('covered', 'offered')
    and s.kind = any(allowed_kinds) and s.completed_at is null and s.cancelled_at is null
$$;

create function atlas.fn_my_calendar_snapshot()
returns jsonb language sql stable security definer set search_path = '' as $$
  select atlas.fn_calendar_events(owner_person, allowed_kinds) from atlas.fn_calendar_require_owner()
$$;

create function atlas.fn_my_calendar_link()
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare owner_person uuid := (select o.owner_person from atlas.fn_calendar_require_owner() o);
begin
  return (select link_id from atlas.personal_calendar_links where person_id = owner_person);
end
$$;

create function atlas.fn_set_my_calendar_link(new_digest text, expected_link uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  owner_person uuid := (select o.owner_person from atlas.fn_calendar_require_owner() o);
  next_link uuid;
begin
  if new_digest is null or new_digest !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid calendar credential' using errcode = '22023';
  end if;
  if expected_link is null then
    insert into atlas.personal_calendar_links(person_id, account_id, token_digest)
    values (owner_person, auth.uid(), new_digest)
    on conflict (person_id) do nothing returning link_id into next_link;
  else
    update atlas.personal_calendar_links
    set link_id = gen_random_uuid(), account_id = auth.uid(), token_digest = new_digest
    where person_id = owner_person and link_id = expected_link and token_digest <> new_digest
    returning link_id into next_link;
  end if;
  if next_link is null then
    raise exception 'Calendar link changed; reload its status' using errcode = '40001';
  end if;
  return next_link;
end
$$;

create function atlas.fn_revoke_my_calendar_link(expected_link uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare current_owner uuid := atlas.fn_current_person_id();
begin
  if current_owner is null or not exists (select from atlas.fn_calendar_scope(auth.uid()) s where s.owner_person = current_owner) then
    raise exception 'Signed-in account required' using errcode = '42501';
  end if;
  delete from atlas.personal_calendar_links where person_id = current_owner and link_id = expected_link;
  if not found and exists (select 1 from atlas.personal_calendar_links where person_id = current_owner) then
    raise exception 'Calendar link changed; reload its status' using errcode = '40001';
  end if;
end
$$;

-- A scalar null conceals unknown, revoked, replaced and ineligible links alike.
create function atlas.fn_read_calendar_feed(p_digest text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select atlas.fn_calendar_events(l.person_id, s.allowed_kinds)
  from atlas.personal_calendar_links l
  cross join lateral atlas.fn_calendar_scope(l.account_id) s
  where l.token_digest = p_digest and l.person_id = s.owner_person and cardinality(s.allowed_kinds) > 0
$$;

revoke all on function atlas.fn_calendar_stamp_revision(), atlas.fn_calendar_scope(uuid),
  atlas.fn_calendar_require_owner(), atlas.fn_calendar_events(uuid, text[]),
  atlas.fn_my_calendar_snapshot(), atlas.fn_my_calendar_link(), atlas.fn_set_my_calendar_link(text, uuid),
  atlas.fn_revoke_my_calendar_link(uuid), atlas.fn_read_calendar_feed(text)
  from public, anon, authenticated, service_role;
grant execute on function atlas.fn_my_calendar_snapshot(), atlas.fn_my_calendar_link(),
  atlas.fn_set_my_calendar_link(text, uuid), atlas.fn_revoke_my_calendar_link(uuid) to authenticated;
grant execute on function atlas.fn_read_calendar_feed(text) to service_role;

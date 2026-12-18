-- Thresholds that age a wallet card from new to used to tattered.
--
-- One row per card number. The wallet counts that card's correlated events
-- for the signed-in person and compares the count with these two numbers.
-- Row-Level Security (RLS): every signed-in person reads the rows. A system
-- administrator updates the two thresholds. Rows are inserted by this
-- migration only.

create table if not exists atlas.card_aging_thresholds (
  card_number text primary key check (card_number in ('nav-001', 'nav-002', 'nav-003')),
  label text not null check (length(btrim(label)) > 0),
  used_after integer not null check (used_after >= 1),
  tattered_after integer not null,
  updated_at timestamptz not null default now(),
  updated_by_person_id uuid references atlas.people(id) on delete set null,
  constraint card_aging_thresholds_order_check check (tattered_after > used_after)
);

comment on table atlas.card_aging_thresholds is
  'Event counts that move wallet cards nav-001, nav-002, and nav-003 from new to used to tattered.';
comment on column atlas.card_aging_thresholds.used_after is
  'The card becomes used when its correlated-event count reaches this number.';
comment on column atlas.card_aging_thresholds.tattered_after is
  'The card becomes tattered when its correlated-event count reaches this number.';

create or replace function atlas.fn_card_aging_thresholds_stamp()
returns trigger
language plpgsql
set search_path = atlas, public
as $$
begin
  new.updated_at := now();
  new.updated_by_person_id := atlas.fn_current_person_id();
  return new;
end;
$$;

drop trigger if exists trg_card_aging_thresholds_stamp on atlas.card_aging_thresholds;
create trigger trg_card_aging_thresholds_stamp
  before update on atlas.card_aging_thresholds
  for each row execute function atlas.fn_card_aging_thresholds_stamp();

alter table atlas.card_aging_thresholds enable row level security;

drop policy if exists card_aging_thresholds_select on atlas.card_aging_thresholds;
create policy card_aging_thresholds_select on atlas.card_aging_thresholds
  for select to authenticated
  using (true);

drop policy if exists card_aging_thresholds_admin_update on atlas.card_aging_thresholds;
create policy card_aging_thresholds_admin_update on atlas.card_aging_thresholds
  for update to authenticated
  using (atlas.fn_is_system_admin())
  with check (atlas.fn_is_system_admin());

revoke all on table atlas.card_aging_thresholds from public, anon, authenticated;
grant select on table atlas.card_aging_thresholds to authenticated;
grant update (used_after, tattered_after) on table atlas.card_aging_thresholds to authenticated;
grant select, insert, update, delete on table atlas.card_aging_thresholds to service_role;

insert into atlas.card_aging_thresholds (card_number, label, used_after, tattered_after)
values
  ('nav-001', 'Enrollee survey', 3, 10),
  ('nav-002', 'Self-reflection survey', 3, 10),
  ('nav-003', 'C.R.E.A.T.E. supervision', 3, 10)
on conflict (card_number) do nothing;

notify pgrst, 'reload schema';

-- Form schedules: the repeat rule of each form that falls due on a schedule.
--
-- One row per form. The My Wallet task pad reads a form's row to decide when
-- the form is due: the form is due from the start of its latest occurrence
-- until a record is saved. A row repeats every `interval_count` hours, days,
-- weeks or months, counted from `anchor_date`:
--   hourly   every N hours from the start of `anchor_date`
--   daily    every N days
--   weekly   every N weeks, on each day in `weekdays` (0 Sunday .. 6 Saturday)
--   monthly  every N months, on each day in `month_days` (a day past the
--            month's end falls on its last day), or on the `nth_week`
--            (1 .. 4, -1 last) `nth_weekday` of the month
--
-- Row-Level Security (RLS): every signed-in person reads the rows. A system
-- administrator (`atlas.fn_is_system_admin()`) updates the rule columns. Rows
-- are inserted and deleted by migrations only.

create table if not exists atlas.form_schedules (
  form_key text primary key check (form_key ~ '^[a-z][a-z0-9_]*$'),
  label text not null check (length(btrim(label)) > 0),
  is_active boolean not null default true,
  frequency text not null check (frequency in ('hourly', 'daily', 'weekly', 'monthly')),
  interval_count integer not null default 1 check (interval_count between 1 and 99),
  weekdays smallint[] not null default '{}'
    check (weekdays <@ array[0, 1, 2, 3, 4, 5, 6]::smallint[]),
  monthly_mode text check (monthly_mode in ('day_of_month', 'nth_weekday')),
  month_days smallint[] not null default '{}'
    check (
      month_days <@ array[
        1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16,
        17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31
      ]::smallint[]
    ),
  nth_week smallint check (nth_week in (1, 2, 3, 4, -1)),
  nth_weekday smallint check (nth_weekday between 0 and 6),
  anchor_date date not null default current_date,
  updated_at timestamptz not null default now(),
  updated_by_person_id uuid references atlas.people(id) on delete set null,
  -- A weekly rule names at least one weekday.
  constraint form_schedules_weekly_days_check check (frequency <> 'weekly' or cardinality(weekdays) > 0),
  -- A monthly rule names its mode and that mode's days. Each branch tests for
  -- null first, so a null column fails the check instead of passing as unknown.
  constraint form_schedules_monthly_rule_check check (
    frequency <> 'monthly'
    or (
      monthly_mode is not null
      and (
        (monthly_mode = 'day_of_month' and cardinality(month_days) > 0)
        or (monthly_mode = 'nth_weekday' and nth_week is not null and nth_weekday is not null)
      )
    )
  )
);

comment on table atlas.form_schedules is
  'Repeat rule of each scheduled form; read by every signed-in person, updated by a system administrator.';
comment on column atlas.form_schedules.anchor_date is
  'The repeat count starts on this date, and the form does not fall due before it.';
comment on column atlas.form_schedules.weekdays is
  'Weekly rule: the days it falls due on, 0 Sunday through 6 Saturday.';
comment on column atlas.form_schedules.month_days is
  'Monthly rule by day: 1 through 31; a day past the month''s end falls on its last day.';
comment on column atlas.form_schedules.nth_week is
  'Monthly rule by weekday: 1 through 4, or -1 for the last.';

-- Each update writes the time and the person who made it.
create or replace function atlas.fn_form_schedules_stamp()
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

drop trigger if exists trg_form_schedules_stamp on atlas.form_schedules;
create trigger trg_form_schedules_stamp
  before update on atlas.form_schedules
  for each row execute function atlas.fn_form_schedules_stamp();

alter table atlas.form_schedules enable row level security;

drop policy if exists form_schedules_authenticated_select on atlas.form_schedules;
create policy form_schedules_authenticated_select on atlas.form_schedules
  for select to authenticated
  using (true);

drop policy if exists form_schedules_admin_update on atlas.form_schedules;
create policy form_schedules_admin_update on atlas.form_schedules
  for update to authenticated
  using (atlas.fn_is_system_admin())
  with check (atlas.fn_is_system_admin());

-- `authenticated` updates the rule columns only; `form_key`, `label` and the
-- two stamp columns are not granted.
revoke all on table atlas.form_schedules from public, anon, authenticated;
grant select on table atlas.form_schedules to authenticated;
grant update (
  is_active, frequency, interval_count, weekdays, monthly_mode, month_days, nth_week, nth_weekday, anchor_date
) on table atlas.form_schedules to authenticated;
grant select, insert, update, delete on table atlas.form_schedules to service_role;

-- The four forms the My Wallet task pad schedules, each weekly on Monday.
-- 2026-01-05 is the first Monday of 2026. Intentional Peer Support Core
-- Competencies (IPSCC); Connect, Recognize, Encourage, Acknowledge, Train, and
-- Empower (C.R.E.A.T.E.).
insert into atlas.form_schedules (form_key, label, frequency, interval_count, weekdays, anchor_date)
values
  ('ipscc_encounter', 'enrollee IPSCC survey', 'weekly', 1, '{1}', '2026-01-05'),
  ('self_reflection', 'self-reflection', 'weekly', 1, '{1}', '2026-01-05'),
  ('create_session', 'supervisor C.R.E.A.T.E. session', 'weekly', 1, '{1}', '2026-01-05'),
  ('supervisor_weekly_review', 'supervisor review of a navigator', 'weekly', 1, '{1}', '2026-01-05')
on conflict (form_key) do nothing;

-- The runner coordinates two sessions in its own disposable cluster. The seed commits so both sessions see it.
\set ON_ERROR_STOP on
\if :{?seed}
begin;
insert into auth.users(id,email) values ('accc0000-0000-4000-8000-000000000001','claimant@calendar.invalid');
insert into atlas.user_permission_exceptions(person_id,permission_id,effect)
  select 'accc0000-0000-4000-8000-000000000001',id,'allow' from atlas.permissions where permission_key='respite_shifts.take';
insert into atlas.shift_slots(id,kind,label,starts_at,ends_at,status)
  select slot::uuid,'respite','Concurrent claim',now()+interval '10 days',now()+interval '10 days 2 hours','open'
  from (values ('accc0000-0000-4000-8000-000000000002'),('accc0000-0000-4000-8000-000000000003')) slots(slot);
commit;
\elif :{?inspect}
do $$
begin
  if not exists(select from atlas.shift_slots where id='accc0000-0000-4000-8000-000000000002'
      and status='covered' and assignee_person_id='accc0000-0000-4000-8000-000000000001' and calendar_sequence=1)
    or not exists(select from atlas.shift_slots where id='accc0000-0000-4000-8000-000000000003'
      and status='open' and assignee_person_id is null and calendar_sequence=0)
  then raise exception 'Concurrent claim left duplicate coverage or updated the losing event revision'; end if;
end $$;
\else
begin;
set local role authenticated;
set local request.jwt.claims='{"sub":"accc0000-0000-4000-8000-000000000001","role":"authenticated"}';
select atlas.fn_shift_take(:'slot');
set constraints all immediate;
\endif

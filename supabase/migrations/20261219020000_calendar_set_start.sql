-- A set can begin on a Wednesday even when its first blocked interval is on Friday.
alter table atlas.calendar_availability_sets
  add column effective_from date check (isfinite(effective_from));

create function atlas.fn_calendar_save_availability(
  target_id uuid, set_label text, set_zone text, repeats_weekly boolean, until_date date,
  blocks jsonb, effective_from date
) returns uuid language plpgsql security definer set search_path = '' as $$
declare saved uuid;
begin
  if effective_from is null or not isfinite(effective_from) or exists (
    select from jsonb_to_recordset(blocks) b(local_date date) where b.local_date < effective_from
  ) then raise exception 'From must be on or before every block’s first date.' using errcode='22023'; end if;
  saved := atlas.fn_calendar_save_availability(target_id,set_label,set_zone,repeats_weekly,until_date,blocks);
  update atlas.calendar_availability_sets s set effective_from=fn_calendar_save_availability.effective_from
    where s.id=saved and s.effective_from is distinct from fn_calendar_save_availability.effective_from;
  return saved;
end $$;

drop function atlas.fn_calendar_my_availability();
create function atlas.fn_calendar_my_availability() returns table(
  id uuid, label text, zone text, weekly boolean, until_date date, blocks jsonb, effective_from date
) language sql stable security definer set search_path = '' as $$
  select s.id,s.label,s.zone,s.weekly,s.until_date,
    jsonb_agg(to_jsonb(b)-'set_id'-'position' order by b.position),
    least(s.effective_from,min(b.local_date))
  from atlas.calendar_availability_sets s join atlas.calendar_availability_blocks b on b.set_id=s.id
  where s.person_id=(select atlas.fn_shift_require_caller()) group by s.id order by s.label,s.id
$$;
revoke all on function atlas.fn_calendar_save_availability(uuid,text,text,boolean,date,jsonb,date),
  atlas.fn_calendar_my_availability() from public,anon,authenticated,service_role;
grant execute on function atlas.fn_calendar_save_availability(uuid,text,text,boolean,date,jsonb,date),
  atlas.fn_calendar_my_availability() to authenticated;
notify pgrst,'reload schema';

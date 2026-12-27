-- Reverse of supabase/migrations/20261227190000_team_productivity.sql. What was kept since then about who sold, collected and delivered
-- the orders that the cleanup already deleted is lost.

drop function public.admin_team_productivity(date, date, date);
drop function private.work_hours(tsmultirange);
drop function private.work_hours(timestamp, timestamp);
drop function private.work_clock(timestamp);

create or replace function private.keep_order_history() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into private.order_history as h (order_id, client_id, client_name, designer_id, created_at, due_on, delivered_at, cancelled_at)
  values (new.id, new.client_id, new.client_name, new.designer_id, new.created_at, private.to_day(new.delivery_date),
    case when new.status = 'in_Delivered' then coalesce(new.delivered_at, now()) end, case when new.status = 'cancelled' then coalesce(new.cancelled_at, now()) end)
  on conflict (order_id) do update set client_id = excluded.client_id, client_name = excluded.client_name, designer_id = excluded.designer_id,
    due_on = excluded.due_on, delivered_at = excluded.delivered_at, cancelled_at = excluded.cancelled_at;
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    update private.order_history_stages set left_at = now() where order_id = new.id and left_at is null;
    if private.is_stage(new.status) then
      insert into private.order_history_stages(order_id, stage, entered_at) values (new.id, new.status, case when tg_op = 'INSERT' then new.created_at else now() end)
      on conflict (order_id, stage, entered_at) do update set left_at = null;
    end if;
  end if;
  return null;
end;
$$;
create or replace trigger trg_z_keep_order_history after insert or update of status, client_id, client_name, designer_id, delivery_date, delivered_at on public.orders
  for each row execute function private.keep_order_history();

create or replace function private.keep_work_history() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- A file that somebody took away was not made. One that goes with its order, in the cleanup, stays.
  if tg_op = 'DELETE' then
    delete from private.order_history_works w where w.file_id = old.id and exists (select 1 from public.orders o where o.id = old.order_id);
  elsif new.production_area_code is null or new.design_asset_role = 'reference' then
    delete from private.order_history_works w where w.file_id = new.id;
  else
    insert into private.order_history_works (file_id, order_id, area, print_type, printer_id, person_id, started_at, finished_at)
    values (new.id, new.order_id, new.production_area_code, new.print_type, new.printer_id, new.assigned_to, new.started_at, coalesce(new.in_termination_at, new.completed_at))
    on conflict (file_id) do update set area = excluded.area, print_type = excluded.print_type, printer_id = excluded.printer_id,
      person_id = excluded.person_id, started_at = excluded.started_at, finished_at = excluded.finished_at;
  end if;
  return null;
end;
$$;
create or replace trigger trg_z_keep_work_history after insert or delete or update of status, production_area_code, design_asset_role, print_type, printer_id, assigned_to,
  started_at, in_termination_at, completed_at on public.order_production_files for each row execute function private.keep_work_history();

create or replace function private.keep_order_facts_in_invoice() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.order_invoices set sold_by = coalesce(old.seller_id, old.created_by), works = private.order_works(old.id)
  where order_id = old.id;
  return old;
end;
$$;

drop table private.order_history_stops;
alter table private.order_history_works drop column machine_at, drop column problems, drop column repeats;
alter table private.order_history drop column seller_id, drop column charged_by, drop column charged_at, drop column delivered_by, drop column billed;

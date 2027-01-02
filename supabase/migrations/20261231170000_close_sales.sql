-- Ventas closes (ADR 0022): the designers attend the clients, and who worked in Ventas goes on in Control de facturación with the same
-- account. Clients, orders and history stay as they are, with who sold each one. Run it right after publishing the code without the
-- page of Ventas, never before: until then those people would have no page.
-- Reverse: supabase/rollback/20261231170000_close_sales.sql

-- What each thing was before, so that it can be undone.
create table private.closed_sales (
  kind text not null check (kind in ('profile', 'order', 'invoice', 'handoff')),
  id uuid not null,
  before jsonb not null,
  closed_at timestamptz not null default now(),
  primary key (kind, id)
);
alter table private.closed_sales enable row level security;
revoke all on private.closed_sales from public, anon, authenticated;

do $$
declare
  v_order record;
  v_designer uuid;
begin
  perform set_config('app.neonprint_order_command', 'on', true);

  -- The open orders that only Ventas had: what it had not sent, and the ones with the client's own design, that no designer has.
  -- Each one goes to the active designer with the least work at that moment.
  for v_order in
    select o.id, o.status, o.designer_id from public.orders o
    join public.profiles p on p.id = coalesce(o.seller_id, o.created_by) and p.role = 'seller'
    where (o.status = 'Pending' or (o.order_design_type = 'EXTERNAL_DESING' and o.designer_id is null and o.status not in ('in_Delivered', 'cancelled')))
      and not coalesce(o.is_archived, false) and not coalesce(o.is_archived_admin, false)
    order by o.created_at
    for update of o
  loop
    -- The one who already designed it goes on with it.
    select d.id into v_designer from public.profiles d
    where d.role = 'designer' and coalesce(d.employment_status, true) and d.deleted_at is null
    order by d.id is not distinct from v_order.designer_id desc,
      (select count(*) from public.orders w where w.designer_id = d.id and w.status = 'in_Design' and not coalesce(w.is_archived, false)), d.id
    limit 1;
    if v_designer is null then raise exception 'No hay un diseñador activo que reciba las órdenes de Ventas.'; end if;

    insert into private.closed_sales(kind, id, before) values ('order', v_order.id, jsonb_build_object('status', v_order.status, 'designer_id', v_order.designer_id));
    insert into private.closed_sales(kind, id, before)
      select 'invoice', i.id, jsonb_build_object('owner_id', i.owner_id) from public.order_invoices i where i.order_id = v_order.id and i.status <> 'void';
    insert into private.closed_sales(kind, id, before)
      select 'handoff', h.id, jsonb_build_object('recipient_id', h.recipient_id) from public.order_return_handoffs h
      where h.order_id = v_order.id and h.responded_at is null and h.acknowledged_at is null;

    update public.orders set designer_id = v_designer, status = case status when 'Pending' then 'in_Design' else status end, updated_at = clock_timestamp()
    where id = v_order.id;
    update public.order_invoices set owner_id = v_designer, version = version + 1, updated_at = now() where order_id = v_order.id and status <> 'void';
    update public.order_return_handoffs set recipient_id = v_designer
    where order_id = v_order.id and responded_at is null and acknowledged_at is null;
  end loop;

  insert into private.closed_sales(kind, id, before) select 'profile', p.id, jsonb_build_object('role', p.role) from public.profiles p where p.role = 'seller';
  update public.profiles set role = 'billing' where role = 'seller';
end $$;

notify pgrst, 'reload schema';

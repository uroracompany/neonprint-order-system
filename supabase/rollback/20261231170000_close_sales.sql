-- Undoes supabase/migrations/20261231170000_close_sales.sql: who worked in Ventas gets that role back, and also the orders it had, only
-- the ones that nobody moved since. Publish first the code that still has the page of Ventas.
do $$
begin
  perform set_config('app.neonprint_order_command', 'on', true);
  update public.profiles p set role = c.before->>'role' from private.closed_sales c where c.kind = 'profile' and c.id = p.id and p.role = 'billing';

  update public.order_return_handoffs h set recipient_id = (c.before->>'recipient_id')::uuid from private.closed_sales c
  where c.kind = 'handoff' and c.id = h.id and h.responded_at is null and h.acknowledged_at is null;
  update public.order_invoices i set owner_id = (c.before->>'owner_id')::uuid, version = i.version + 1, updated_at = now()
  from private.closed_sales c, private.closed_sales o, public.orders w
  where c.kind = 'invoice' and c.id = i.id and o.kind = 'order' and o.id = i.order_id and w.id = i.order_id
    and w.status = case o.before->>'status' when 'Pending' then 'in_Design' else o.before->>'status' end;
  update public.orders w set status = o.before->>'status', designer_id = (o.before->>'designer_id')::uuid, updated_at = clock_timestamp()
  from private.closed_sales o
  where o.kind = 'order' and o.id = w.id and w.status = case o.before->>'status' when 'Pending' then 'in_Design' else o.before->>'status' end;
end $$;

drop table private.closed_sales;
notify pgrst, 'reload schema';

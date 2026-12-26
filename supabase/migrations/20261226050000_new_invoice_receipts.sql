-- A new invoice is marked as new for every cashier until that person opens it, as a new order is for whoever receives it.
-- When an invoice goes to Caja its order has no cashier yet, so the trigger of public.orders records nothing.
-- The reverse step is supabase/rollback/20261226050000_new_invoice_receipts.sql.

create function private.record_new_invoice_receipts() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and old.status = 'sent' then return null; end if;
  insert into public.order_assignment_receipts (order_id, user_id, assignment_module, assignment_source, source_assignment_id)
  select new.order_id, p.id, 'quote', 'order_invoices.status', new.id
  from public.profiles p
  where p.role = 'quote' and coalesce(p.employment_status, true) and p.deleted_at is null;
  return null;
end;
$$;
revoke all on function private.record_new_invoice_receipts() from public, anon, authenticated;

create trigger order_invoices_new_receipts
  after insert or update of status on public.order_invoices
  for each row when (new.status = 'sent')
  execute function private.record_new_invoice_receipts();

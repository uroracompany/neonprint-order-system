-- Reverse of the three migrations supabase/migrations/202612251900*_order_invoices_*.sql.
--
-- To go back to the current flow this is NOT needed: turn off "Trabajar con facturas" in Administración.
-- This removes the invoices, their amounts and their payments for good. Export the three tables first, and finish or void
-- the invoices that are still open. See docs/facturas-y-regreso.md.
begin;

drop trigger if exists trg_sync_order_invoice on public.orders;

drop function if exists
  public.invoice_flow_enabled(), public.set_invoice_flow(boolean),
  public.collect_order_invoice(uuid, integer, text, numeric, text, text, text),
  public.save_order_invoice(uuid, jsonb, integer, boolean),
  public.return_order_invoice(uuid, integer, text), public.void_order_invoice(uuid, integer, text),
  public.update_invoiced_order_work(uuid, timestamptz, jsonb), public.list_order_invoices(text, uuid),
  public.get_order_invoice_timeline(uuid);

drop table if exists public.order_invoice_payments, public.order_invoice_items, public.order_invoices, public.invoice_flow_changes;

drop function if exists
  private.sync_order_invoice(), private.broadcast_order_invoice(), private.invoice_actor_role(),
  private.invoice_order_owner(public.orders), private.invoice_order_is_open(public.orders),
  private.next_invoice_number(), private.log_invoice_event(uuid, text, jsonb);

commit;

-- Reverse of supabase/migrations/20261226041000_invoice_billing_code.sql. Run it before 20261225190000_order_invoices.sql when
-- both go. It loses the photo of the later payments; the billing codes stay in the column they had before.
begin;

drop trigger if exists trg_require_invoice_receipt on public.order_invoices;
drop function if exists
  private.require_invoice_receipt(), public.change_invoice_billing_code(uuid, integer, text),
  public.settle_invoiced_credits(uuid[], jsonb, text, text),
  public.collect_order_invoice(uuid, integer, text, numeric, text, text, text, uuid),
  private.is_invoice_receipt(uuid, uuid);
alter table public.order_invoice_payments drop column if exists receipt_file_id;
alter table public.order_invoices rename column billing_code to fiscal_number;

create or replace function public.prevent_open_credit_identity_change() returns trigger
language plpgsql security definer set search_path = 'public'
as $$
begin
  if (new.client_id is distinct from old.client_id or new.invoice_number is distinct from old.invoice_number)
    and exists (
      select 1 from public.accounts_receivable ar
      where ar.order_id = old.id and ar.status = 'open'
    ) then
    raise exception 'No se puede cambiar el cliente ni la factura de una orden con crédito pendiente.';
  end if;
  return new;
end;
$$;

-- To keep the invoices without the billing code, run again from 20261225190100_order_invoices_caja_and_sync.sql, with
-- "create or replace": collect_order_invoice and its grants, sync_order_invoice, list_order_invoices and get_order_invoice_timeline.
commit;

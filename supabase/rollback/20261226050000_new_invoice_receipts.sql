-- Reverse of supabase/migrations/20261226050000_new_invoice_receipts.sql. The marks already recorded stay: they do no harm.
drop trigger if exists order_invoices_new_receipts on public.order_invoices;
drop function if exists private.record_new_invoice_receipts();

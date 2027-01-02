-- The role of Control de facturación and the one of Ventas close (ADR 0023): who had it goes on in Control de caja with the same account,
-- and the switch of the invoices goes away, because there is no other way to work. Run it right after publishing the code of Control de
-- caja, and after 20261231170000_close_sales.sql: it stops if somebody is still in Ventas.
-- Reverse: supabase/rollback/20270102110000_one_cash_post.sql
do $$ begin
  if exists (select 1 from public.profiles where role = 'seller') then raise exception 'Somebody is still in Ventas: run close_sales first.'; end if;
end $$;

insert into private.before_cash_control(kind, name) select 'profile', p.id::text from public.profiles p where p.role = 'billing';
update public.profiles set role = 'quote' where role = 'billing';
delete from public.order_assignment_receipts where assignment_module = 'billing';

alter table public.profiles drop constraint profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('admin', 'semi_admin', 'designer', 'quote',
  'printer', 'digital_producer', 'dtf_producer', 'ploteo_producer', 'delivery')) not valid;
alter table public.order_assignment_receipts drop constraint order_assignment_receipts_assignment_module_check;
alter table public.order_assignment_receipts add constraint order_assignment_receipts_assignment_module_check
  check (assignment_module in ('sales', 'design', 'quote', 'production', 'delivery'));
do $$
declare v_def text := replace(pg_get_functiondef('public.mark_order_assignment_receipts_seen(uuid,text)'::regprocedure), chr(13), '');
begin
  if strpos(v_def, $s$'design', 'billing', 'quote'$s$) = 0 then raise exception 'Could not patch mark_order_assignment_receipts_seen'; end if;
  execute replace(v_def, $s$'design', 'billing', 'quote'$s$, $s$'design', 'quote'$s$);
end $$;

drop function public.set_invoice_flow(boolean);
drop function public.invoice_flow_enabled();
drop table public.invoice_flow_changes;

notify pgrst, 'reload schema';

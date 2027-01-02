-- Reverse of 20270102100000_cash_control.sql. Publish first the version of the code from before: the new one calls functions that go away.
-- The functions come back as the migration kept them, with who calls each one. What was confirmed stays confirmed, and the orders that
-- went to Producción stay there. Each invoice without cobro that is open has to be closed before, or this stops.
begin;
set local check_function_bodies = off;

do $$ begin
  if exists (select 1 from public.order_invoices where status = 'sent' and free_reason is not null) then raise exception 'There is an invoice without cobro waiting for Administración.'; end if;
end $$;

drop trigger trg_tell_registered_invoice_void on public.order_invoices;
drop trigger order_invoices_new_receipts on public.order_invoices;
alter table public.order_invoices add column needs_review boolean not null default false;
create table public.billing_control_changes (
  id bigint generated always as identity primary key,
  enabled boolean not null,
  changed_by uuid references public.profiles(id) on delete set null,
  changed_at timestamptz not null default now()
);
create index billing_control_changes_changed_by_idx on public.billing_control_changes(changed_by);
alter table public.billing_control_changes enable row level security;
revoke all on public.billing_control_changes from public, anon, authenticated;
grant select on public.billing_control_changes to authenticated;
create policy billing_control_changes_select_admin on public.billing_control_changes for select to authenticated
  using ((select public.current_profile_is_admin()));

do $$
declare
  v_function record;
  v_caller text;
begin
  for v_function in select b.kind, b.name, b.before from private.before_cash_control b where b.kind in ('function', 'new_function') order by b.kind desc loop
    if v_function.kind = 'new_function' then execute 'drop function ' || v_function.name; continue; end if;
    execute v_function.before->>'definition';
    execute 'revoke all on function ' || v_function.name || ' from public, anon, authenticated, service_role';
    for v_caller in select jsonb_array_elements_text(v_function.before->'callers') loop
      execute 'grant execute on function ' || v_function.name || ' to ' || case v_caller when 'public' then v_caller else quote_ident(v_caller) end;
    end loop;
  end loop;
end $$;

create trigger trg_tell_registered_invoice_void after update of status on public.order_invoices
  for each row when (new.status = 'void' and old.status <> 'void' and new.reviewed_by is not null and new.billing_code is not null)
  execute function private.tell_registered_invoice_void();
create trigger order_invoices_new_receipts after insert or update of status, needs_review on public.order_invoices
  for each row when (new.status = 'sent') execute function private.record_new_invoice_receipts();
alter policy order_invoices_select on public.order_invoices using (
  (select public.current_profile_role()) in ('admin', 'semi_admin')
  or ((select public.current_profile_role()) in ('quote', 'billing') and status <> 'draft')
  or (
    (select public.current_profile_role()) in ('designer', 'seller')
    and exists (
      select 1 from public.orders o
      where o.id = order_invoices.order_id
        and (select auth.uid()) in (o.created_by, o.seller_id, o.designer_id)
    )
  )
);

-- Without a new check of the invoices without cobro that were already approved.
alter table public.order_invoices drop constraint order_invoices_check;
alter table public.order_invoices drop column free_reason, drop column official_file_id;
alter table public.order_invoices add constraint order_invoices_check
  check (status in ('draft', 'returned', 'void') or (number is not null and total > 0)) not valid;

-- The orders that moved that day, only the ones that nobody touched since.
do $$ begin
  perform set_config('app.neonprint_order_command', 'on', true);
  update public.orders o set status = b.before->>'status', designer_id = (b.before->>'designer_id')::uuid, quote_id = (b.before->>'quote_id')::uuid, updated_at = clock_timestamp()
  from private.before_cash_control b
  where b.kind = 'order' and b.name = o.id::text and o.payment_status = 'Pending_Payment' and o.status = 'in_Design' and b.before->>'status' in ('in_Quote', 'Pending')
    and not exists (select 1 from public.order_invoices i where i.order_id = o.id and i.status <> 'void');
end $$;

drop table private.before_cash_control;
notify pgrst, 'reload schema';
commit;

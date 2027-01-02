-- Reverse of 20270102110000_one_cash_post.sql: who had the role of Control de facturación gets it back, and the switch of the invoices,
-- turned on. Who changed it is not kept. Publish first the code that still has the page of that role.
begin;
alter table public.profiles drop constraint profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('admin', 'semi_admin', 'seller', 'designer', 'quote', 'billing',
  'printer', 'digital_producer', 'dtf_producer', 'ploteo_producer', 'delivery')) not valid;
update public.profiles p set role = 'billing' from private.before_cash_control b where b.kind = 'profile' and b.name = p.id::text and p.role = 'quote';
delete from private.before_cash_control where kind = 'profile';
alter table public.order_assignment_receipts drop constraint order_assignment_receipts_assignment_module_check;
alter table public.order_assignment_receipts add constraint order_assignment_receipts_assignment_module_check
  check (assignment_module in ('sales', 'design', 'billing', 'quote', 'production', 'delivery'));
do $$ begin
  execute replace(replace(pg_get_functiondef('public.mark_order_assignment_receipts_seen(uuid,text)'::regprocedure), chr(13), ''),
    $s$'design', 'quote'$s$, $s$'design', 'billing', 'quote'$s$);
end $$;

create table public.invoice_flow_changes (
  id bigint generated always as identity primary key,
  enabled boolean not null,
  changed_by uuid references public.profiles(id) on delete set null,
  changed_at timestamptz not null default now()
);
alter table public.invoice_flow_changes enable row level security;
revoke all on public.invoice_flow_changes from public, anon, authenticated;
grant select on public.invoice_flow_changes to authenticated;
create policy invoice_flow_changes_select_admin on public.invoice_flow_changes for select to authenticated
  using ((select public.current_profile_is_admin()));
insert into public.invoice_flow_changes(enabled) values (true);
create function public.invoice_flow_enabled() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select c.enabled from public.invoice_flow_changes c order by c.id desc limit 1), false);
$$;
revoke all on function public.invoice_flow_enabled() from public, anon;
grant execute on function public.invoice_flow_enabled() to authenticated, service_role;

notify pgrst, 'reload schema';
commit;

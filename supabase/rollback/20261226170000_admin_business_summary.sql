-- Reverse of supabase/migrations/20261226170000_admin_business_summary.sql.
-- Publish first the code from before it: the new Administración calls these functions. It loses the goals, and who sold and what
-- kind of work was each invoice whose order the cleanup already deleted.
begin;
drop function public.admin_list_workshop_use();
drop function public.admin_list_team_work();
drop function public.admin_list_client_accounts();
drop function public.admin_business_summary(date);
drop function public.admin_set_business_goal(date, numeric);
drop trigger trg_z_keep_order_facts_in_invoice on public.orders;
drop function private.keep_order_facts_in_invoice();
drop function private.order_works(uuid);
alter table public.order_invoices drop column works, drop column sold_by;
drop table public.business_goals;
commit;

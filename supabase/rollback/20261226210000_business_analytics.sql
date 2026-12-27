-- Reverse of supabase/migrations/20261226210000_business_analytics.sql.
-- Publish first the code from before it: Analítica calls these functions. It loses what stayed of the orders that the cleanup
-- already deleted, and the costs that the owner wrote.
begin;
drop function public.admin_business_analytics(date, date, date);
drop function public.admin_set_business_costs(numeric, numeric, numeric, numeric, numeric);
drop table public.business_costs;
drop trigger trg_z_keep_work_history on public.order_production_files;
drop trigger trg_z_keep_order_history on public.orders;
drop function private.keep_work_history();
drop function private.keep_order_history();
drop function private.to_day(text);
drop function private.is_stage(text);
drop table private.order_history_works, private.order_history_stages, private.order_history;
commit;

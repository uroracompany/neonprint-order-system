-- Reverse of supabase/migrations/20261227100000_client_request_and_priority.sql. ERASES what Ventas wrote about what each client asked
-- for: copy public.order_requests first if it is needed. The photos stay as files of their orders. Publish the previous code first.
begin;
drop function public.set_order_priority(uuid, boolean);
drop function public.remove_order_request(uuid);
drop function public.add_order_request(uuid, text, uuid[]);
drop function public.list_order_requests(uuid);
drop table public.order_requests;
drop function private.attends_order(public.orders);
commit;

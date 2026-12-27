-- Reverse of supabase/migrations/20261227130000_private_order_files.sql: the files open again with their address alone.
update storage.buckets set public = true where id in ('order-docs', 'order-previews');
grant execute on function public.refresh_order_file_specification_summary(uuid) to authenticated;

-- Reverse of supabase/migrations/20261227160000_problem_attachments.sql. The problems stay, without their photos. Publish the
-- previous code first, because the lists read the new column.
begin;
drop function public.report_production_file_problem(uuid, text, uuid[]);
alter table public.order_production_files drop column problem_file_ids;
commit;

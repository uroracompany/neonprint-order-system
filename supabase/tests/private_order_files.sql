-- The files of the orders are private, against a real database. It ends with a rollback: nothing is saved. Run it in staging or in
-- a local copy, NEVER in production. Ends with "private files: all checks passed".
begin;
create function pg_temp.ok(p_name text, p_value boolean) returns void language plpgsql as $$
begin if p_value is not true then raise exception 'FAILED: %', p_name; end if; end $$;

do $$
begin
  perform pg_temp.ok('no folder opens with its address alone',
    not exists (select 1 from storage.buckets where id in ('order-docs', 'order-previews', 'payment-invoice') and public));
  perform pg_temp.ok('a person cannot call the summary of the files',
    not has_function_privilege('authenticated', 'public.refresh_order_file_specification_summary(uuid)', 'execute')
    and not has_function_privilege('anon', 'public.refresh_order_file_specification_summary(uuid)', 'execute'));
  perform pg_temp.ok('what calls it for them runs with its own permission',
    not exists (select 1 from pg_proc where prosrc like '%refresh_order_file_specification_summary(%' and not prosecdef));
end $$;

select 'private files: all checks passed' as result;
rollback;

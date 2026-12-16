-- F7-01 (day 7, 2026-12-16): the KPI functions are for the admin dashboard, but PUBLIC and anon could EXECUTE them.
-- They already refused anonymous callers (they check the caller's profile and fail with "permission denied"), so this is
-- defence in depth: a request without a session no longer reaches them at all. Signed-in users and the server keep
-- EXECUTE, so the dashboard and api/kpi-data are unchanged. Only grants change; no function body changes.

do $$
declare
  target record;
begin
  for target in
    select p.oid::regprocedure as signature
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.prokind = 'f'
      and (p.proname like 'kpi\_%' or p.proname in ('_kpi_get_period_bounds', 'count_clients_without_orders'))
  loop
    execute format('revoke execute on function %s from public, anon', target.signature);
    execute format('grant execute on function %s to authenticated, service_role', target.signature);
  end loop;
end
$$;

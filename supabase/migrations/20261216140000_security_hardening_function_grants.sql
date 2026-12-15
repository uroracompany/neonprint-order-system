-- Phase 0 security hardening (advisors: anon/authenticated SECURITY DEFINER executable, mutable search_path).
--  1. Trigger functions never need EXECUTE for anon/authenticated: PostgreSQL checks EXECUTE only when the trigger
--     is created, not when it fires. Revoking it closes direct RPC calls without changing any trigger.
--  2. order_participant_snapshot(uuid) returned an employee's name and role to anonymous callers; it is only used
--     inside server-side functions, so anon/public lose EXECUTE (authenticated keeps it).
--  3. admin_return_completed_to_quote_command already requires an active admin; anon/public lose EXECUTE anyway.
--  4. Four helper functions only use built-ins: pin an empty search_path.
-- Supabase grants EXECUTE on new functions to anon/authenticated by default: new trigger functions must revoke it.

do $$
declare
  r record;
begin
  for r in
    select p.oid::regprocedure as fn
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prokind = 'f'
      and p.prorettype = 'trigger'::regtype
      and p.oid not in (select objid from pg_depend where deptype = 'e')
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', r.fn);
  end loop;
end;
$$;

revoke execute on function public.order_participant_snapshot(uuid) from public, anon;
grant execute on function public.order_participant_snapshot(uuid) to authenticated, service_role;

revoke execute on function public.admin_return_completed_to_quote_command(uuid, jsonb, text, text, timestamptz, text) from public, anon;
grant execute on function public.admin_return_completed_to_quote_command(uuid, jsonb, text, text, timestamptz, text) to authenticated, service_role;

alter function public.normalize_payment_status_value(text) set search_path = '';
alter function public.notification_order_status_label(text) set search_path = '';
alter function public.parse_order_receivable_amount(anyelement) set search_path = '';
alter function public.set_credit_custom_reminders_updated_at() set search_path = '';

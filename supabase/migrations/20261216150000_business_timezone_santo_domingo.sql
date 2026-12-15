-- NeonPrint operates in the Dominican Republic (UTC-4, no DST). The business
-- calendar ("today", overdue, per-day statistics) was computed in
-- America/Asuncion (UTC-3), so the business day rolled over at 11 p.m. local
-- time. This migration moves the SQL side to America/Santo_Domingo, matching
-- src/utils/businessTimeZone.js used by the browser and server/ handlers.
--
-- Each function is recreated from its live definition with only the time zone
-- literal replaced, so signature, body, SECURITY DEFINER, search_path, owner
-- and grants stay exactly as they are (CREATE OR REPLACE keeps ACL and owner).

do $$
declare
  v_expected constant text[] := array[
    'designer_create_order_with_file_specifications',
    'designer_get_business_date',
    'designer_update_full_order',
    'dispatch_daily_admin_credit_summary',
    'dispatch_order_delivery_overdue_notifications',
    'kpi_admin_orders_statistics',
    'kpi_materials_analytics'
  ];
  v_function record;
  v_definition text;
  v_updated integer := 0;
begin
  for v_function in
    select p.oid, p.proname
    from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prokind = 'f'
      and p.proname = any (v_expected)
      and p.prosrc like '%America/Asuncion%'
  loop
    v_definition := pg_catalog.replace(
      pg_catalog.pg_get_functiondef(v_function.oid),
      'America/Asuncion',
      'America/Santo_Domingo'
    );
    execute v_definition;
    v_updated := v_updated + 1;
  end loop;

  if v_updated <> pg_catalog.array_length(v_expected, 1) then
    raise exception 'business time zone migration: expected % functions with America/Asuncion, updated %',
      pg_catalog.array_length(v_expected, 1), v_updated;
  end if;

  if exists (
    select 1
    from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private')
      and p.prosrc like '%America/Asuncion%'
  ) then
    raise exception 'business time zone migration: a function still uses America/Asuncion';
  end if;
end;
$$;

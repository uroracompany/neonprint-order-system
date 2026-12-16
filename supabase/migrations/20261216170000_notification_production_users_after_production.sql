-- F2-01: producers only hear about status changes once the order has reached Production.
--
-- Producers get an area assignment while the designer configures the files, long before the
-- order is sent to Production. The status notice ("Orden en cotizacion", "Orden en diseno", ...)
-- used every assigned producer as a recipient, so a designer resending an order to Caja
-- notified the producer, who had nothing to do yet.
--
-- Now production users are recipients of a status notice only when the order is leaving a
-- production stage (in_Production, in_Termination or in_Completed), for example Completada or an
-- order pulled back to Caja from Production. Delivery stays excluded (20261216160000).
--
-- handle_order_change_notification is patched in place from its live definition; the patch must
-- match exactly once or the migration fails. Owner, grants, SECURITY DEFINER and search_path stay.

do $$
declare
  v_def text := pg_get_functiondef('public.handle_order_change_notification()'::regprocedure);
  v_old constant text :=
    'case when new.status = ''in_Delivered'' then array[]::uuid[] else production_users end';
  v_new constant text :=
    'case when new.status <> ''in_Delivered'' and old.status in (''in_Production'', ''in_Termination'', ''in_Completed'')'
    || ' then production_users else array[]::uuid[] end';
begin
  if (length(v_def) - length(replace(v_def, v_old, ''))) <> length(v_old) then
    raise exception 'status notice production recipients not found exactly once in handle_order_change_notification';
  end if;
  execute replace(v_def, v_old, v_new);
end;
$$;

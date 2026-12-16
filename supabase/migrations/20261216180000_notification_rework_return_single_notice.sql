-- F3-06: one notice when a reworked order comes back to Entrega.
--
-- When Production completes the last file of an order that Entrega had returned, the order goes
-- to in_Completed (milestone trigger: "Nueva orden para entregar" to Entrega, "Orden enviada a
-- entrega" to Caja) and then the rework handoff closes (its own trigger: "Orden regresada de
-- Producción" to the same Entrega). Entrega got two notices for one event, and Caja was told about
-- an internal Entrega/Producción round trip it never saw start.
--
-- update_production_file_status recalculates the order status before it closes the handoff, so
-- while the milestone trigger runs the handoff is still open (returned_to_delivery_at and
-- cancelled_at null). The in_Completed milestone now skips its notices in that case; the handoff
-- notice remains the single message for Entrega. A first completion has no open handoff and keeps
-- both notices.
--
-- handle_order_milestone_notification is patched in place from its live definition; the patch
-- must match exactly once or the migration fails. Owner, grants, SECURITY DEFINER and search_path
-- stay.

do $$
declare
  v_def text := pg_get_functiondef('public.handle_order_milestone_notification()'::regprocedure);
  v_old constant text := 'elsif new.status = ''in_Completed'' then';
  v_new constant text :=
    'elsif new.status = ''in_Completed'' and not exists ('
    || 'select 1 from public.delivery_rework_handoffs rework_handoff'
    || ' where rework_handoff.order_id = new.id'
    || ' and rework_handoff.returned_to_delivery_at is null'
    || ' and rework_handoff.cancelled_at is null'
    || ') then';
begin
  if (length(v_def) - length(replace(v_def, v_old, ''))) <> length(v_old) then
    raise exception 'in_Completed milestone branch not found exactly once in handle_order_milestone_notification';
  end if;
  execute replace(v_def, v_old, v_new);
end;
$$;

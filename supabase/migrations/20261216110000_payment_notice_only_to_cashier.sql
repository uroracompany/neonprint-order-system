-- Payment changes: the in-app notice is shown ONLY to Caja (the cashier recipients and the actor). Seller, creator and
-- admins no longer get a "Pago actualizado" copy, and nobody gets a push for payments (see notification_should_push).
-- handle_order_change_notification is patched in place from its live definition so nothing else of that large function
-- is re-typed; the statement fails loudly if the expected line is not found exactly once.
do $$
declare
  v_def text := pg_get_functiondef('public.handle_order_change_notification()'::regprocedure);
  v_old constant text := 'array_remove(public.order_cashier_quote_recipients(new) || array[new.seller_id, new.created_by, actor_id] || admins, null),';
  v_new constant text := 'array_remove(public.order_cashier_quote_recipients(new) || array[actor_id], null),';
begin
  if (length(v_def) - length(replace(v_def, v_old, ''))) <> length(v_old) then
    raise exception 'payment recipients line not found exactly once in handle_order_change_notification';
  end if;
  execute replace(v_def, v_old, v_new);
end;
$$;

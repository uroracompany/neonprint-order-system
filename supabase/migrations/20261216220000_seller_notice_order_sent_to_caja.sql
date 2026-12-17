-- Owner decision 2026-12-16: when Diseño sends a Sales order to Caja, the seller is told (in-app and by push).
-- Until now the seller got nothing on the first send (only Caja was notified) and an in-app-only "Orden en
-- cotizacion" status notice when the order was sent again after a return from Caja.
--
--  1. public.handle_order_change_notification: on in_Design -> in_Quote, the order's seller gets
--     "Tu orden pasó a Caja" (event_kind 'order_sent_to_quote'), unless the seller performed the change.
--     On a re-send the seller is left out of the generic status notice, so the in-app notice is not duplicated.
--  2. public.notification_should_push: 'order_sent_to_quote' is pushed (seller-role recipients; admin and
--     semi_admin keep their own short list).
--
-- Both functions are recreated from their live definitions with exact, asserted text replacements (same pattern
-- as 20261216210000_sales_minimal_create_designer_completes.sql), so owner, SECURITY DEFINER, search_path and
-- grants stay as they are.

create or replace function pg_temp.np_replace_once(p_definition text, p_old text, p_new text, p_label text)
returns text
language plpgsql
as $$
declare
  v_count integer;
begin
  v_count := (length(p_definition) - length(replace(p_definition, p_old, ''))) / greatest(length(p_old), 1);
  if v_count <> 1 then
    raise exception 'seller sent-to-caja notice migration: % expected 1 match, found %', p_label, v_count;
  end if;
  return replace(p_definition, p_old, p_new);
end;
$$;

do $$
declare
  v_def text;
begin
  -- 1. Seller notice when the order leaves Diseño for Caja.
  v_def := pg_get_functiondef('public.handle_order_change_notification()'::regprocedure);
  v_def := pg_temp.np_replace_once(v_def,
    $old$  if is_return_event then$old$,
    $new$  -- Owner decision 2026-12-16: the seller learns that the order left Diseño for Caja.
  if old.status in ('in_Design', 'In_Design')
    and new.status = 'in_Quote'
    and new.seller_id is not null
    and new.seller_id is distinct from actor_id then
    perform public.notify_many(
      array[new.seller_id],
      'order_updated',
      'Tu orden pasó a Caja',
      'La orden de ' || coalesce(new.client_name, 'cliente') || ' salió de Diseño y pasó a Caja.',
      new.id,
      meta || jsonb_build_object('event_kind', 'order_sent_to_quote')
    );
  end if;

  if is_return_event then$new$,
    'notice: sent to caja');
  v_def := pg_temp.np_replace_once(v_def,
    $old$array[new.seller_id, new.created_by, actor_id]$old$,
    $new$array_remove(array[new.seller_id, new.created_by], case
        when old.status in ('in_Design', 'In_Design') and new.status = 'in_Quote' then new.seller_id
      end) || array[actor_id]$new$,
    'status notice: seller already told');
  execute v_def;

  -- 2. Push the new notice.
  v_def := pg_get_functiondef('public.notification_should_push(text,text,text)'::regprocedure);
  v_def := pg_temp.np_replace_once(v_def,
    $old$'order_sent_to_delivery', 'order_delivered_to_seller',$old$,
    $new$'order_sent_to_delivery', 'order_delivered_to_seller', 'order_sent_to_quote',$new$,
    'push: sent to caja');
  execute v_def;
end;
$$;

notify pgrst, 'reload schema';

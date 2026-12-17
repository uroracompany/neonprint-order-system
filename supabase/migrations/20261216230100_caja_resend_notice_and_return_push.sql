-- Owner decision 2026-12-16.
--  1. public.handle_order_change_notification: when Caja returns an order to Diseño, quote_id is kept. When Diseño
--     sends it again, the Caja assignment branch (which fires only when quote_id changes) stayed silent, so Caja got
--     no "Nueva orden para cotizar". On a re-send (in_Design -> in_Quote with the same quote_id) the active Caja
--     user now gets "Orden reenviada a Caja" (event_kind 'quote_assigned', already pushed). Never the actor.
--  2. public.notification_should_push: the seller notice of the restored Designer "Devolver a Ventas" command
--     (event_kind 'designer_returned_to_sales', 20261216230000) is pushed, like the other returns.
--
-- Both functions are recreated from their live definitions with exact, asserted text replacements (same pattern
-- as 20261216220000_seller_notice_order_sent_to_caja.sql), so owner, SECURITY DEFINER, search_path and grants
-- stay as they are.

create or replace function pg_temp.np_replace_once(p_definition text, p_old text, p_new text, p_label text)
returns text
language plpgsql
as $$
declare
  v_count integer;
begin
  v_count := (length(p_definition) - length(replace(p_definition, p_old, ''))) / greatest(length(p_old), 1);
  if v_count <> 1 then
    raise exception 'caja resend notice migration: % expected 1 match, found %', p_label, v_count;
  end if;
  return replace(p_definition, p_old, p_new);
end;
$$;

do $$
declare
  v_def text;
begin
  -- 1. Caja is told when Diseño sends an order back to it.
  v_def := pg_get_functiondef('public.handle_order_change_notification()'::regprocedure);
  v_def := pg_temp.np_replace_once(v_def,
    $old$  -- Owner decision 2026-12-16: the seller learns that the order left Diseño for Caja.$old$,
    $new$  -- Owner decision 2026-12-16: a re-send keeps quote_id, so the assignment branch above stays silent; tell Caja.
  if old.status in ('in_Design', 'In_Design')
    and new.status = 'in_Quote'
    and new.quote_id is not null
    and new.quote_id is not distinct from old.quote_id
    and coalesce(array_length(array_remove(quote_recipients, actor_id), 1), 0) > 0 then
    perform public.notify_many(
      array_remove(quote_recipients, actor_id),
      'order_assigned',
      'Orden reenviada a Caja',
      'Diseño volvió a enviar la orden de ' || coalesce(new.client_name, 'cliente') || ' a Caja.',
      new.id,
      meta || jsonb_build_object('event_kind', 'quote_assigned', 'resent', true)
    );
  end if;

  -- Owner decision 2026-12-16: the seller learns that the order left Diseño for Caja.$new$,
    'notice: caja re-send');
  execute v_def;

  -- 2. Push the seller notice of "Devolver a Ventas".
  v_def := pg_get_functiondef('public.notification_should_push(text,text,text)'::regprocedure);
  v_def := pg_temp.np_replace_once(v_def,
    $old$'order_delivered_to_seller', 'order_sent_to_quote',$old$,
    $new$'order_delivered_to_seller', 'order_sent_to_quote', 'designer_returned_to_sales',$new$,
    'push: designer returned to sales');
  execute v_def;
end;
$$;

notify pgrst, 'reload schema';

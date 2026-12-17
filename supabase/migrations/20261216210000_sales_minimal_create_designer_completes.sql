-- Plan 20261216-ventas-crea-diseno-completa (owner decision 2026-12-16).
-- Sales creates an order with only client, order type and an optional delivery date; the designer assigned to it
-- completes the work description and the Voucher (and may correct client, type, date and reference images).
--
--  1. private.create_order_with_assets_as_actor: the description is required only when Diseño creates the order.
--     Sales/Admin may omit it (stored as NULL); when sent it is still limited to 5000 characters.
--  2. public.designer_update_full_order: the assigned designer can edit an order in Diseño whoever created it (it
--     used to require created_by = designer, so a Sales order could never get its Voucher from Diseño). Reference
--     images may be added on internal-design orders. On an order Diseño did not create, the design modality cannot
--     change. When Diseño changes client, order type or delivery date of a Sales order, the seller is notified.
--  3. public.designer_send_order_to_quote_with_files: an order cannot go to Caja without a description.
--  4. public.handle_order_change_notification: the assignment notice tells the designer what a Sales order is missing.
--
-- Each function is recreated from its live definition with exact, asserted text replacements (same pattern as
-- 20261216150000_business_timezone_santo_domingo.sql), so signature, owner, SECURITY DEFINER, search_path and grants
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
    raise exception 'sales minimal create migration: % expected 1 match, found %', p_label, v_count;
  end if;
  return replace(p_definition, p_old, p_new);
end;
$$;

do $$
declare
  v_def text;
begin
  -- 1. Creation: description optional for Sales/Admin.
  v_def := pg_get_functiondef('private.create_order_with_assets_as_actor(uuid,jsonb,jsonb,jsonb,text)'::regprocedure);
  v_def := pg_temp.np_replace_once(v_def,
    $old$p_order->>'description',$old$,
    $new$nullif(btrim(p_order->>'description'), ''),$new$,
    'create: description value');
  v_def := pg_temp.np_replace_once(v_def,
    $old$or nullif(btrim(p_order->>'description'), '') is null$old$,
    $new$or (p_creation_mode = 'designer' and nullif(btrim(p_order->>'description'), '') is null)
     or char_length(btrim(coalesce(p_order->>'description', ''))) > 5000$new$,
    'create: description guard');
  execute v_def;

  -- 2. Designer edit: the assigned designer completes Sales orders.
  v_def := pg_get_functiondef('public.designer_update_full_order(uuid,timestamptz,jsonb,jsonb,jsonb)'::regprocedure);
  v_def := pg_temp.np_replace_once(v_def,
    $old$v_changed_fields text[] := array[]::text[];$old$,
    $new$v_changed_fields text[] := array[]::text[];
  v_seller_changes text[];$new$,
    'edit: seller changes variable');
  v_def := pg_temp.np_replace_once(v_def,
    $old$if v_order.created_by is distinct from v_actor or v_order.designer_id is distinct from v_actor$old$,
    $new$if v_order.designer_id is distinct from v_actor$new$,
    'edit: owner guard');
  v_def := pg_temp.np_replace_once(v_def,
    $old$if v_type not in ('INTERNAL_DESING', 'EXTERNAL_DESING') then raise exception 'La modalidad de diseño no es válida.'; end if;$old$,
    $new$if v_type not in ('INTERNAL_DESING', 'EXTERNAL_DESING') then raise exception 'La modalidad de diseño no es válida.'; end if;
  -- D2: on an order Diseño did not create (a Sales order), the design modality stays as Sales set it.
  if v_order.created_by is distinct from v_actor and v_type is distinct from v_order.order_design_type then
    raise exception 'La modalidad de diseño de una orden de Ventas no se cambia desde Diseño.';
  end if;$new$,
    'edit: sales order design modality');
  v_def := pg_temp.np_replace_once(v_def,
    $old$p_changes ?| array['order_file_url', 'reference_images']$old$,
    $new$p_changes ? 'order_file_url'$new$,
    'edit: internal reference images');
  v_def := pg_temp.np_replace_once(v_def,
    $old$jsonb_build_object('fields', to_jsonb(v_changed_fields), 'design_mode_changed', v_order.order_design_type is distinct from v_updated.order_design_type));$old$,
    $new$jsonb_build_object('fields', to_jsonb(v_changed_fields), 'design_mode_changed', v_order.order_design_type is distinct from v_updated.order_design_type));

  -- Plan 20261216-ventas-crea-diseno-completa (D3): tell the seller when Diseño changes what Sales agreed with the client.
  if v_updated.seller_id is not null
     and v_updated.seller_id is distinct from v_actor
     and v_changed_fields && array['client_id', 'order_type', 'delivery_date']::text[] then
    v_seller_changes := array_remove(array[
      case when 'client_id' = any(v_changed_fields) then 'el cliente' end,
      case when 'order_type' = any(v_changed_fields) then 'el tipo de orden' end,
      case when 'delivery_date' = any(v_changed_fields) then 'la fecha de entrega' end
    ], null);
    perform public.notify_many(
      array[v_updated.seller_id],
      'order_updated',
      'Diseño actualizó tu orden',
      'Diseño cambió ' || case
        when cardinality(v_seller_changes) = 1 then v_seller_changes[1]
        else array_to_string(v_seller_changes[1:cardinality(v_seller_changes) - 1], ', ')
          || ' y ' || v_seller_changes[cardinality(v_seller_changes)]
      end || ' de la orden de ' || coalesce(v_updated.client_name, 'cliente') || '.',
      v_updated.id,
      jsonb_build_object(
        'status', v_updated.status, 'client_name', v_updated.client_name, 'order_type', v_updated.order_type,
        'actor_id', v_actor, 'actor_role', 'designer', 'event_kind', 'order_edited',
        'fields', to_jsonb(v_changed_fields)
      )
    );
  end if;$new$,
    'edit: seller notification');
  execute v_def;

  -- 3. Send to Caja: description required.
  v_def := pg_get_functiondef('public.designer_send_order_to_quote_with_files'::regproc);
  v_def := pg_temp.np_replace_once(v_def,
    $old$then raise exception 'Adjunta un Voucher válido antes de enviar a Caja.'; end if;$old$,
    $new$then raise exception 'Adjunta un Voucher válido antes de enviar a Caja.'; end if;
  if nullif(btrim(coalesce(v_order.description, '')), '') is null then raise exception 'Agrega la descripción del trabajo antes de enviar a Caja.'; end if;$new$,
    'send: description guard');
  execute v_def;

  -- 4. Assignment notice for Sales orders that Diseño must complete.
  v_def := pg_get_functiondef('public.handle_order_change_notification()'::regprocedure);
  v_def := pg_temp.np_replace_once(v_def,
    $old$'Se te ha asignado una nueva orden para diseno.',$old$,
    $new$case
        when new.seller_id is not null
          and (nullif(btrim(coalesce(new.description, '')), '') is null or nullif(btrim(coalesce(new.preview_image, '')), '') is null)
          then 'Nueva orden de Ventas: agrega la descripción del trabajo y el voucher.'
        else 'Se te ha asignado una nueva orden para diseno.'
      end,$new$,
    'assignment notice text');
  execute v_def;
end;
$$;

notify pgrst, 'reload schema';

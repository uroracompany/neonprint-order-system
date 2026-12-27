-- Reverse of supabase/migrations/20261227030000_notices_say_what_changed.sql. No data changes: the notices already sent stay as they were written.
begin;

-- Changes the lines of a function that stays as it is, whatever line endings they were saved with. Stops if they are not there
-- exactly `p_times`.
create function pg_temp.patch(p_function text, p_line text, p_new text, p_times integer default 1) returns void language plpgsql as $$
declare v_def text := replace(pg_get_functiondef(p_function::regprocedure), chr(13), '');
begin
  p_line := replace(p_line, chr(13), '');
  p_new := replace(p_new, chr(13), '');
  if (length(v_def) - length(replace(v_def, p_line, ''))) / length(p_line) <> p_times then
    raise exception 'Could not patch %: %', p_function, left(p_line, 60);
  end if;
  execute replace(v_def, p_line, p_new);
end $$;

select pg_temp.patch('public.get_order_participation_timeline(uuid)',
  $s$    -- Detect a change of its data
    IF v_event.event_type = 'order_updated' AND v_event.actor_id IS NOT NULL
       AND private.describe_order_changes(v_old, v_new) IS NOT NULL
       AND NOT EXISTS (
         SELECT 1 FROM public.order_events own
         WHERE own.order_id = p_order_id AND own.event_type = 'admin_intervention' AND own.created_at = v_event.created_at
       )
    THEN
      SELECT coalesce(p.name, 'Usuario') INTO v_actor_name
      FROM public.profiles p WHERE p.id = v_event.actor_id;

      v_timeline := v_timeline || jsonb_build_object(
        'role', 'edit',
        'role_label', 'Cambio',
        'user_name', coalesce(v_actor_name, 'Desconocido'),
        'user_id', v_event.actor_id,
        'action', 'Cambió la orden',
        'timestamp', v_event.created_at,
        'metadata', jsonb_build_object('reason', private.describe_order_changes(v_old, v_new))
      );
    END IF;

    -- Detect the cancellation
    IF v_event.event_type = 'order_updated' AND v_event.new_status = 'cancelled'
       AND v_event.old_status IS DISTINCT FROM v_event.new_status
       AND NOT EXISTS (
         SELECT 1 FROM public.order_events own
         WHERE own.order_id = p_order_id AND own.event_type = 'admin_intervention' AND own.created_at = v_event.created_at
       )
    THEN
      SELECT coalesce(p.name, 'Usuario') INTO v_actor_name
      FROM public.profiles p WHERE p.id = v_event.actor_id;

      v_timeline := v_timeline || jsonb_build_object(
        'role', 'edit',
        'role_label', 'Cambio',
        'user_name', coalesce(v_actor_name, 'Desconocido'),
        'user_id', v_event.actor_id,
        'action', 'Orden cancelada',
        'timestamp', v_event.created_at,
        'metadata', jsonb_build_object('reason', v_new ->> 'cancellation_reason')
      );
    END IF;

    -- Detect admin intervention
$s$,
  $s$    -- Detect admin intervention
$s$);
select pg_temp.patch('public.create_express_order(uuid,uuid,jsonb,text)',
  $s$case when p->>'quantity' = '1' or starts_with(btrim(p->>'description'), (p->>'quantity') || ' ') then ''$s$,
  $s$case when p->>'quantity' = '1' then ''$s$);
select pg_temp.patch('public.handle_order_edit_notification()',
  $s$'Orden de ' || v_client || '. ' || coalesce(private.describe_order_changes(to_jsonb(old), to_jsonb(new)), 'Revisa los cambios') || '.'$s$,
  $s$'La orden de ' || v_client || ' fue editada. Revisa los cambios.'$s$);
select pg_temp.patch('public.handle_order_change_notification()',
  $s$'La orden fue devuelta a Ventas.'$s$,
  $s$'La orden fue devuelta al Seller exitosamente.'$s$);
select pg_temp.patch('public.handle_order_change_notification()',
  $s$'Orden devuelta a Ventas'$s$,
  $s$'Orden devuelta al seller'$s$);
select pg_temp.patch('public.handle_order_change_notification()',
  $s$      'Ventas cambió la orden',
      'Orden de ' || coalesce(new.client_name, 'cliente') || '. ' || coalesce(private.describe_order_changes(to_jsonb(old), to_jsonb(new)), 'Revisa los cambios') || '.',
      new.id,
      meta || jsonb_build_object('event_kind', 'seller_edited_quote_order')$s$,
  $s$      'Orden editada por seller',
      'La orden #' || substring(new.id::text, 1, 8) ||
        ' ha sido editada. Por favor, revisa los cambios pendientes.',
      new.id,
      meta || jsonb_build_object('event_kind', 'seller_edited_quote_order')$s$);
select pg_temp.patch('public.handle_order_change_notification()',
  $s$      'Ventas cambió la orden',
      'Orden de ' || coalesce(new.client_name, 'cliente') || '. ' || coalesce(private.describe_order_changes(to_jsonb(old), to_jsonb(new)), 'Revisa los cambios') || '.',
      new.id,
      meta || jsonb_build_object('event_kind', 'seller_updated_order')$s$,
  $s$      'Orden actualizada por seller',
      'La orden asignada a Diseno fue actualizada por el Seller.',
      new.id,
      meta || jsonb_build_object('event_kind', 'seller_updated_order')$s$);
select pg_temp.patch('public.handle_order_change_notification()',
  $s$    and new.designer_id is not null
    and new.designer_id is distinct from actor_id
    and coalesce(array_length(designer_recipients, 1), 0) > 0 then$s$,
  $s$    and new.designer_id is not null
    and coalesce(array_length(designer_recipients, 1), 0) > 0 then$s$);
select pg_temp.patch('public.handle_order_change_notification()',
  $s$    and new.quote_id is not null
    and new.quote_id is distinct from actor_id
    and coalesce(array_length(quote_recipients, 1), 0) > 0 then$s$,
  $s$    and new.quote_id is not null
    and coalesce(array_length(quote_recipients, 1), 0) > 0 then$s$);

drop function private.describe_order_changes(jsonb, jsonb);
drop function private.short_day(text);

commit;

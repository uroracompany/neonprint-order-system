-- The notices and the history say WHAT changed in an order, in Spanish, and nobody is told about what they have just done.
-- Reverse: supabase/rollback/20261227030000_notices_say_what_changed.sql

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

-- "2026-12-29" as "29 dic".
create function private.short_day(p_date text) returns text language sql immutable set search_path = '' as $$
  select ltrim(substr(p_date, 9, 2), '0') || ' ' || (array['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'])[substr(p_date, 6, 2)::integer]
$$;
-- What changed between two versions of an order (to_jsonb of its row), for a person: "Entrega: 30 dic → 29 dic. Descripción del
-- trabajo". Null when it is nothing that somebody wrote.
create function private.describe_order_changes(p_old jsonb, p_new jsonb) returns text language sql immutable set search_path = '' as $$
  with fields(place, field, label, shows) as (values
    (1, 'delivery_date', 'Entrega', true), (2, 'client_name', 'Cliente', true), (3, 'client_contact', 'Teléfono', true),
    (4, 'order_type', 'Prioridad', true), (5, 'material', 'Material', true), (6, 'termination_type', 'Terminación', true),
    (7, 'description', 'Descripción del trabajo', false), (8, 'preview_image', 'Voucher', false), (9, 'order_file_url', 'Archivos', false)
  ), changed as (
    select f.*, nullif(btrim(p_old->>field), '') as before, nullif(btrim(p_new->>field), '') as after from fields f
  ), said as (
    select place, label, shows, v.before, v.after from changed c, lateral (select
      case when field = 'order_type' then case when c.before = 'orden 911' then '911' else 'Normal' end
        when field = 'delivery_date' and c.before ~ '^\d{4}-\d{2}-\d{2}' then private.short_day(c.before) else c.before end as before,
      case when field = 'order_type' then case when c.after = 'orden 911' then '911' else 'Normal' end
        when field = 'delivery_date' and c.after ~ '^\d{4}-\d{2}-\d{2}' then private.short_day(c.after) else c.after end as after) v
    where v.before is distinct from v.after
  )
  select string_agg(case when shows then label || ': ' || coalesce(before || ' → ', '') || coalesce(after, 'sin definir') else label end, '. ' order by place) from said
$$;
revoke all on function private.describe_order_changes(jsonb, jsonb), private.short_day(text) from public, anon, authenticated;

-- Whoever takes an order for themselves already knows it: collecting one said "Nueva orden en Caja" to who had just collected it.
select pg_temp.patch('public.handle_order_change_notification()',
  $s$    and new.quote_id is not null
    and coalesce(array_length(quote_recipients, 1), 0) > 0 then$s$,
  $s$    and new.quote_id is not null
    and new.quote_id is distinct from actor_id
    and coalesce(array_length(quote_recipients, 1), 0) > 0 then$s$);
select pg_temp.patch('public.handle_order_change_notification()',
  $s$    and new.designer_id is not null
    and coalesce(array_length(designer_recipients, 1), 0) > 0 then$s$,
  $s$    and new.designer_id is not null
    and new.designer_id is distinct from actor_id
    and coalesce(array_length(designer_recipients, 1), 0) > 0 then$s$);
-- What Ventas changed, for Diseño and for Caja.
select pg_temp.patch('public.handle_order_change_notification()',
  $s$      'Orden actualizada por seller',
      'La orden asignada a Diseno fue actualizada por el Seller.',
      new.id,
      meta || jsonb_build_object('event_kind', 'seller_updated_order')$s$,
  $s$      'Ventas cambió la orden',
      'Orden de ' || coalesce(new.client_name, 'cliente') || '. ' || coalesce(private.describe_order_changes(to_jsonb(old), to_jsonb(new)), 'Revisa los cambios') || '.',
      new.id,
      meta || jsonb_build_object('event_kind', 'seller_updated_order')$s$);
select pg_temp.patch('public.handle_order_change_notification()',
  $s$      'Orden editada por seller',
      'La orden #' || substring(new.id::text, 1, 8) ||
        ' ha sido editada. Por favor, revisa los cambios pendientes.',
      new.id,
      meta || jsonb_build_object('event_kind', 'seller_edited_quote_order')$s$,
  $s$      'Ventas cambió la orden',
      'Orden de ' || coalesce(new.client_name, 'cliente') || '. ' || coalesce(private.describe_order_changes(to_jsonb(old), to_jsonb(new)), 'Revisa los cambios') || '.',
      new.id,
      meta || jsonb_build_object('event_kind', 'seller_edited_quote_order')$s$);
select pg_temp.patch('public.handle_order_change_notification()',
  $s$'Orden devuelta al seller'$s$,
  $s$'Orden devuelta a Ventas'$s$);
select pg_temp.patch('public.handle_order_change_notification()',
  $s$'La orden fue devuelta al Seller exitosamente.'$s$,
  $s$'La orden fue devuelta a Ventas.'$s$);
-- The same for who has it in Producción, in Entrega, or in Caja when Diseño changes it.
select pg_temp.patch('public.handle_order_edit_notification()',
  $s$'La orden de ' || v_client || ' fue editada. Revisa los cambios.'$s$,
  $s$'Orden de ' || v_client || '. ' || coalesce(private.describe_order_changes(to_jsonb(old), to_jsonb(new)), 'Revisa los cambios') || '.'$s$);
-- "50 volantes" already says how many: it was written "50 x 50 volantes".
select pg_temp.patch('public.create_express_order(uuid,uuid,jsonb,text)',
  $s$case when p->>'quantity' = '1' then ''$s$,
  $s$case when p->>'quantity' = '1' or starts_with(btrim(p->>'description'), (p->>'quantity') || ' ') then ''$s$);
-- The history also tells what was changed in the order and that it was cancelled. What Administración changes is already told by its
-- own line, written in the same instant.
select pg_temp.patch('public.get_order_participation_timeline(uuid)',
  $s$    -- Detect admin intervention
$s$,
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
$s$);

-- Plan 20261217-semi-admin-redesign, phase A. Owner decisions approved 2026-12-17.
-- semi_admin works an order "with the hat" of the stage it is responsible for and follows that area's rules.
--
--  A1  semi_admin_send_design_to_quote: Caja only receives an order with a work description, like the Designer
--      path (designer_send_order_to_quote_with_files).
--  A2  semi_admin_get_order_command_catalog_base: the Caja and Production candidate lists only offer people who
--      can operate the stage. The commands already reject a semi_admin there (D2: semi_admin never produces;
--      Caja payment for semi_admin (D1) ships in its own change).
--  A3  D3 semi_admin_cancel_owned_unpaid_order: any unpaid order before Production, not only its own, with a
--      reason of at least 10 characters. The existing cancellation trigger notifies seller, Diseño and Caja.
--      D4 semi_admin_set_order_archive: archives its own orders with the seller's rules (it always raised).
--  A4  D5 semi_admin_assign_stage_responsibility: taking a stage from another person needs a reason (>= 10) and
--      that person is notified. Caja responsibility only changes while payment is pending.
--  A5  Returns need a reason of at least 10 characters.
--  Fix semi_admin_execute_order_command_base: "Regresar a Diseño" from Caja (return_quote_to_design) is offered by
--      the catalog but its handler was lost when the cashier-ownership wrapper was removed; restore it here.
--
-- Existing functions are recreated from their live definitions with asserted text replacements (pattern of
-- 20261216230100), so owner, SECURITY DEFINER, search_path and grants stay as they are. Some live bodies were
-- stored with CRLF line endings; carriage returns are dropped before matching (no multi-line string literals).

create or replace function pg_temp.np_replace_once(p_definition text, p_old text, p_new text, p_label text)
returns text
language plpgsql
as $$
declare
  v_count integer;
begin
  v_count := (length(p_definition) - length(replace(p_definition, p_old, ''))) / greatest(length(p_old), 1);
  if v_count <> 1 then
    raise exception 'semi_admin phase A migration: % expected 1 match, found %', p_label, v_count;
  end if;
  return replace(p_definition, p_old, p_new);
end;
$$;

do $$
declare
  v_def text;
begin
  -- A2. Candidate lists match who can operate the stage.
  v_def := replace(pg_get_functiondef('public.semi_admin_get_order_command_catalog_base(uuid)'::regprocedure), chr(13), '');
  v_def := pg_temp.np_replace_once(v_def,
    $old$p.role in (a.producer_role, 'semi_admin')$old$,
    $new$p.role = a.producer_role$new$,
    'catalog: production candidates');
  v_def := pg_temp.np_replace_once(v_def,
    $old$p.role in ('quote', 'semi_admin')$old$,
    $new$p.role = 'quote'$new$,
    'catalog: quote candidates');
  execute v_def;

  -- A1. Caja only receives orders with a description.
  v_def := replace(pg_get_functiondef('public.semi_admin_send_design_to_quote(uuid,uuid,timestamp with time zone)'::regprocedure), chr(13), '');
  v_def := pg_temp.np_replace_once(v_def,
    $old$  perform public.assert_order_ready_for_quote(p_order_id);$old$,
    $new$  if nullif(btrim(coalesce(v_order.description, '')), '') is null then
    raise exception 'Agrega la descripción del trabajo antes de enviar a Caja.';
  end if;
  perform public.assert_order_ready_for_quote(p_order_id);$new$,
    'send design to quote: description');
  execute v_def;

  -- A5. Returns need a reason of at least 10 characters.
  v_def := replace(pg_get_functiondef('public.semi_admin_return_design_to_sales(uuid,text,timestamp with time zone)'::regprocedure), chr(13), '');
  v_def := pg_temp.np_replace_once(v_def,
    $old$  if char_length(trim(coalesce(p_reason, ''))) < 1 then
    raise exception 'Indica un motivo para devolver la orden.';$old$,
    $new$  if char_length(trim(coalesce(p_reason, ''))) < 10 then
    raise exception 'Indica un motivo de al menos 10 caracteres para devolver la orden.';$new$,
    'return design to sales: reason');
  execute v_def;

  v_def := replace(pg_get_functiondef('public.semi_admin_return_quote_to_previous_stage(uuid,text,timestamp with time zone)'::regprocedure), chr(13), '');
  v_def := pg_temp.np_replace_once(v_def,
    $old$  if char_length(trim(coalesce(p_reason, ''))) < 1 then
    raise exception 'Indica un motivo para devolver la orden.';$old$,
    $new$  if char_length(trim(coalesce(p_reason, ''))) < 10 then
    raise exception 'Indica un motivo de al menos 10 caracteres para devolver la orden.';$new$,
    'return quote to previous stage: reason');
  execute v_def;

  -- A3 / D3. Cancel any unpaid order before Production, with a reason.
  v_def := replace(pg_get_functiondef('public.semi_admin_cancel_owned_unpaid_order(uuid,text,timestamp with time zone)'::regprocedure), chr(13), '');
  v_def := pg_temp.np_replace_once(v_def,
    $old$  if v_order.seller_id is distinct from v_actor and v_order.created_by is distinct from v_actor then
    raise exception 'No tienes acceso a esta orden.';
  end if;
$old$,
    '',
    'cancel: ownership');
  v_def := pg_temp.np_replace_once(v_def,
    $old$  if v_reason is null then raise exception 'Debes indicar el motivo de cancelacion.'; end if;$old$,
    $new$  if v_reason is null or char_length(v_reason) < 10 then
    raise exception 'Indica un motivo de cancelación de al menos 10 caracteres.';
  end if;$new$,
    'cancel: reason');
  v_def := pg_temp.np_replace_once(v_def,
    $old$jsonb_build_object('reason', v_reason));$old$,
    $new$jsonb_build_object('reason', v_reason,
      'own_order', v_order.seller_id is not distinct from v_actor or v_order.created_by is not distinct from v_actor));$new$,
    'cancel: event');
  execute v_def;

  -- A4 / D5 and the restored Caja -> Diseño return.
  v_def := replace(pg_get_functiondef('public.semi_admin_execute_order_command_base(uuid,text,jsonb,timestamp with time zone)'::regprocedure), chr(13), '');
  v_def := pg_temp.np_replace_once(v_def,
    $old$nullif(p_payload->>'production_area_code', ''));$old$,
    $new$nullif(p_payload->>'production_area_code', ''), nullif(btrim(coalesce(p_payload->>'reason', '')), ''));$new$,
    'command: stage responsibility reason');
  v_def := pg_temp.np_replace_once(v_def,
    $old$  end if;
  raise exception 'Acción Semi-Administrativa no permitida.';$old$,
    $new$  end if;
  if p_action = 'return_quote_to_design' then
    select * into v_order from public.orders where id = p_order_id for update;
    if not found then raise exception 'La orden no existe.'; end if;
    if p_expected_updated_at is null or v_order.updated_at is distinct from p_expected_updated_at then
      raise exception 'ORDER_STALE';
    end if;
    if coalesce(v_order.is_archived, false) or v_order.operational_status = 'blocked' then
      raise exception 'La orden está archivada o bloqueada.';
    end if;
    if v_order.designer_id is distinct from v_actor and v_order.quote_id is distinct from v_actor
       and v_order.seller_id is distinct from v_actor and v_order.created_by is distinct from v_actor then
      raise exception 'No tienes acceso operativo a esta orden.';
    end if;
    if v_order.status <> 'in_Quote' or v_order.payment_status <> 'Pending_Payment' then
      raise exception 'Solo una orden en Caja con pago pendiente puede regresar a Diseño.';
    end if;
    if v_order.designer_id is null then
      raise exception 'La orden requiere un diseñador asignado antes de regresar a Diseño.';
    end if;
    if char_length(btrim(coalesce(p_payload->>'reason', ''))) < 10 then
      raise exception 'Indica un motivo de al menos 10 caracteres para devolver la orden.';
    end if;
    perform set_config('app.neonprint_order_command', 'on', true);
    update public.orders
    set status = 'in_Design', return_reason = btrim(p_payload->>'reason'), returned_to_designer_at = now(),
        updated_at = now(), updated_by = v_actor
    where id = p_order_id
    returning * into v_result;
    insert into public.order_events(order_id, actor_id, event_type, old_status, new_status, changes)
    values (p_order_id, v_actor, 'semi_admin_return_quote_to_design', v_order.status, v_result.status,
      jsonb_build_object('reason', btrim(p_payload->>'reason'), 'designer_id', v_order.designer_id, 'quote_id', v_order.quote_id));
    return jsonb_build_object('order', to_jsonb(v_result));
  end if;
  raise exception 'Acción Semi-Administrativa no permitida.';$new$,
    'command: return quote to design');
  execute v_def;
end $$;

-- A4 / D5. Stage responsibility with a reason when it takes the stage from someone else.
drop function public.semi_admin_assign_stage_responsibility(uuid, text, uuid, timestamp with time zone, text);

create function public.semi_admin_assign_stage_responsibility(
  p_order_id uuid,
  p_stage text,
  p_assignee_id uuid,
  p_expected_updated_at timestamp with time zone,
  p_production_area_code text default null::text,
  p_reason text default null::text
)
returns public.orders
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_actor uuid := public.require_active_semi_admin_actor();
  v_order public.orders;
  v_assignee_role text;
  v_previous uuid;
  v_area text := nullif(trim(p_production_area_code), '');
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_displaces boolean := false;
  v_stage_label text;
begin
  if p_stage = 'production' then
    raise exception 'Semi-Administración no puede asignar ni reasignar responsables de Producción.';
  end if;
  if p_stage is null or p_stage not in ('design', 'quote', 'delivery') then
    raise exception 'Etapa inválida.';
  end if;
  if p_expected_updated_at is null then raise exception 'ORDER_STALE'; end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'La orden no existe.'; end if;
  if v_order.updated_at is distinct from p_expected_updated_at then raise exception 'ORDER_STALE'; end if;
  if coalesce(v_order.is_archived, false) or v_order.operational_status = 'blocked'
     or v_order.status in ('cancelled', 'in_Delivered') then
    raise exception 'La orden no está disponible para reasignación.';
  end if;

  select role into v_assignee_role
  from public.profiles
  where id = p_assignee_id and coalesce(employment_status, true) and deleted_at is null;
  if v_assignee_role is null then raise exception 'Selecciona un usuario activo.'; end if;

  if p_stage = 'design' then
    if v_order.status not in ('in_Design', 'In_Design') then
      raise exception 'La responsabilidad de Diseño solo se asigna durante Diseño.';
    end if;
    if v_assignee_role not in ('designer', 'semi_admin') then
      raise exception 'Diseño requiere un Diseñador o Semi-Administrador.';
    end if;
    if (
      (nullif(trim(coalesce(v_order.order_file_url, '')), '') is not null and trim(v_order.order_file_url) <> '[]')
      or nullif(trim(coalesce(v_order.preview_image, '')), '') is not null
      or exists (
        select 1 from public.order_files file
        where file.order_id = v_order.id and file.category in ('design', 'preview', 'reference')
          and file.status = 'uploaded' and file.deleted_at is null
      )
      or exists (select 1 from public.order_production_files file where file.order_id = v_order.id)
    ) then
      raise exception 'No se puede reasignar Diseño mientras la orden tenga archivos u Orden de Trabajo. Elimina todos los archivos antes de reasignar.';
    end if;
    v_previous := v_order.designer_id;
    v_stage_label := 'Diseño';
  elsif p_stage = 'quote' then
    if v_order.status <> 'in_Quote' then
      raise exception 'La responsabilidad de Caja solo se asigna durante Caja.';
    end if;
    if v_order.payment_status is distinct from 'Pending_Payment' then
      raise exception 'La responsabilidad de Caja solo cambia mientras el pago está pendiente.';
    end if;
    if v_assignee_role is distinct from 'quote' then
      raise exception 'Caja requiere un usuario activo de Caja.';
    end if;
    v_previous := v_order.quote_id;
    v_stage_label := 'Caja';
  else
    if v_order.status <> 'in_Completed' then
      raise exception 'La responsabilidad de Entrega solo se asigna cuando la orden está completada.';
    end if;
    if v_assignee_role not in ('delivery', 'semi_admin') then
      raise exception 'Entrega requiere un Delivery o Semi-Administrador.';
    end if;
    v_previous := v_order.delivery_id;
    v_stage_label := 'Entrega';
  end if;

  -- Owner decision D5: taking the stage away from another person needs a reason and a notice.
  v_displaces := v_previous is not null
    and v_previous is distinct from p_assignee_id
    and v_previous is distinct from v_actor;
  if v_displaces and (v_reason is null or char_length(v_reason) < 10) then
    raise exception 'Indica un motivo de al menos 10 caracteres para cambiar al responsable actual.';
  end if;

  update public.orders
  set designer_id = case when p_stage = 'design' then p_assignee_id else designer_id end,
      quote_id = case when p_stage = 'quote' then p_assignee_id else quote_id end,
      delivery_id = case when p_stage = 'delivery' then p_assignee_id else delivery_id end,
      updated_by = v_actor,
      updated_at = now()
  where id = v_order.id
  returning * into v_order;

  insert into public.order_events(order_id, actor_id, event_type, changes)
  values (
    v_order.id,
    v_actor,
    'semi_admin_stage_responsibility_changed',
    jsonb_build_object('stage', p_stage, 'production_area_code', v_area,
      'previous_responsible_id', v_previous, 'responsible_id', p_assignee_id,
      'self_assigned', p_assignee_id = v_actor,
      'displaced_responsible', v_displaces, 'reason', v_reason)
  );
  perform public.notify_many(
    array_remove(array[p_assignee_id], v_actor),
    'order_assigned',
    'Responsabilidad de etapa asignada',
    'Se te asignó la responsabilidad de ' || v_stage_label || '.',
    v_order.id,
    jsonb_build_object('event_kind', 'stage_responsibility_assigned', 'stage', p_stage,
      'production_area_code', v_area, 'assigned_by', v_actor)
  );
  if v_displaces then
    perform public.notify_many(
      array[v_previous],
      'order_assigned',
      'Responsabilidad de etapa reasignada',
      'Ya no eres responsable de ' || v_stage_label || ' en la orden #'
        || upper(substring(v_order.id::text, 1, 8)) || '. Motivo: ' || v_reason,
      v_order.id,
      jsonb_build_object('event_kind', 'stage_responsibility_removed', 'stage', p_stage,
        'assigned_by', v_actor, 'responsible_id', p_assignee_id, 'reason', v_reason)
    );
  end if;
  return v_order;
end;
$function$;

revoke all on function public.semi_admin_assign_stage_responsibility(uuid, text, uuid, timestamp with time zone, text, text)
  from public, anon, authenticated;
grant execute on function public.semi_admin_assign_stage_responsibility(uuid, text, uuid, timestamp with time zone, text, text)
  to service_role;

-- A3 / D4. Archive own orders with the seller's rules. Until now this always raised.
create or replace function public.semi_admin_set_order_archive(
  p_order_id uuid,
  p_archived boolean,
  p_expected_updated_at timestamp with time zone
)
returns public.orders
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_actor uuid := public.require_active_semi_admin_actor();
  v_order public.orders%rowtype;
  v_updated public.orders%rowtype;
  v_archive boolean := coalesce(p_archived, false);
begin
  if p_expected_updated_at is null then raise exception 'ORDER_STALE'; end if;
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'La orden no existe.'; end if;
  if v_order.seller_id is distinct from v_actor and v_order.created_by is distinct from v_actor then
    raise exception 'Solo puedes archivar tus propias órdenes.';
  end if;
  if v_order.updated_at is distinct from p_expected_updated_at then raise exception 'ORDER_STALE'; end if;
  if v_archive and (
    v_order.payment_status = 'parcial'
    or v_order.status not in ('cancelled', 'in_Completed', 'in_Delivered')
  ) then
    raise exception 'La orden no puede archivarse.';
  end if;
  if coalesce(v_order.is_archived, false) = v_archive then return v_order; end if;

  perform set_config('app.neonprint_order_command', 'on', true);
  update public.orders
  set is_archived = v_archive, updated_at = now(), updated_by = v_actor
  where id = p_order_id
  returning * into v_updated;
  insert into public.order_events(order_id, actor_id, event_type, changes)
  values (p_order_id, v_actor,
    case when v_archive then 'semi_admin_order_archived' else 'semi_admin_order_unarchived' end,
    jsonb_build_object('status', v_order.status));
  return v_updated;
end;
$function$;

revoke all on function public.semi_admin_set_order_archive(uuid, boolean, timestamp with time zone) from public, anon;
grant execute on function public.semi_admin_set_order_archive(uuid, boolean, timestamp with time zone) to authenticated, service_role;

notify pgrst, 'reload schema';

-- Rediseño del administrador, etapa 5 (plan aprobado 2026-12-23): libertades del administrador en cada etapa.
--
-- 1. admin_order_action_policy publica, por etapa, cuatro módulos: responsables, move, payment y control. Lo que no
--    procede todavía viaja en unavailable_actions con su motivo. Es la única fuente: la pantalla no decide permisos.
-- 2. admin_execute_order_command vuelve a validar esa política en cada comando (la versión anterior la omitía) y añade
--    las transiciones que faltaban: Diseño -> Ventas, Terminación -> Producción, Completada -> Terminación o Caja, y
--    cambiar el responsable de Entrega.
-- 3. El administrador registra pagos completos o parciales como Caja, siempre con motivo e historial. Saldar un
--    crédito sigue siendo exclusivo de Caja: la política nunca ofrece register_payment sobre una orden a crédito.
--
-- Las funciones semi_admin_* no cambian.

create or replace function pg_temp.np_replace_once(p_definition text, p_old text, p_new text, p_label text)
returns text
language plpgsql
as $$
declare
  v_definition text := replace(p_definition, chr(13), '');
  v_count integer := (length(v_definition) - length(replace(v_definition, p_old, ''))) / length(p_old);
begin
  if v_count <> 1 then
    raise exception 'admin order freedoms migration: % expected 1 match, found %', p_label, v_count;
  end if;
  return replace(v_definition, p_old, p_new);
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- Política por etapa
-- ---------------------------------------------------------------------------------------------------------------

create or replace function private.admin_action_item(
  p_key text, p_label text, p_module text, p_impact text, p_requirements jsonb, p_disabled_reason text default null
)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'key', p_key, 'label', p_label, 'module', p_module, 'impact', p_impact,
    'available', p_disabled_reason is null,
    'requires_reason', p_key <> 'manage_files', 'reason_min_length', 10,
    'requirements', p_requirements
  ) || case when p_disabled_reason is null then '{}'::jsonb
    else jsonb_build_object('disabled_reason', p_disabled_reason, 'next_safe_step', p_disabled_reason) end
$$;
revoke all on function private.admin_action_item(text, text, text, text, jsonb, text) from public, anon, authenticated;

create or replace function public.admin_order_action_policy(p_order_id uuid)
returns jsonb
language plpgsql
stable security definer
set search_path = ''
as $$
declare
  v_order public.orders;
  v_items jsonb := '[]'::jsonb;
  v_actions jsonb;
  v_unavailable jsonb;
  v_internal boolean;
  v_transition constant jsonb := jsonb_build_object('capability', 'order_transition');
  v_reason text;
begin
  perform public.require_active_admin_order_actor();
  select * into v_order from public.orders where id = p_order_id;
  if not found then raise exception 'La orden no existe.'; end if;
  v_internal := coalesce(v_order.order_design_type = 'INTERNAL_DESING', false);

  if v_order.operational_status = 'blocked' then
    v_items := jsonb_build_array(
      private.admin_action_item('resume_order', 'Reanudar orden', 'control', 'block_control', '{"capability":"block_control"}'),
      private.admin_action_item('update_block', 'Actualizar bloqueo', 'control', 'block_control', '{"capability":"block_control"}')
    );
  elsif v_order.status = 'cancelled' then
    v_items := jsonb_build_array(
      private.admin_action_item('reopen_cancelled', 'Reabrir orden', 'control', 'stage_transfer', '{"capability":"lifecycle_transition"}')
    );
  elsif v_order.status = 'in_Delivered' then
    v_items := jsonb_build_array(
      private.admin_action_item('return_to_completed', 'Regresar a Completada', 'move', 'stage_transfer', '{"capability":"lifecycle_transition"}')
    );
  else
    -- Responsables: el vendedor en todas las etapas y el responsable de la etapa actual.
    v_items := v_items || private.admin_action_item('assign_seller',
      case when v_order.seller_id is null then 'Asignar vendedor' else 'Cambiar vendedor' end,
      'responsibles', 'assignment_change', v_transition || '{"target_role":"seller","target_required":false}');
    if v_order.status = 'in_Design' and v_internal then
      v_items := v_items || private.admin_action_item('set_designer_assignee',
        case when v_order.designer_id is null then 'Asignar diseñador' else 'Cambiar diseñador' end,
        'responsibles', 'assignment_change', v_transition || '{"target_role":"designer","target_required":true}');
    elsif v_order.status = 'in_Quote' then
      v_items := v_items || private.admin_action_item('set_quote_assignee',
        case when v_order.quote_id is null then 'Asignar responsable de Caja' else 'Cambiar responsable de Caja' end,
        'responsibles', 'assignment_change', v_transition || '{"target_role":"quote","target_required":false}');
    elsif v_order.status in ('in_Production', 'in_Termination') then
      v_items := v_items || private.admin_action_item('reassign_production', 'Cambiar responsables de Producción',
        'responsibles', 'assignment_change', v_transition || '{"requires_area_assignments":true}');
    elsif v_order.status = 'in_Completed' then
      v_items := v_items || private.admin_action_item('set_delivery_assignee',
        case when v_order.delivery_id is null then 'Asignar responsable de Entrega' else 'Cambiar responsable de Entrega' end,
        'responsibles', 'assignment_change', v_transition || '{"target_role":"delivery","target_required":true}');
    end if;

    -- Mover la orden: la etapa siguiente y las anteriores.
    if v_order.status = 'Pending' and v_internal then
      v_items := v_items || private.admin_action_item('route_design', 'Enviar a Diseño', 'move', 'stage_transfer',
        v_transition || '{"target_role":"designer","target_required":true}');
    elsif v_order.status in ('Pending', 'in_Design') then
      v_reason := public.admin_order_action_blockers(p_order_id, 'route_quote')->0->>'message';
      v_items := v_items || private.admin_action_item('route_quote', 'Enviar a Caja', 'move', 'stage_transfer',
        v_transition || '{"target_role":"quote","target_required":false}', v_reason);
    end if;
    if v_order.status = 'in_Quote' then
      v_reason := case when v_order.commercial_review_required
        then 'Aprueba primero la revisión comercial.'
        when v_order.payment_status = 'Pending_Payment' then 'Registra el pago completo o parcial, o apruébalo a crédito en Caja.'
        else public.admin_order_action_blockers(p_order_id, 'route_production')->0->>'message' end;
      v_items := v_items || private.admin_action_item('route_production', 'Enviar a Producción', 'move', 'stage_transfer',
        v_transition || '{"requires_area_assignments":true}', v_reason);
      if v_internal then
        v_items := v_items || private.admin_action_item('return_to_design', 'Regresar a Diseño', 'move', 'stage_transfer', v_transition);
      end if;
    end if;
    if v_order.status in ('in_Design', 'in_Quote') then
      v_items := v_items || private.admin_action_item('route_sales', 'Regresar a Ventas', 'move', 'stage_transfer', v_transition);
    end if;
    if v_order.status = 'in_Completed' then
      v_reason := case when v_order.payment_status not in ('pagado', 'credito')
        then 'Registra el pago completo antes de entregar.'
        else public._admin_validate_order_completeness(p_order_id, 'mark_delivered')->0->>'message' end;
      v_items := v_items
        || private.admin_action_item('mark_delivered', 'Marcar como entregada', 'move', 'stage_transfer', v_transition, v_reason)
        || private.admin_action_item('return_to_termination', 'Regresar a Terminación', 'move', 'stage_transfer', v_transition);
    end if;
    if v_order.status = 'in_Termination' then
      v_items := v_items || private.admin_action_item('return_to_production', 'Regresar a Producción', 'move', 'stage_transfer', v_transition);
    end if;
    if v_order.status in ('in_Production', 'in_Termination', 'in_Completed') then
      v_items := v_items || private.admin_action_item('return_to_quote', 'Regresar a Caja', 'move', 'stage_transfer', v_transition);
    end if;

    -- Pago: en Caja, o para completar un pago parcial después de Caja. Un crédito se salda solo desde Caja.
    if v_order.status = 'in_Quote' and v_order.commercial_review_required then
      v_items := v_items || private.admin_action_item('approve_commercial_review', 'Aprobar revisión comercial', 'payment',
        'commercial_update', '{"capability":"commercial_review"}');
    end if;
    if v_order.status = 'in_Quote' and v_order.payment_status <> 'credito' then
      v_items := v_items || private.admin_action_item('register_payment',
        case when v_order.payment_status = 'Pending_Payment' then 'Registrar pago' else 'Cambiar pago' end,
        'payment', 'commercial_update', '{"capability":"commercial_review"}'::jsonb || jsonb_build_object('payment_statuses',
          (select jsonb_agg(status) from unnest(array['pagado', 'parcial', 'Pending_Payment']) status
           where status <> v_order.payment_status)));
    elsif v_order.status in ('in_Production', 'in_Termination', 'in_Completed') and v_order.payment_status = 'parcial' then
      v_items := v_items || private.admin_action_item('register_payment', 'Completar pago', 'payment', 'commercial_update',
        '{"capability":"commercial_review","payment_statuses":["pagado"]}');
    end if;

    -- Control
    if v_order.status <> 'in_Completed' then
      v_items := v_items || private.admin_action_item('set_priority', 'Cambiar prioridad', 'control', 'informational',
        '{"capability":"commercial_update"}');
    end if;
    if (v_order.status = 'Pending' and not v_internal) or (v_order.status = 'in_Design' and v_internal) then
      v_items := v_items || private.admin_action_item('manage_files', 'Gestionar archivos', 'control', 'asset_management',
        '{"capability":"manage_files","capabilities":["manage_design_assets"]}');
    elsif v_order.status in ('in_Production', 'in_Termination') then
      v_items := v_items || private.admin_action_item('manage_files', 'Avance por archivo', 'control', 'asset_management',
        '{"capability":"manage_files","capabilities":["manage_production_files","reassign_production_file_area"]}');
    end if;
    v_items := v_items
      || private.admin_action_item('block_order', 'Bloquear temporalmente', 'control', 'block_control', '{"capability":"block_control"}')
      || private.admin_action_item('cancel_order', 'Cancelar orden', 'control', 'lifecycle_transition', '{"capability":"lifecycle_transition"}',
        case when v_order.payment_status = 'parcial' then 'Una orden con pago parcial no se puede cancelar.' end);
  end if;

  select coalesce(jsonb_agg(item order by position) filter (where (item->>'available')::boolean), '[]'::jsonb),
         coalesce(jsonb_agg(item order by position) filter (where not (item->>'available')::boolean), '[]'::jsonb)
  into v_actions, v_unavailable
  from jsonb_array_elements(v_items) with ordinality as listed(item, position);

  return jsonb_build_object(
    'order_id', v_order.id,
    'expected_updated_at', v_order.updated_at,
    'design_type', v_order.order_design_type,
    'operational_status', v_order.operational_status,
    'actions', v_actions,
    'unavailable_actions', v_unavailable,
    'internal_actions', case
      when v_order.status in ('cancelled', 'in_Delivered') or v_order.operational_status = 'blocked' then '[]'::jsonb
      else jsonb_build_array(jsonb_build_object('key', 'edit_order', 'requirements', jsonb_build_object('capability', 'commercial_edit'))) end,
    'blocked_reason_category', v_order.blocked_reason_category,
    'blocked_reason_detail', v_order.blocked_reason_detail,
    'blocked_owner_id', v_order.blocked_owner_id,
    'blocked_expected_resolution_at', v_order.blocked_expected_resolution_at,
    'commercial_review_required', v_order.commercial_review_required
  );
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- Comandos que no existían en el flujo heredado
-- ---------------------------------------------------------------------------------------------------------------

-- La orden llega bloqueada (for update), con versión y política ya validadas por admin_execute_order_command.
create or replace function private.admin_apply_order_freedom(p_old public.orders, p_action text, p_payload jsonb, p_actor uuid)
returns public.orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_new public.orders;
  v_target uuid := nullif(btrim(coalesce(p_payload->>'target_user_id', '')), '')::uuid;
  v_status text := p_payload->>'payment_status';
  v_old_invoice text := nullif(btrim(coalesce(p_old.invoice_number, '')), '');
  v_invoice text := coalesce(nullif(btrim(coalesce(p_payload->>'invoice_number', '')), ''), nullif(btrim(coalesce(p_old.invoice_number, '')), ''));
  v_receipt_verified boolean := false;
  v_version timestamptz := clock_timestamp();
begin
  if p_action = 'route_sales' then
    update public.orders set status = 'Pending' where id = p_old.id;

  elsif p_action = 'set_delivery_assignee' then
    if v_target is null or not exists (
      select 1 from public.profiles p where p.id = v_target and p.role = 'delivery'
        and coalesce(p.employment_status, true) and p.deleted_at is null
    ) then raise exception 'Selecciona un responsable de Entrega activo.'; end if;
    update public.orders set delivery_id = v_target where id = p_old.id;

  elsif p_action = 'return_to_production' then
    -- Lo que ya está completado se conserva; vuelve a Producción lo que estaba en Terminación.
    update public.order_production_files set status = 'in_production', updated_by = p_actor, updated_at = now()
    where order_id = p_old.id and status = 'in_termination';
    update public.orders set status = 'in_Production', delivery_id = null where id = p_old.id;

  elsif p_action in ('return_to_termination', 'return_to_quote') then
    -- Desde Completada los archivos se reabren: con todo completado la orden no podría volver a avanzar.
    update public.order_production_files set status = 'in_termination', updated_by = p_actor, updated_at = now()
    where order_id = p_old.id and status = 'completed';
    update public.orders set status = case p_action when 'return_to_quote' then 'in_Quote' else 'in_Termination' end,
      delivery_id = null, production_id = case p_action when 'return_to_quote' then null else production_id end
    where id = p_old.id;

  elsif p_action = 'register_payment' then
    if v_status is null or v_status not in ('Pending_Payment', 'parcial', 'pagado') then
      raise exception 'Selecciona un estado de pago válido.';
    end if;
    if p_old.payment_status = 'credito' then
      raise exception 'Un crédito solo se salda desde Caja.';
    end if;
    if v_status = p_old.payment_status then raise exception 'La orden ya tiene ese estado de pago.'; end if;
    if p_old.status <> 'in_Quote' and not (p_old.payment_status = 'parcial' and v_status = 'pagado') then
      raise exception 'Después de Caja solo se puede completar un pago parcial.';
    end if;
    if v_status <> 'Pending_Payment' and v_invoice is null then
      raise exception 'Escribe el código de facturación para registrar el pago.';
    end if;
    if v_old_invoice is not null and v_invoice is distinct from v_old_invoice and p_old.payment_status <> 'Pending_Payment' then
      raise exception 'El código de facturación ya no puede cambiarse al registrar el pago.';
    end if;
    if v_status = 'pagado' then
      v_receipt_verified := public.quote_has_uploaded_payment_receipt(p_old.id, p_old.invoice_payment);
      if not v_receipt_verified then
        -- Misma prueba auditada que usa Caja para un pago recibido sin comprobante; la leen los triggers y la
        -- autorización de Producción, por eso conserva su mismo "source".
        insert into public.order_events(order_id, actor_id, event_type, new_payment_status, changes)
        values (p_old.id, p_actor, 'cashier_paid_without_receipt', 'pagado', jsonb_build_object(
          'source', 'quote_save_cashier_payment', 'registered_by', 'admin',
          'invoice_number', v_invoice, 'payment_version', extract(epoch from v_version)));
      end if;
    end if;
    update public.orders set payment_status = v_status, invoice_number = v_invoice,
      invoice_payment = case when v_status = 'pagado' and v_receipt_verified then invoice_payment end,
      updated_at = v_version, updated_by = p_actor
    where id = p_old.id;
    insert into public.order_events(order_id, actor_id, event_type, old_payment_status, new_payment_status, changes)
    values (p_old.id, p_actor, case when v_status = 'Pending_Payment' then 'payment_corrected' else 'payment_confirmed' end,
      p_old.payment_status, v_status, jsonb_build_object('invoice_number', v_invoice, 'registered_by', 'admin',
        'receipt_verified', v_receipt_verified, 'cashier_without_receipt', v_status = 'pagado' and not v_receipt_verified));
  else
    raise exception 'La acción no es válida.';
  end if;

  update public.orders set updated_at = clock_timestamp(), updated_by = p_actor,
    last_admin_intervention_at = now(), last_admin_intervention_by = p_actor, last_admin_intervention_kind = p_action
  where id = p_old.id returning * into v_new;
  return v_new;
end;
$$;
revoke all on function private.admin_apply_order_freedom(public.orders, text, jsonb, uuid) from public, anon, authenticated;

create or replace function public.admin_execute_order_command(
  p_order_id uuid, p_action text, p_payload jsonb, p_reason_category text, p_reason_detail text,
  p_expected_updated_at timestamptz, p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_execution public.admin_order_command_executions;
  v_old public.orders;
  v_new public.orders;
  v_result jsonb;
  v_started timestamptz := clock_timestamp();
  v_expected timestamptz := p_expected_updated_at;
begin
  perform 1 from public.profiles p
  where p.id = v_actor and p.role = 'admin' and coalesce(p.employment_status, true) and p.deleted_at is null
  for share;
  if v_actor is null or not found then raise exception 'Solo un administrador activo puede intervenir una orden.'; end if;
  if nullif(btrim(coalesce(p_idempotency_key, '')), '') is null then raise exception 'Falta la clave de idempotencia.'; end if;
  if public.admin_intervention_reason_label(p_reason_category) is null
     or char_length(btrim(coalesce(p_reason_detail, ''))) not between 10 and 500 then
    raise exception 'El motivo de intervención no es válido.';
  end if;

  -- El bloqueo de la fila serializa los reintentos del mismo comando.
  select * into v_old from public.orders where id = p_order_id for update;
  if not found then raise exception 'La orden no existe.'; end if;

  select * into v_execution from public.admin_order_command_executions where idempotency_key = p_idempotency_key;
  if found then
    if v_execution.order_id is distinct from p_order_id or v_execution.actor_id is distinct from v_actor
       or v_execution.action is distinct from p_action then
      raise exception 'La clave de idempotencia pertenece a otro comando.';
    end if;
    if v_execution.result is null then raise exception 'El comando ya está en proceso.'; end if;
    return v_execution.result;
  end if;

  if p_expected_updated_at is null or v_old.updated_at is distinct from p_expected_updated_at then
    raise exception 'La orden cambio mientras la editabas. Actualiza los datos e intenta nuevamente.';
  end if;
  perform public.assert_admin_order_action_allowed(p_order_id, p_action);

  if not (p_action in ('set_delivery_assignee', 'return_to_production', 'return_to_termination', 'register_payment')
    or (p_action = 'route_sales' and v_old.status = 'in_Design')
    or (p_action = 'return_to_quote' and v_old.status = 'in_Completed')) then
    -- El administrador puede autorizar Producción: al enviarla queda autorizada y registrada en el mismo paso.
    if p_action = 'route_production' and v_old.production_authorized_at is null then
      v_new := public.authorize_order_for_production(p_order_id, p_expected_updated_at);
      v_expected := v_new.updated_at;
    end if;
    return public.admin_execute_order_command_legacy(p_order_id, p_action, p_payload, p_reason_category,
      p_reason_detail, v_expected, p_idempotency_key);
  end if;

  insert into public.admin_order_command_executions(idempotency_key, order_id, actor_id, action, request_hash)
  values (p_idempotency_key, p_order_id, v_actor, p_action,
    md5(concat_ws('|', p_order_id::text, p_action, coalesce(p_payload, '{}'::jsonb)::text, p_reason_category, p_reason_detail)));
  perform set_config('app.neonprint_order_command', 'on', true);
  perform set_config('app.admin_intervention_context', p_action, true);
  v_new := private.admin_apply_order_freedom(v_old, p_action, coalesce(p_payload, '{}'::jsonb), v_actor);
  perform public.record_admin_intervention(v_old, v_new, p_action, p_reason_category, btrim(p_reason_detail), v_started, null);

  v_result := jsonb_build_object('order', to_jsonb(v_new), 'action', p_action, 'success', true);
  update public.admin_order_command_executions set result = v_result, completed_at = now() where idempotency_key = p_idempotency_key;
  return v_result;
end;
$$;

-- El flujo heredado llama a esta función para cambiar los responsables de Producción, pero nunca llegó a crearse: la
-- acción siempre fallaba. La implementación real, con sus validaciones e historial, vive en admin_intervene_order.
create or replace function public.admin_reassign_production_assignments(
  p_order_id uuid, p_area_assignments jsonb, p_action text, p_reason_category text, p_reason_detail text, p_expected_updated_at timestamptz
)
returns void
language sql
security definer
set search_path = ''
as $$
  select public.admin_intervene_order(p_order_id, p_action, p_reason_category, p_reason_detail, p_expected_updated_at, null, p_area_assignments)
$$;
revoke all on function public.admin_reassign_production_assignments(uuid, jsonb, text, text, text, timestamptz) from public, anon, authenticated;

-- Nadie llama ya a este comando suelto; quedaba expuesto y no validaba la política por etapa.
revoke all on function public.admin_return_completed_to_quote_command(uuid, jsonb, text, text, timestamptz, text) from authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Avisos e historial de las acciones nuevas
-- ---------------------------------------------------------------------------------------------------------------

do $migration$
begin
  execute pg_temp.np_replace_once(
    pg_get_functiondef('public.admin_intervention_action_label(text)'::regprocedure),
    $old$    when 'reopen_cancelled' then$old$,
    $new$    when 'set_delivery_assignee' then 'Entrega reasignada por Administracion'
    when 'return_to_quote' then 'Regresada a Caja por Administracion'
    when 'return_to_production' then 'Regresada a Produccion por Administracion'
    when 'return_to_termination' then 'Regresada a Terminacion por Administracion'
    when 'register_payment' then 'Pago registrado por Administracion'
    when 'reopen_cancelled' then$new$,
    'action label');

  execute pg_temp.np_replace_once(
    pg_get_functiondef('public.admin_intervention_direct_recipients(public.orders, public.orders, text, uuid)'::regprocedure),
    $old$      where p_action = 'register_payment' and p_new.seller_id is not null
$old$,
    $new$      where p_action = 'register_payment' and p_new.seller_id is not null
    union all select p_new.delivery_id, 'assignment_received', 'action_required', true, 'delivery'
      where p_action = 'set_delivery_assignee' and p_new.delivery_id is distinct from p_old.delivery_id
    union all select p_old.delivery_id, 'assignment_removed', 'important', false, 'delivery'
      where p_action in ('set_delivery_assignee', 'return_to_termination', 'return_to_quote')
        and p_new.delivery_id is distinct from p_old.delivery_id
    union all select f.assigned_to, 'assignment_received', 'action_required', true, 'production'
      from public.order_production_files f
      where p_action = 'reassign_production' and f.order_id = p_new.id and f.status <> 'completed'
    union all select f.assigned_to, 'workflow_changed', 'important', false, 'production'
      from public.order_production_files f
      where p_action in ('return_to_production', 'return_to_termination') and f.order_id = p_new.id
$new$,
    'direct recipients');

  execute pg_temp.np_replace_once(
    pg_get_functiondef('public.write_admin_intervention_notice(uuid, public.orders, uuid, text, text, boolean, text, text, text, jsonb, uuid)'::regprocedure),
    $old$when 'quote' then '/quote?order=' || p_order.id::text else$old$,
    $new$when 'quote' then '/quote?order=' || p_order.id::text when 'delivery' then '/delivery?order=' || p_order.id::text when 'digital_producer' then '/production?order=' || p_order.id::text when 'dtf_producer' then '/production?order=' || p_order.id::text when 'ploteo_producer' then '/production?order=' || p_order.id::text else$new$,
    'notice deep link');
end;
$migration$;

notify pgrst, 'reload schema';

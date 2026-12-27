-- Blocking, freeing, cancelling, reopening an order or changing its priority from Administración did not say that they were a
-- command, so guard_orders_direct_update refused them. It was seen only sometimes: in a connection where nobody had used the setting
-- yet, it is null, and the guard let everything pass. Now those commands say it and the guard answers the same in every connection.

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
    -- These ones change the order themselves; the others set their own context.
    if p_action in ('block_order', 'update_block', 'resume_order', 'set_priority', 'reclassify_design', 'update_requirements',
      'approve_commercial_review', 'cancel_order', 'reopen_cancelled') then
      perform set_config('app.neonprint_order_command', 'on', true);
      perform set_config('app.admin_intervention_context', p_action, true);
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

create or replace function public.guard_orders_direct_update() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare v_command text := current_setting('app.neonprint_order_command', true);
  v_has_command_context boolean := coalesce(v_command in ('on', 'delivery_rework'), false) or nullif(current_setting('app.admin_intervention_context', true), '') is not null;
begin
  if not v_has_command_context and (
    new.created_by is distinct from old.created_by or new.seller_id is distinct from old.seller_id or new.designer_id is distinct from old.designer_id or new.quote_id is distinct from old.quote_id or new.production_id is distinct from old.production_id or new.delivery_id is distinct from old.delivery_id or new.status is distinct from old.status or new.payment_status is distinct from old.payment_status or new.invoice_payment is distinct from old.invoice_payment or new.client_id is distinct from old.client_id or new.client_name is distinct from old.client_name or new.client_contact is distinct from old.client_contact or new.invoice_number is distinct from old.invoice_number or new.description is distinct from old.description or new.material is distinct from old.material or new.termination_type is distinct from old.termination_type or new.order_type is distinct from old.order_type or new.order_design_type is distinct from old.order_design_type or new.delivery_date is distinct from old.delivery_date or new.order_file_url is distinct from old.order_file_url or new.preview_image is distinct from old.preview_image or new.reference_images is distinct from old.reference_images or new.cancellation_reason is distinct from old.cancellation_reason or new.cancelled_from_status is distinct from old.cancelled_from_status or new.cancelled_at is distinct from old.cancelled_at or new.cancelled_by is distinct from old.cancelled_by or new.return_reason is distinct from old.return_reason or new.returned_to_designer_at is distinct from old.returned_to_designer_at or new.delivery_note is distinct from old.delivery_note or new.operational_status is distinct from old.operational_status or new.blocked_reason_category is distinct from old.blocked_reason_category or new.blocked_reason_detail is distinct from old.blocked_reason_detail or new.blocked_owner_id is distinct from old.blocked_owner_id or new.blocked_by is distinct from old.blocked_by or new.blocked_at is distinct from old.blocked_at or new.blocked_expected_resolution_at is distinct from old.blocked_expected_resolution_at or new.commercial_review_required is distinct from old.commercial_review_required or new.status_changed_at is distinct from old.status_changed_at or new.last_admin_intervention_at is distinct from old.last_admin_intervention_at or new.last_admin_intervention_by is distinct from old.last_admin_intervention_by or new.last_admin_intervention_kind is distinct from old.last_admin_intervention_kind or new.is_archived is distinct from old.is_archived or new.is_archived_designer is distinct from old.is_archived_designer or new.is_archived_quote is distinct from old.is_archived_quote or new.is_archived_delivery is distinct from old.is_archived_delivery or new.is_archived_admin is distinct from old.is_archived_admin or new.updated_by is distinct from old.updated_by
  ) then raise exception 'ORDER_PROTECTED_UPDATE: usa un comando autorizado de la orden'; end if;
  if v_command = 'delivery_rework' and not (
    (old.status = 'in_Delivered' and new.status = 'in_Completed') or
    (old.status = 'in_Completed' and new.status = 'in_Production') or
    (old.status = 'in_Production' and new.status = 'in_Production')
  ) then raise exception 'ORDER_PROTECTED_UPDATE: transicion Delivery no permitida'; end if;
  if new.status = 'in_Production' and new.status is distinct from old.status
     and old.status is distinct from 'in_Quote'
     and not ((old.status = 'in_Termination' and v_command = 'on') or (old.status = 'in_Completed' and v_command = 'delivery_rework')) then
    raise exception 'La orden debe estar en Caja antes de enviarse a Produccion.';
  end if;
  return new;
end;
$$;

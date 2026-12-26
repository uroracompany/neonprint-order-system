-- Reverse of supabase/migrations/20261226220000_admin_any_order.sql.
-- Publish first the code from before it: the new screens call admin_create_order. The orders, invoices, files and deliveries made
-- by Administración stay; what an admin delivered is left as delivered by another person, with their name. An order that an admin
-- carries in Diseño or Caja has to be given to somebody of that area before it is edited again.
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

drop function public.admin_create_order(uuid, jsonb, text, uuid);
drop trigger trg_record_sales_assignment on public.orders;
drop function private.record_sales_assignment();
delete from public.order_assignment_receipts where assignment_module = 'sales';
alter table public.order_assignment_receipts drop constraint order_assignment_receipts_assignment_module_check;
alter table public.order_assignment_receipts add constraint order_assignment_receipts_assignment_module_check
  check (assignment_module in ('design', 'quote', 'production', 'delivery'));
update public.delivery_confirmations set executor_type = 'other_person' where executor_type = 'admin';
alter table public.delivery_confirmations drop constraint delivery_confirmations_executor_type_check;
alter table public.delivery_confirmations add constraint delivery_confirmations_executor_type_check
  check (executor_type in ('assigned_delivery', 'other_person', 'designer', 'semi_admin'));

select pg_temp.patch('public.mark_order_assignment_receipts_seen(uuid,text)',
  $s$not in ('sales', 'design', $s$,
  $s$not in ('design', $s$);
select pg_temp.patch('public.record_order_assignment_receipt(uuid,uuid,text,text,uuid)',
  $s$not in ('sales', 'design', $s$,
  $s$not in ('design', $s$);
select pg_temp.patch('public.admin_edit_order_with_assets_legacy(uuid,timestamptz,jsonb,jsonb,text[],text)',
  $s$    order_type = case when p_changes ? 'order_type' then p_changes->>'order_type' else order_type end,
    order_file_url = case when jsonb_array_length(coalesce(p_new_production_files, '[]'::jsonb)) > 0 or cardinality(v_removed_urls) > 0
      then v_file_urls::text else order_file_url end,$s$,
  $s$    order_file_url = v_file_urls::text,$s$);
select pg_temp.patch('public.admin_edit_order_with_assets_legacy(uuid,timestamptz,jsonb,jsonb,text[],text)',
  $s$      or exists (select 1 from public.order_files f where f.order_id = p_order_id
        and f.category = 'preview' and f.status = 'uploaded' and f.deleted_at is null
        and v_preview_image in ('r2://' || f.bucket || '/' || f.object_key, 'supabase://' || f.bucket || '/' || f.object_key))$s$,
  $s$      or exists (select 1 from public.order_files f where f.order_id = p_order_id and f.provider = 'r2'
        and f.category = 'preview' and f.status = 'uploaded' and f.deleted_at is null
        and ('r2://' || f.bucket || '/' || f.object_key) = v_preview_image)$s$);
select pg_temp.patch('public.admin_edit_order_with_assets_legacy(uuid,timestamptz,jsonb,jsonb,text[],text)',
  $s$     or p_changes ? 'reference_images' then$s$,
  $s$     or p_changes ? 'preview_image' or p_changes ? 'reference_images' then$s$);
select pg_temp.patch('public.admin_edit_order_with_assets_legacy(uuid,timestamptz,jsonb,jsonb,text[],text)',
  $s$v_delivery_date::date < (now() at time zone 'America/Santo_Domingo')::date then$s$,
  $s$v_delivery_date::date < current_date then$s$);
select pg_temp.patch('public.admin_edit_order_with_assets_legacy(uuid,timestamptz,jsonb,jsonb,text[],text)',
  $s$'delivery_date', 'order_type', 'preview_image', 'reference_images') then
      raise exception 'Campo no permitido: %', v_key;
    end if;
  end loop;
  if p_changes ? 'order_type' and coalesce(p_changes->>'order_type', '') not in ('orden normal', 'orden 911') then
    raise exception 'Selecciona una prioridad válida.';
  end if;$s$,
  $s$'delivery_date', 'preview_image', 'reference_images') then
      raise exception 'Campo no permitido: %', v_key;
    end if;
  end loop;$s$);
select pg_temp.patch('public.admin_edit_order_with_assets(uuid,timestamptz,jsonb,jsonb,text[],text)',
  $s$  perform set_config('app.admin_intervention_context', 'admin_order_assets', true);
  -- With the same files there is nothing to bring to Producción.
  if not v_changes_assets then perform set_config('app.neonprint_skip_legacy_order_file_sync', 'on', true); end if;
  if coalesce(p_changes, '{}'::jsonb) ? 'client_id' and p_changes->>'client_id' is distinct from v_order.client_id::text and exists (
    select 1 from public.order_invoices i where i.order_id = p_order_id and i.status in ('partial', 'paid', 'credit')
  ) then
    raise exception 'El cliente ya no se cambia: su factura está cobrada.';
  end if;
  v_result := public.admin_edit_order_with_assets_legacy(
    p_order_id, p_expected_updated_at, p_changes, p_new_production_files, p_removed_file_urls, p_idempotency_key
  );
  -- The invoice nobody has collected is for the client of the order; in Caja it has to be read again.
  update public.order_invoices i set client_id = o.client_id, client_name = coalesce(o.client_name, ''), client_phone = o.client_contact,
    version = i.version + case when i.status = 'sent' then 1 else 0 end, updated_at = now()
  from public.orders o
  where o.id = p_order_id and i.order_id = o.id and i.status in ('draft', 'returned', 'sent')
    and (i.client_id, i.client_name, i.client_phone) is distinct from (o.client_id, coalesce(o.client_name, ''), o.client_contact);
  return v_result;$s$,
  $s$  perform set_config('app.admin_intervention_context', 'admin_order_assets', true);
  return public.admin_edit_order_with_assets_legacy(
    p_order_id, p_expected_updated_at, p_changes, p_new_production_files, p_removed_file_urls, p_idempotency_key
  );$s$);
select pg_temp.patch('public.admin_edit_order_with_assets(uuid,timestamptz,jsonb,jsonb,text[],text)',
  $s$    or cardinality(coalesce(p_removed_file_urls, '{}'::text[])) > 0
$s$,
  $s$    or cardinality(coalesce(p_removed_file_urls, '{}'::text[])) > 0
    or coalesce(p_changes, '{}'::jsonb) ? 'preview_image'
$s$);
select pg_temp.patch('public.admin_edit_order_with_assets(uuid,timestamptz,jsonb,jsonb,text[],text)',
  $s$  v_changes_assets boolean;
  v_result jsonb;$s$,
  $s$  v_changes_assets boolean;$s$);
select pg_temp.patch('public.admin_intervene_order_legacy(uuid,text,text,text,timestamptz,uuid,jsonb)',
  $s$        and (p.role = expected_role or p.id = actor_id)$s$,
  $s$        and p.role = expected_role$s$);
select pg_temp.patch('public.admin_execute_order_command_legacy(uuid,text,jsonb,text,text,timestamptz,text)',
  $s$      if jsonb_array_length(v_blockers) > 0 then v_previous_status := 'in_Quote'; end if;
    end if;
    if v_previous_status not in ('Pending', 'in_Design') and private.order_lacks_invoice(v_old) then
      v_previous_status := case when private.invoice_order_owner(v_old) = v_old.designer_id then 'in_Design' else 'Pending' end;
    end if;$s$,
  $s$      if jsonb_array_length(v_blockers) > 0 then v_previous_status := 'in_Quote'; end if;
    end if;$s$);
select pg_temp.patch('public.admin_route_quote_to_actor_command(uuid,text,text,timestamptz,text)',
  $s$  if private.order_lacks_invoice(v_old) then raise exception 'Haz primero su factura: con ella pasa a Caja.'; end if;
  v_blockers := public._admin_validate_order_completeness(p_order_id, 'route_quote');$s$,
  $s$  v_blockers := public._admin_validate_order_completeness(p_order_id, 'route_quote');$s$);
select pg_temp.patch('public.admin_order_action_policy(uuid)',
  $s$      v_reason := case when private.order_lacks_invoice(v_order) then 'Haz primero su factura: con ella pasa a Caja.'
        else public.admin_order_action_blockers(p_order_id, 'route_quote')->0->>'message' end;$s$,
  $s$      v_reason := public.admin_order_action_blockers(p_order_id, 'route_quote')->0->>'message';$s$);
select pg_temp.patch('public.get_active_delivery_rework_context(uuid[])',
  $s$    and (
      v_role = 'admin' or public.producer_can_access_order(handoff.order_id)$s$,
  $s$    and (
      public.producer_can_access_order(handoff.order_id)$s$);
select pg_temp.patch('public.get_active_delivery_rework_context(uuid[])',
  $s$        and (v_role = 'admin' or item.recipient_id = v_actor or $s$,
  $s$        and (item.recipient_id = v_actor or $s$);
select pg_temp.patch('public.get_active_delivery_rework_context(uuid[])',
  $s$  if v_role is null or v_role <> 'admin' and not exists ($s$,
  $s$  if v_role is null or not exists ($s$);
select pg_temp.patch('public.delivery_revert_order_to_completed(uuid,timestamptz)',
  $s$values (v_order.id, coalesce(v_order.delivery_id, v_actor), 'delivery_reverted'$s$,
  $s$values (v_order.id, v_actor, 'delivery_reverted'$s$);
select pg_temp.patch('public.delivery_revert_order_to_completed(uuid,timestamptz)',
  $s$  if not private.works_for(v_order.delivery_id) then raise exception 'No tienes asignada esta orden.'; end if;$s$,
  $s$  if v_order.delivery_id is distinct from v_actor then raise exception 'No tienes asignada esta orden.'; end if;$s$);
select pg_temp.patch('public.delivery_return_completed_files_to_production(uuid,jsonb,timestamptz)',
  $s$notify_many(array[v_order.delivery_id], 'order_returned'$s$,
  $s$notify_many(array[v_actor], 'order_returned'$s$);
select pg_temp.patch('public.delivery_return_completed_files_to_production(uuid,jsonb,timestamptz)',
  $s$values (v_order.id, v_event, v_order.delivery_id) returning$s$,
  $s$values (v_order.id, v_event, v_actor) returning$s$);
select pg_temp.patch('public.delivery_return_completed_files_to_production(uuid,jsonb,timestamptz)',
  $s$values (v_order.id, v_order.delivery_id, 'files_returned_to_production'$s$,
  $s$values (v_order.id, v_actor, 'files_returned_to_production'$s$);
select pg_temp.patch('public.delivery_return_completed_files_to_production(uuid,jsonb,timestamptz)',
  $s$  if not private.works_for(v_order.delivery_id) then raise exception 'No tienes asignada esta orden.'; end if;
  if v_order.delivery_id is null then raise exception 'Asigna primero quién la entrega.'; end if;$s$,
  $s$  if v_order.delivery_id is distinct from v_actor then raise exception 'No tienes asignada esta orden.'; end if;$s$);
select pg_temp.patch('public.require_active_delivery_rework_actor()',
  $s$p.role in ('delivery', 'admin')$s$,
  $s$p.role = 'delivery'$s$);
select pg_temp.patch('public.deliver_order(uuid,timestamptz,text,text,text)',
  $s$case when v_other is not null then 'other_person' when v_role = 'delivery' then 'assigned_delivery' else v_role end$s$,
  $s$case when v_role <> 'delivery' then v_role when v_other is null then 'assigned_delivery' else 'other_person' end$s$);
select pg_temp.patch('public.deliver_order(uuid,timestamptz,text,text,text)',
  $s$if v_other is not null and v_role not in ('delivery', 'admin') then$s$,
  $s$if v_other is not null and v_role <> 'delivery' then$s$);
select pg_temp.patch('public.deliver_order(uuid,timestamptz,text,text,text)',
  $s$    when 'designer' then v_order.designer_id is not distinct from v_actor
    when 'admin' then true
$s$,
  $s$    when 'designer' then v_order.designer_id is not distinct from v_actor
$s$);
select pg_temp.patch('public.deliver_order(uuid,timestamptz,text,text,text)',
  $s$('delivery', 'designer', 'semi_admin', 'admin')$s$,
  $s$('delivery', 'designer', 'semi_admin')$s$);
select pg_temp.patch('public.will_complete_production_order(uuid)',
  $s$(private.works_for(opf.assigned_to) or $s$,
  $s$(opf.assigned_to = v_uid or $s$);
select pg_temp.patch('public.will_complete_production_order(uuid)',
  $s$  if public.current_profile_is_admin() then
    select opf.production_area_code into area_code from public.order_production_files opf where opf.id = p_file_id;
  end if;

  if area_code is null then$s$,
  $s$  if area_code is null then$s$);
select pg_temp.patch('public.update_production_file_status(uuid,text,uuid)',
  $s$(private.works_for(opf.assigned_to) or $s$,
  $s$(opf.assigned_to = v_uid or $s$);
select pg_temp.patch('public.update_production_file_status(uuid,text,uuid)',
  $s$  if public.current_profile_is_admin() then
    select opf.production_area_code into v_area_code from public.order_production_files opf where opf.id = p_file_id;
  end if;
  if v_area_code is null then raise exception 'Tu rol no pertenece a un área de Producción.'; end if;$s$,
  $s$  if v_area_code is null then raise exception 'Tu rol no pertenece a un área de Producción.'; end if;$s$);
select pg_temp.patch('public.start_production_file(uuid,boolean)',
  $s$assigned_to = case when p_started and not public.current_profile_is_admin() then v_uid else assigned_to end$s$,
  $s$assigned_to = case when p_started then v_uid else assigned_to end$s$);
select pg_temp.patch('public.start_production_file(uuid,boolean)',
  $s$v_file.printer_id is null and (v_file.production_area_code = public.my_production_room() or (public.current_profile_is_admin()
    and exists (select 1 from public.production_areas area where area.code = v_file.production_area_code and area.leader_id is not null))) then$s$,
  $s$v_file.printer_id is null and v_file.production_area_code = public.my_production_room() then$s$);
select pg_temp.patch('public.quote_resolve_production_partial_payment_cashier(uuid,text,timestamptz)',
  $s$  if v_order.quote_id is distinct from v_actor and not public.current_profile_is_admin() then$s$,
  $s$  if v_order.quote_id is distinct from v_actor then$s$);
select pg_temp.patch('public.quote_resolve_production_partial_payment_cashier(uuid,text,timestamptz)',
  $s$p.id = v_actor and p.role in ('quote', 'semi_admin', 'admin')$s$,
  $s$p.id = v_actor and p.role in ('quote', 'semi_admin')$s$);
select pg_temp.patch('private.can_collect_invoice(uuid)',
  $s$    when 'quote' then true
    when 'admin' then true$s$,
  $s$    when 'quote' then true$s$);
select pg_temp.patch('public.recalculate_order_production_status(uuid)',
  $s$    case when bool_or(production_area_code is not null) then count(*) else 0 end,
$s$,
  $s$    count(*) filter (where production_area_code is not null),
$s$);
select pg_temp.patch('public.reconcile_active_production_file_owner()',
  $s$  if new.production_area_code is null or v_order_status not in ('in_Production', 'in_Termination', 'in_Completed') then$s$,
  $s$  if v_order_status not in ('in_Production', 'in_Termination', 'in_Completed') then$s$);
select pg_temp.patch('public.attach_express_file(uuid,integer,uuid)',
  $s$not private.works_for(v_order.designer_id)$s$,
  $s$v_order.designer_id is distinct from auth.uid()$s$);
select pg_temp.patch('public.designer_remove_unattached_order_file(uuid,uuid)',
  $s$  if v_order.id is null or not private.works_for(v_order.designer_id)
     or (v_order.status <> 'in_Design' and not public.current_profile_is_admin())$s$,
  $s$  if not found or v_order.designer_id is distinct from v_actor
     or v_order.status <> 'in_Design'$s$);
select pg_temp.patch('public.designer_remove_unattached_order_file(uuid,uuid)',
  $s$p.role in ('designer', 'semi_admin', 'admin')$s$,
  $s$p.role in ('designer', 'semi_admin')$s$);
select pg_temp.patch('public.designer_configure_order_file(uuid,uuid,text,text,text,uuid,text)',
  $s$  if v_order.id is null or not private.works_for(v_order.designer_id)$s$,
  $s$  if not found or v_order.designer_id is distinct from v_actor$s$);
select pg_temp.patch('public.designer_configure_order_file(uuid,uuid,text,text,text,uuid,text)',
  $s$p.role in ('designer', 'semi_admin', 'admin')$s$,
  $s$p.role in ('designer', 'semi_admin')$s$);
select pg_temp.patch('public.designer_mutate_order_file(uuid,text,uuid,uuid,text,text,uuid,text)',
  $s$  v_closed := v_order.status in ('in_Completed', 'in_Delivered', 'cancelled');
  if v_closed and public.current_profile_is_admin() then
    raise exception 'La orden ya está en Entrega: regrésala a Producción para cambiar sus archivos.';
  end if;
$s$,
  $s$  v_closed := v_order.status in ('in_Completed', 'in_Delivered', 'cancelled');
$s$);
select pg_temp.patch('public.designer_mutate_order_file(uuid,text,uuid,uuid,text,text,uuid,text)',
  $s$  if v_order.id is null or not private.works_for(v_order.designer_id)$s$,
  $s$  if not found or v_order.designer_id is distinct from v_actor$s$);
select pg_temp.patch('public.designer_mutate_order_file(uuid,text,uuid,uuid,text,text,uuid,text)',
  $s$p.role in ('designer', 'semi_admin', 'admin')$s$,
  $s$p.role in ('designer', 'semi_admin')$s$);
select pg_temp.patch('public.get_order_invoice_timeline(uuid)',
  $s$e.event_type in ('invoice_sent', 'invoice_corrected', $s$,
  $s$e.event_type in ('invoice_sent', $s$);
select pg_temp.patch('public.get_order_invoice_timeline(uuid)',
  $s$        when 'invoice_corrected' then 'Factura ' || (e.changes->>'invoice_number') || ' corregida por Administración'
        when 'invoice_returned' then$s$,
  $s$        when 'invoice_returned' then$s$);
select pg_temp.patch('public.get_order_participation_timeline(uuid)',
  $s$          'detail', v_changes ->> 'reason_detail',
          'admin_action', v_changes ->> 'action',
          'fields', (select coalesce(jsonb_agg(private.change_label(change)), '[]'::jsonb) from jsonb_array_elements(v_changes -> 'changed_fields') change
            where change ->> 'field' not in ('status', 'payment', 'invoice_number', 'assignment', 'seller_id', 'workflow_note'))
$s$,
  $s$          'detail', v_changes ->> 'reason_detail'
$s$);
select pg_temp.patch('public.save_order_invoice(uuid,jsonb,integer,boolean)',
  $s$    'order_assigned', case when v_correction then 'Factura corregida' else 'Nueva factura por cobrar' end,
    'Factura ' || v_invoice.code || ' de ' || coalesce(nullif(v_invoice.client_name, ''), 'cliente')
      || case when v_correction then ': Administración la cambió.' else '.' end,$s$,
  $s$    'order_assigned', 'Nueva factura por cobrar',
    'Factura ' || v_invoice.code || ' de ' || coalesce(nullif(v_invoice.client_name, ''), 'cliente') || '.',$s$);
select pg_temp.patch('public.save_order_invoice(uuid,jsonb,integer,boolean)',
  $s$  insert into public.order_events(order_id, actor_id, event_type, changes)
  values (p_order_id, v_actor, case when v_correction then 'invoice_corrected' else 'invoice_sent' end,
    jsonb_build_object('invoice_id', v_invoice.id, 'invoice_number', v_invoice.code))
  returning id into v_event;
  if v_correction then
    perform private.tell_admin_change(v_event, v_order, v_order, jsonb_build_array(jsonb_build_object('field', 'invoice', 'label', 'Factura',
      'old_value', 'RD$ ' || to_char(v_old_total, 'FM999,999,999,990.00'), 'new_value', 'RD$ ' || to_char(v_invoice.total, 'FM999,999,999,990.00'))));
  end if;$s$,
  $s$  perform private.log_invoice_event(p_order_id, 'invoice_sent',
    jsonb_build_object('invoice_id', v_invoice.id, 'invoice_number', v_invoice.code));$s$);
select pg_temp.patch('public.save_order_invoice(uuid,jsonb,integer,boolean)',
  $s$status = 'in_Quote', quote_id = case when v_correction then quote_id end, invoice_number$s$,
  $s$status = 'in_Quote', quote_id = null, invoice_number$s$);
select pg_temp.patch('public.save_order_invoice(uuid,jsonb,integer,boolean)',
  $s$    owner_id = coalesce(private.invoice_order_owner(v_order), v_actor),$s$,
  $s$    owner_id = v_actor,$s$);
select pg_temp.patch('public.save_order_invoice(uuid,jsonb,integer,boolean)',
  $s$    values (p_order_id, coalesce(private.invoice_order_owner(v_order), v_actor), v_actor) returning * into v_invoice;$s$,
  $s$    values (p_order_id, v_actor, v_actor) returning * into v_invoice;$s$);
select pg_temp.patch('public.save_order_invoice(uuid,jsonb,integer,boolean)',
  $s$    if v_invoice.status not in ('draft', 'returned') and not (v_correction and v_invoice.status = 'sent') then
      raise exception 'La factura ya está en Caja.';
    end if;
    v_old_total := v_invoice.total;$s$,
  $s$    if v_invoice.status not in ('draft', 'returned') then raise exception 'La factura ya está en Caja.'; end if;$s$);
select pg_temp.patch('public.save_order_invoice(uuid,jsonb,integer,boolean)',
  $s$  -- Administración can correct the one Caja has not collected, without returning it.
  v_correction := v_role = 'admin' and p_send and v_order.status = 'in_Quote';
  if v_order.id is null or not private.works_for(private.invoice_order_owner(v_order))
     or not private.invoice_order_is_open(v_order)
     or not (v_order.status = 'in_Design' or v_correction
       or (v_order.status = 'Pending' and v_order.order_design_type = 'EXTERNAL_DESING')) then$s$,
  $s$  if not found or private.invoice_order_owner(v_order) is distinct from v_actor
     or not private.invoice_order_is_open(v_order)
     or not (v_order.status = 'in_Design'
       or (v_order.status = 'Pending' and v_order.order_design_type = 'EXTERNAL_DESING')) then$s$);
select pg_temp.patch('public.save_order_invoice(uuid,jsonb,integer,boolean)',
  $s$  v_receipt uuid;
  v_correction boolean;
  v_old_total numeric;
  v_event uuid;
begin
  if v_role is null or v_role not in ('designer', 'seller', 'semi_admin', 'admin') then$s$,
  $s$  v_receipt uuid;
begin
  if v_role is null or v_role not in ('designer', 'seller', 'semi_admin') then$s$);
select pg_temp.patch('public.record_admin_intervention(public.orders,public.orders,text,text,text,timestamptz,jsonb)',
  $s$    and coalesce(metadata->>'event_kind', '') <> 'admin_intervention_notice';
  perform private.tell_admin_change(v_event_id, p_old, p_new);
$s$,
  $s$    and coalesce(metadata->>'event_kind', '') <> 'admin_intervention_notice';
$s$);
select pg_temp.patch('public.admin_order_edit_value(public.orders,text)',
  $s$    when p_field = 'delivery_date' then p_order.delivery_date::text
    when p_field = 'order_type' then case when p_order.order_type = 'orden 911' then '911' else 'Normal' end$s$,
  $s$    when p_field = 'delivery_date' then p_order.delivery_date::text$s$);
select pg_temp.patch('public.order_business_changed_fields(public.orders,public.orders)',
  $s$  if old_row.order_type is distinct from new_row.order_type then fields := fields || jsonb_build_array(jsonb_build_object('field', 'order_type', 'label', 'Prioridad')); end if;
  if old_row.order_file_url is distinct from new_row.order_file_url then$s$,
  $s$  if old_row.order_file_url is distinct from new_row.order_file_url then$s$);
select pg_temp.patch('public.admin_manage_order_legacy(uuid,text,text,text,timestamptz,uuid,jsonb)',
  $s$where p.id = p_target_user_id and (p.role = 'seller' or p.id = actor_id)$s$,
  $s$where p.id = p_target_user_id and p.role = 'seller'$s$);
select pg_temp.patch('public.admin_manage_order_legacy(uuid,text,text,text,timestamptz,uuid,jsonb)',
  $s$where p.id = p_target_user_id and (p.role = 'quote' or p.id = actor_id)$s$,
  $s$where p.id = p_target_user_id and p.role = 'quote'$s$, 2);
select pg_temp.patch('public.admin_manage_order_legacy(uuid,text,text,text,timestamptz,uuid,jsonb)',
  $s$where p.id = p_target_user_id and (p.role = 'designer' or p.id = actor_id)$s$,
  $s$where p.id = p_target_user_id and p.role = 'designer'$s$, 2);

-- As they were before.
CREATE OR REPLACE FUNCTION public.create_order_event_reviews(p_order_event_id uuid, p_order_id uuid, p_user_ids uuid[], p_label text, p_source_module text, p_event_key text, p_changed_fields jsonb DEFAULT '[]'::jsonb, p_summary text DEFAULT NULL::text, p_metadata jsonb DEFAULT '{}'::jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  affected_count integer := 0;
begin
  with recipients as (
    select distinct recipient_id as user_id
    from unnest(coalesce(p_user_ids, array[]::uuid[])) as recipient_id
    where recipient_id is not null
  )
  insert into public.order_event_reviews as review (
    order_event_id,
    order_id,
    user_id,
    label,
    source_module,
    event_key,
    changed_fields,
    summary,
    metadata
  )
  select
    p_order_event_id,
    p_order_id,
    recipients.user_id,
    p_label,
    p_source_module,
    p_event_key,
    coalesce(p_changed_fields, '[]'::jsonb),
    p_summary,
    coalesce(p_metadata, '{}'::jsonb)
  from recipients
  on conflict (order_event_id, user_id) do update
    set label = excluded.label,
        changed_fields = coalesce(review.changed_fields, '[]'::jsonb)
          || coalesce(excluded.changed_fields, '[]'::jsonb),
        summary = excluded.summary,
        metadata = coalesce(review.metadata, '{}'::jsonb)
          || coalesce(excluded.metadata, '{}'::jsonb);

  get diagnostics affected_count = row_count;
  return affected_count;
end;
$function$;

CREATE OR REPLACE FUNCTION public.validate_order_assignment_roles()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if new.designer_id is not null and not exists (
    select 1 from public.profiles p
    where p.id = new.designer_id
      and p.role in ('designer', 'semi_admin')
      and coalesce(p.employment_status, true) = true
      and p.deleted_at is null
  ) then
    raise exception 'designer_id must reference an active designer or semi-admin profile';
  end if;

  if new.quote_id is not null and not exists (
    select 1 from public.profiles p
    where p.id = new.quote_id
      and (
        p.role in ('quote', 'semi_admin')
        or (
          p.role = 'admin'
          and new.quote_id = auth.uid()
          and new.updated_by = auth.uid()
          and current_setting('app.neonprint_order_command', true) = 'on'
          and current_setting('app.admin_intervention_context', true) = 'route_quote'
        )
      )
      and coalesce(p.employment_status, true) = true
      and p.deleted_at is null
  ) then
    raise exception 'quote_id must reference an active quote, semi-admin, or the acting administrator profile';
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_order_edit_area_for_field(p_field text, p_new_status text)
 RETURNS text
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select case
    when p_field = 'payment' then 'quote'
    when p_field in ('files', 'order_file_url', 'preview_image', 'reference_images') then 'design'
    when p_field = 'termination_type' then 'sales'
    when p_field = 'delivery_date' then 'delivery'
    when p_field = 'assignment' then 'assignment'
    when p_field = 'status' and p_new_status in ('in_Quote') then 'quote'
    when p_field = 'status' and p_new_status in ('in_Design') then 'design'
    when p_field = 'status' and p_new_status in ('in_Production', 'in_Termination') then 'production'
    when p_field = 'status' and p_new_status in ('in_Delivered', 'in_Completed') then 'delivery'
    else 'sales'
  end
$function$;

CREATE OR REPLACE FUNCTION public.admin_order_edit_notice_message(p_order_label text, p_label text, p_field text, p_old_value text, p_new_value text)
 RETURNS text
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
begin
  if p_field = 'payment' then
    return 'El administrador cambio el estado de pago de la orden #' || p_order_label
      || case
        when p_old_value is not null and p_new_value is not null and p_old_value is distinct from p_new_value
          then ' de "' || p_old_value || '" a "' || p_new_value || '".'
        else '.'
      end;
  end if;

  if p_field = 'files' then
    return 'El administrador modifico archivos de la orden #' || p_order_label || '.';
  end if;

  if p_field in ('order_file_url', 'preview_image', 'reference_images') then
    return 'El administrador modifico ' || lower(coalesce(p_label, 'archivos')) || ' de la orden #' || p_order_label || '.';
  end if;

  return 'El administrador modifico ' || coalesce(p_label, 'informacion') || ' en la orden #' || p_order_label
    || case
      when p_old_value is not null and p_new_value is not null and p_old_value is distinct from p_new_value
        then ' de "' || p_old_value || '" a "' || p_new_value || '".'
      else '.'
    end;
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_order_edit_notice_recipients(p_area text, p_order orders, p_actor_id uuid)
 RETURNS uuid[]
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
declare
  base_recipients uuid[] := array[p_order.seller_id, p_order.created_by, p_order.designer_id]
    || public.admin_order_edit_production_recipients(p_order);
  recipients uuid[] := array[]::uuid[];
begin
  if p_area = 'quote' then
    recipients := base_recipients
      || public.order_cashier_quote_recipients(p_order);
  elsif p_area = 'design' then
    recipients := base_recipients || public.get_role_user_ids('designer');
  elsif p_area = 'production' then
    recipients := base_recipients
      || public.admin_order_edit_production_recipients(p_order);
  elsif p_area = 'delivery' then
    recipients := base_recipients
      || array[p_order.delivery_id]
      || public.get_role_user_ids('delivery');
  elsif p_area = 'assignment' then
    recipients := base_recipients || array[
      p_order.quote_id,
      p_order.delivery_id
    ];
  else
    recipients := base_recipients;
  end if;

  select coalesce(array_agg(distinct recipient_id), array[]::uuid[])
    into recipients
  from unnest(coalesce(recipients, array[]::uuid[])) as recipient_id
  where recipient_id is not null
    and recipient_id is distinct from p_actor_id;

  return recipients;
end;
$function$;

CREATE OR REPLACE FUNCTION public.notify_admin_order_edit_area_alerts(old_row orders, new_row orders, p_order_event_id uuid, p_actor_id uuid, p_actor_role text, p_changed_fields jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  change_item jsonb;
  review_change jsonb;
  field_name text;
  field_label text;
  area_name text;
  old_value text;
  new_value text;
  recipients uuid[];
  order_label text := coalesce(new_row.order_code::text, left(new_row.id::text, 8));
  notice_message text;
begin
  if jsonb_typeof(coalesce(p_changed_fields, '[]'::jsonb)) <> 'array' then
    return;
  end if;

  for change_item in
    select value from jsonb_array_elements(p_changed_fields)
  loop
    field_name := change_item->>'field';
    field_label := change_item->>'label';
    area_name := public.admin_order_edit_area_for_field(field_name, new_row.status);
    recipients := public.admin_order_edit_notice_recipients(area_name, new_row, p_actor_id);

    -- Caja/Cotizador is the assigned quote user. Client changes join the
    -- existing payment flow without broadcasting to the entire role.
    if field_name = 'client' then
      select coalesce(array_agg(distinct recipient_id), array[]::uuid[])
        into recipients
      from unnest(
        coalesce(recipients, array[]::uuid[])
        || public.order_cashier_quote_recipients(new_row)
      ) as recipient_id
      where recipient_id is not null
        and recipient_id is distinct from p_actor_id;
    end if;

    if coalesce(array_length(recipients, 1), 0) = 0 then
      continue;
    end if;

    old_value := public.admin_order_edit_value(old_row, field_name);
    new_value := public.admin_order_edit_value(new_row, field_name);
    review_change := change_item || jsonb_build_object(
      'old_value', old_value,
      'new_value', new_value,
      'area', area_name
    );

    perform public.create_order_event_reviews(
      p_order_event_id,
      new_row.id,
      recipients,
      'Editada por Admin',
      'admin',
      'admin_edited_order',
      jsonb_build_array(review_change),
      'La orden fue modificada por administracion.',
      jsonb_build_object(
        'actor_id', p_actor_id,
        'actor_role', p_actor_role,
        'changed_at', now()
      )
    );

    notice_message := public.admin_order_edit_notice_message(
      order_label,
      field_label,
      field_name,
      old_value,
      new_value
    );

    perform public.notify_many(
      recipients,
      'order_updated',
      case
        when field_name = 'payment' then 'Pago editado por admin'
        when field_name in ('files', 'order_file_url', 'preview_image', 'reference_images') then 'Archivos editados por admin'
        else 'Aviso de orden editada'
      end,
      notice_message,
      new_row.id,
      jsonb_build_object(
        'event_kind', 'admin_order_edit_area_notice',
        'event_id', p_order_event_id,
        'source_module', 'admin',
        'actor_id', p_actor_id,
        'actor_role', p_actor_role,
        'area', area_name,
        'order_id', new_row.id,
        'order_code', order_label,
        'field', field_name,
        'label', field_label,
        'old_value', old_value,
        'new_value', new_value,
        'changed_at', now(),
        'deep_link', '/dashboard?order=' || new_row.id::text,
        'changed_fields', jsonb_build_array(review_change)
      )
    );
  end loop;
end;
$function$;

CREATE OR REPLACE FUNCTION public.handle_admin_order_edit_review()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor_id uuid := auth.uid();
  actor_role text := public.current_profile_role();
  changed_fields jsonb := public.order_business_changed_fields(old, new);
  event_id uuid;
  source_module text := public.order_event_source_module(actor_role);
begin
  if tg_op <> 'UPDATE' or coalesce(actor_role, '') <> 'admin' then return new; end if;
  if nullif(current_setting('app.admin_intervention_context', true), '') is not null then return new; end if;
  if jsonb_array_length(changed_fields) = 0 then return new; end if;

  insert into public.order_events (
    order_id, actor_id, event_type, old_status, new_status,
    old_payment_status, new_payment_status, changes
  ) values (
    new.id, actor_id, 'admin_edited_order', old.status, new.status,
    old.payment_status, new.payment_status,
    jsonb_build_object(
      'source_module', source_module,
      'changed_fields', changed_fields,
      'old', to_jsonb(old),
      'new', to_jsonb(new)
    )
  ) returning id into event_id;

  perform public.notify_admin_order_edit_area_alerts(
    old, new, event_id, actor_id, actor_role, changed_fields
  );
  return new;
end;
$function$;

revoke all on function public.admin_order_edit_area_for_field(text, text), public.admin_order_edit_notice_message(text, text, text, text, text),
  public.admin_order_edit_notice_recipients(text, public.orders, uuid),
  public.notify_admin_order_edit_area_alerts(public.orders, public.orders, uuid, uuid, text, jsonb) from public, anon, authenticated;
revoke all on function public.create_order_event_reviews(uuid, uuid, uuid[], text, text, text, jsonb, text, jsonb) from public, anon, authenticated;
grant execute on function public.create_order_event_reviews(uuid, uuid, uuid[], text, text, text, jsonb, text, jsonb) to service_role;
grant execute on function public.admin_order_edit_area_for_field(text, text), public.admin_order_edit_notice_message(text, text, text, text, text),
  public.admin_order_edit_notice_recipients(text, public.orders, uuid),
  public.notify_admin_order_edit_area_alerts(public.orders, public.orders, uuid, uuid, text, jsonb) to service_role;
drop function private.tell_admin_change(uuid, public.orders, public.orders, jsonb);
drop function private.order_file_names(uuid, text, text);
drop function private.order_holders(public.orders);
drop function private.order_lacks_invoice(public.orders);
drop function private.change_label(jsonb);
drop function private.works_for(uuid);

commit;

-- Administración works any order with the role of its stage, whoever has it (docs/adr/0015). What changes is WHO may take each
-- step, never what the step asks for: the invoice, the billing code, the payment and the area of each file are still required.
-- Reverse: supabase/rollback/20261226220000_admin_any_order.sql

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

-- ---------------------------------------------------------------------------------------------------------------------------
-- Who may work an order
-- ---------------------------------------------------------------------------------------------------------------------------

-- The person who has the work, or an active admin in their place.
create function private.works_for(p_holder uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(p_holder = auth.uid(), false) or public.current_profile_is_admin();
$$;

-- An order cannot be in Caja without the invoice it is collected with.
create function private.order_lacks_invoice(p_order public.orders) returns boolean language sql stable security definer set search_path = '' as $$
  select public.invoice_flow_enabled() and p_order.payment_status = 'Pending_Payment' and not exists (
    select 1 from public.order_invoices i where i.order_id = p_order.id and i.status in ('sent', 'partial', 'paid', 'credit'));
$$;

-- An admin can be the one who carries an order in Ventas, Diseño or Caja.
create or replace function public.validate_order_assignment_roles() returns trigger language plpgsql security definer set search_path = 'public' as $$
begin
  if new.designer_id is not null and not exists (
    select 1 from public.profiles p where p.id = new.designer_id and p.role in ('designer', 'semi_admin', 'admin')
      and coalesce(p.employment_status, true) and p.deleted_at is null
  ) then
    raise exception 'designer_id must reference an active designer, semi-admin or administrator profile';
  end if;
  if new.quote_id is not null and not exists (
    select 1 from public.profiles p where p.id = new.quote_id and p.role in ('quote', 'semi_admin', 'admin')
      and coalesce(p.employment_status, true) and p.deleted_at is null
  ) then
    raise exception 'quote_id must reference an active quote, semi-admin or administrator profile';
  end if;
  return new;
end $$;

select pg_temp.patch('public.admin_manage_order_legacy(uuid,text,text,text,timestamptz,uuid,jsonb)',
  $s$where p.id = p_target_user_id and p.role = 'designer'$s$, $s$where p.id = p_target_user_id and (p.role = 'designer' or p.id = actor_id)$s$, 2);
select pg_temp.patch('public.admin_manage_order_legacy(uuid,text,text,text,timestamptz,uuid,jsonb)',
  $s$where p.id = p_target_user_id and p.role = 'quote'$s$, $s$where p.id = p_target_user_id and (p.role = 'quote' or p.id = actor_id)$s$, 2);
select pg_temp.patch('public.admin_manage_order_legacy(uuid,text,text,text,timestamptz,uuid,jsonb)',
  $s$where p.id = p_target_user_id and p.role = 'seller'$s$, $s$where p.id = p_target_user_id and (p.role = 'seller' or p.id = actor_id)$s$);

-- ---------------------------------------------------------------------------------------------------------------------------
-- What an employee sees when Administración changes their order: one review for each save, with what was there before
-- ---------------------------------------------------------------------------------------------------------------------------

select pg_temp.patch('public.order_business_changed_fields(public.orders,public.orders)',
  $s$  if old_row.order_file_url is distinct from new_row.order_file_url then$s$,
  $s$  if old_row.order_type is distinct from new_row.order_type then fields := fields || jsonb_build_array(jsonb_build_object('field', 'order_type', 'label', 'Prioridad')); end if;
  if old_row.order_file_url is distinct from new_row.order_file_url then$s$);
select pg_temp.patch('public.admin_order_edit_value(public.orders,text)',
  $s$    when p_field = 'delivery_date' then p_order.delivery_date::text$s$,
  $s$    when p_field = 'delivery_date' then p_order.delivery_date::text
    when p_field = 'order_type' then case when p_order.order_type = 'orden 911' then '911' else 'Normal' end$s$);

-- Who has the next step of an order.
create function private.order_holders(p_order public.orders) returns uuid[] language sql stable security definer set search_path = '' as $$
  select case
    when p_order.status = 'Pending' then array[coalesce(p_order.seller_id, p_order.created_by)]
    when p_order.status = 'in_Design' then array[p_order.designer_id]
    -- Once it is collected, whoever made the invoice sends it to Producción.
    when p_order.status = 'in_Quote' then array[p_order.quote_id,
      case when p_order.payment_status <> 'Pending_Payment' then private.invoice_order_owner(p_order) end]
    when p_order.status in ('in_Production', 'in_Termination') then public.admin_order_edit_production_recipients(p_order)
    when p_order.status in ('in_Completed', 'in_Delivered') then array[p_order.delivery_id]
    else '{}'::uuid[] end;
$$;

-- The names of the files in `p_urls` that are not in `p_others`.
create function private.order_file_names(p_order_id uuid, p_urls text, p_others text) returns text
language sql stable security definer set search_path = '' as $$
  select string_agg(coalesce(f.original_filename, regexp_replace(split_part(own.url, '?', 1), '^.*/', '')), ', ')
  from public._production_file_urls_from_legacy(p_urls) own(url)
  left join public.order_files f on f.order_id = p_order_id
    and own.url in ('r2://' || f.bucket || '/' || f.object_key, 'supabase://' || f.bucket || '/' || f.object_key)
  where own.url not in (select other.url from public._production_file_urls_from_legacy(p_others) other(url));
$$;

-- What each change is called in the pages.
create function private.change_label(p_change jsonb) returns text language sql immutable set search_path = '' as $$
  select case p_change->>'field' when 'description' then 'Trabajo' when 'preview_image' then 'Voucher'
    when 'order_file_url' then 'Archivos' else p_change->>'label' end
$$;

-- Whoever has the order hears of every change; whoever wrote a datum, of that one. `p_extra` adds what is not in the order.
create function private.tell_admin_change(p_event_id uuid, p_old public.orders, p_new public.orders, p_extra jsonb default '[]')
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_stages constant text[] := array['Pending', 'in_Design', 'in_Quote', 'in_Production', 'in_Termination', 'in_Completed', 'in_Delivered'];
  v_maker uuid := coalesce(private.invoice_order_owner(p_new), p_new.designer_id);
  v_holders uuid[] := private.order_holders(p_old);
  v_fields jsonb;
  v_work text;
  v_person record;
begin
  select coalesce(jsonb_agg(change || jsonb_build_object('label', private.change_label(change)) || case change->>'field'
    when 'order_file_url' then jsonb_build_object(
      'old_value', private.order_file_names(p_new.id, p_old.order_file_url, p_new.order_file_url),
      'new_value', private.order_file_names(p_new.id, p_new.order_file_url, p_old.order_file_url))
    when 'preview_image' then jsonb_build_object('old_value', null,
      'new_value', case when p_old.preview_image is null then 'Se agregó la imagen' else 'Se cambió la imagen' end)
    else jsonb_build_object('old_value', public.admin_order_edit_value(p_old, change->>'field'),
      'new_value', public.admin_order_edit_value(p_new, change->>'field')) end), '[]'::jsonb) || coalesce(p_extra, '[]'::jsonb)
  into v_fields
  from jsonb_array_elements(public.order_business_changed_fields(p_old, p_new)) change
  where change->>'field' not in ('assignment', 'workflow_note', 'seller_id')
    -- An order takes the number of its invoice when it goes to Caja and when it is collected.
    and (change->>'field' <> 'invoice_number' or (p_old.status = p_new.status and p_old.payment_status = p_new.payment_status));
  if v_fields = '[]'::jsonb then return; end if;

  -- Sent forward, whoever receives it sees a new order; sent back, that it returned.
  if coalesce(array_position(v_stages, p_new.status) <= array_position(v_stages, p_old.status), true) then
    v_holders := v_holders || private.order_holders(p_new);
  end if;

  for v_person in
    select told.id, jsonb_agg(told.change order by told.position) as changes
    from (
      select holder as id, change, position from unnest(v_holders) holder, jsonb_array_elements(v_fields) with ordinality item(change, position)
      -- Whoever made the invoice already hears that it was collected.
      where change->>'field' <> 'payment' or holder is distinct from v_maker
      union
      select case
        when change->>'field' in ('client', 'delivery_date', 'order_type', 'reference_images') then coalesce(p_new.seller_id, p_new.created_by)
        when change->>'field' in ('invoice_number', 'payment') then p_new.quote_id
        when change->>'field' <> 'status' then v_maker end, change, position
      from jsonb_array_elements(v_fields) with ordinality item(change, position)
    ) told join public.profiles p on p.id = told.id
    where p.id is distinct from v_actor and p.role <> 'admin' and coalesce(p.employment_status, true) and p.deleted_at is null
      -- Being given the order, or losing it, is said apart.
      and not exists (select 1 from public.order_event_reviews r
        where r.order_event_id = p_event_id and r.user_id = p.id and r.metadata->>'template_key' like 'assignment%')
    group by told.id
  loop
    insert into public.order_event_reviews as review (order_event_id, order_id, user_id, label, source_module, event_key, changed_fields, summary, metadata)
    values (p_event_id, p_new.id, v_person.id, 'Cambió Administración', 'admin', 'admin_edited_order', v_person.changes,
      'Administración cambió esta orden.', jsonb_build_object('actor_id', v_actor, 'actor_role', 'admin', 'changed_at', now()))
    on conflict (order_event_id, user_id) do update set label = excluded.label, event_key = excluded.event_key,
      changed_fields = excluded.changed_fields, summary = excluded.summary, metadata = review.metadata || excluded.metadata;
    -- The stage and the payment already have their own notice.
    select string_agg(lower(change->>'label'), ', ') into v_work from jsonb_array_elements(v_person.changes) change
    where change->>'field' not in ('status', 'payment', 'invoice_number');
    if v_work is not null and not exists (
      select 1 from public.notifications n where n.user_id = v_person.id and n.order_id = p_new.id and not n.is_read and n.deleted_at is null
        and n.metadata->>'event_kind' = 'admin_order_edit_area_notice' and n.created_at > now() - interval '10 minutes'
    ) then
      perform public.notify_many(array[v_person.id], 'order_updated', 'Cambió Administración',
        'Orden de ' || coalesce(nullif(p_new.client_name, ''), 'cliente') || ': ' || v_work || '.', p_new.id,
        jsonb_build_object('event_kind', 'admin_order_edit_area_notice', 'event_id', p_event_id, 'source_module', 'admin',
          'actor_id', v_actor, 'actor_role', 'admin', 'order_id', p_new.id, 'changed_fields', v_person.changes,
          'deep_link', '/dashboard?order=' || p_new.id::text));
    end if;
  end loop;
end $$;

create or replace function public.handle_admin_order_edit_review() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_event_id uuid;
  v_fields jsonb;
begin
  -- An administrative command writes its own event.
  if coalesce(public.current_profile_role(), '') <> 'admin' or nullif(current_setting('app.admin_intervention_context', true), '') is not null then
    return new;
  end if;
  v_fields := public.order_business_changed_fields(old, new);
  if jsonb_array_length(v_fields) = 0 then return new; end if;
  insert into public.order_events(order_id, actor_id, event_type, old_status, new_status, old_payment_status, new_payment_status, changes)
  values (new.id, auth.uid(), 'admin_edited_order', old.status, new.status, old.payment_status, new.payment_status,
    jsonb_build_object('source_module', 'admin', 'changed_fields', v_fields, 'old', to_jsonb(old), 'new', to_jsonb(new)))
  returning id into v_event_id;
  -- What Entrega returns has its own notice, with the reason of each file.
  if current_setting('app.neonprint_order_command', true) is distinct from 'delivery_rework' then
    perform private.tell_admin_change(v_event_id, old, new);
  end if;
  return new;
end $$;

select pg_temp.patch('public.record_admin_intervention(public.orders,public.orders,text,text,text,timestamptz,jsonb)',
  $s$    and coalesce(metadata->>'event_kind', '') <> 'admin_intervention_notice';
$s$,
  $s$    and coalesce(metadata->>'event_kind', '') <> 'admin_intervention_notice';
  perform private.tell_admin_change(v_event_id, p_old, p_new);
$s$);

-- It told each change apart, and all of Diseño of the changes of one designer.
drop function public.notify_admin_order_edit_area_alerts(public.orders, public.orders, uuid, uuid, text, jsonb);
drop function public.create_order_event_reviews(uuid, uuid, uuid[], text, text, text, jsonb, text, jsonb);
drop function public.admin_order_edit_notice_recipients(text, public.orders, uuid);
drop function public.admin_order_edit_notice_message(text, text, text, text, text);
drop function public.admin_order_edit_area_for_field(text, text);

-- ---------------------------------------------------------------------------------------------------------------------------
-- Diseño and Ventas: the invoice and the files
-- ---------------------------------------------------------------------------------------------------------------------------

select pg_temp.patch('public.save_order_invoice(uuid,jsonb,integer,boolean)',
  $s$  v_receipt uuid;
begin
  if v_role is null or v_role not in ('designer', 'seller', 'semi_admin') then$s$,
  $s$  v_receipt uuid;
  v_correction boolean;
  v_old_total numeric;
  v_event uuid;
begin
  if v_role is null or v_role not in ('designer', 'seller', 'semi_admin', 'admin') then$s$);
select pg_temp.patch('public.save_order_invoice(uuid,jsonb,integer,boolean)',
  $s$  if not found or private.invoice_order_owner(v_order) is distinct from v_actor
     or not private.invoice_order_is_open(v_order)
     or not (v_order.status = 'in_Design'
       or (v_order.status = 'Pending' and v_order.order_design_type = 'EXTERNAL_DESING')) then$s$,
  $s$  -- Administración can correct the one Caja has not collected, without returning it.
  v_correction := v_role = 'admin' and p_send and v_order.status = 'in_Quote';
  if v_order.id is null or not private.works_for(private.invoice_order_owner(v_order))
     or not private.invoice_order_is_open(v_order)
     or not (v_order.status = 'in_Design' or v_correction
       or (v_order.status = 'Pending' and v_order.order_design_type = 'EXTERNAL_DESING')) then$s$);
select pg_temp.patch('public.save_order_invoice(uuid,jsonb,integer,boolean)',
  $s$    if v_invoice.status not in ('draft', 'returned') then raise exception 'La factura ya está en Caja.'; end if;$s$,
  $s$    if v_invoice.status not in ('draft', 'returned') and not (v_correction and v_invoice.status = 'sent') then
      raise exception 'La factura ya está en Caja.';
    end if;
    v_old_total := v_invoice.total;$s$);
select pg_temp.patch('public.save_order_invoice(uuid,jsonb,integer,boolean)',
  $s$    values (p_order_id, v_actor, v_actor) returning * into v_invoice;$s$,
  $s$    values (p_order_id, coalesce(private.invoice_order_owner(v_order), v_actor), v_actor) returning * into v_invoice;$s$);
select pg_temp.patch('public.save_order_invoice(uuid,jsonb,integer,boolean)',
  $s$    owner_id = v_actor,$s$, $s$    owner_id = coalesce(private.invoice_order_owner(v_order), v_actor),$s$);
select pg_temp.patch('public.save_order_invoice(uuid,jsonb,integer,boolean)',
  $s$status = 'in_Quote', quote_id = null, invoice_number$s$,
  $s$status = 'in_Quote', quote_id = case when v_correction then quote_id end, invoice_number$s$);
select pg_temp.patch('public.save_order_invoice(uuid,jsonb,integer,boolean)',
  $s$  perform private.log_invoice_event(p_order_id, 'invoice_sent',
    jsonb_build_object('invoice_id', v_invoice.id, 'invoice_number', v_invoice.code));$s$,
  $s$  insert into public.order_events(order_id, actor_id, event_type, changes)
  values (p_order_id, v_actor, case when v_correction then 'invoice_corrected' else 'invoice_sent' end,
    jsonb_build_object('invoice_id', v_invoice.id, 'invoice_number', v_invoice.code))
  returning id into v_event;
  if v_correction then
    perform private.tell_admin_change(v_event, v_order, v_order, jsonb_build_array(jsonb_build_object('field', 'invoice', 'label', 'Factura',
      'old_value', 'RD$ ' || to_char(v_old_total, 'FM999,999,999,990.00'), 'new_value', 'RD$ ' || to_char(v_invoice.total, 'FM999,999,999,990.00'))));
  end if;$s$);
select pg_temp.patch('public.save_order_invoice(uuid,jsonb,integer,boolean)',
  $s$    'order_assigned', 'Nueva factura por cobrar',
    'Factura ' || v_invoice.code || ' de ' || coalesce(nullif(v_invoice.client_name, ''), 'cliente') || '.',$s$,
  $s$    'order_assigned', case when v_correction then 'Factura corregida' else 'Nueva factura por cobrar' end,
    'Factura ' || v_invoice.code || ' de ' || coalesce(nullif(v_invoice.client_name, ''), 'cliente')
      || case when v_correction then ': Administración la cambió.' else '.' end,$s$);
-- What Administración changed, in the words of the pages instead of the name of the action.
select pg_temp.patch('public.get_order_participation_timeline(uuid)',
  $s$          'detail', v_changes ->> 'reason_detail'
$s$,
  $s$          'detail', v_changes ->> 'reason_detail',
          'admin_action', v_changes ->> 'action',
          'fields', (select coalesce(jsonb_agg(private.change_label(change)), '[]'::jsonb) from jsonb_array_elements(v_changes -> 'changed_fields') change
            where change ->> 'field' not in ('status', 'payment', 'invoice_number', 'assignment', 'seller_id', 'workflow_note'))
$s$);
select pg_temp.patch('public.get_order_invoice_timeline(uuid)',
  $s$        when 'invoice_returned' then$s$,
  $s$        when 'invoice_corrected' then 'Factura ' || (e.changes->>'invoice_number') || ' corregida por Administración'
        when 'invoice_returned' then$s$);
select pg_temp.patch('public.get_order_invoice_timeline(uuid)',
  $s$e.event_type in ('invoice_sent', $s$, $s$e.event_type in ('invoice_sent', 'invoice_corrected', $s$);

select pg_temp.patch('public.designer_mutate_order_file(uuid,text,uuid,uuid,text,text,uuid,text)',
  $s$p.role in ('designer', 'semi_admin')$s$, $s$p.role in ('designer', 'semi_admin', 'admin')$s$);
select pg_temp.patch('public.designer_mutate_order_file(uuid,text,uuid,uuid,text,text,uuid,text)',
  $s$  if not found or v_order.designer_id is distinct from v_actor$s$, $s$  if v_order.id is null or not private.works_for(v_order.designer_id)$s$);
select pg_temp.patch('public.designer_mutate_order_file(uuid,text,uuid,uuid,text,text,uuid,text)',
  $s$  v_closed := v_order.status in ('in_Completed', 'in_Delivered', 'cancelled');
$s$,
  $s$  v_closed := v_order.status in ('in_Completed', 'in_Delivered', 'cancelled');
  if v_closed and public.current_profile_is_admin() then
    raise exception 'La orden ya está en Entrega: regrésala a Producción para cambiar sus archivos.';
  end if;
$s$);
select pg_temp.patch('public.designer_configure_order_file(uuid,uuid,text,text,text,uuid,text)',
  $s$p.role in ('designer', 'semi_admin')$s$, $s$p.role in ('designer', 'semi_admin', 'admin')$s$);
select pg_temp.patch('public.designer_configure_order_file(uuid,uuid,text,text,text,uuid,text)',
  $s$  if not found or v_order.designer_id is distinct from v_actor$s$, $s$  if v_order.id is null or not private.works_for(v_order.designer_id)$s$);
select pg_temp.patch('public.designer_remove_unattached_order_file(uuid,uuid)',
  $s$p.role in ('designer', 'semi_admin')$s$, $s$p.role in ('designer', 'semi_admin', 'admin')$s$);
select pg_temp.patch('public.designer_remove_unattached_order_file(uuid,uuid)',
  $s$  if not found or v_order.designer_id is distinct from v_actor
     or v_order.status <> 'in_Design'$s$,
  $s$  if v_order.id is null or not private.works_for(v_order.designer_id)
     or (v_order.status <> 'in_Design' and not public.current_profile_is_admin())$s$);
select pg_temp.patch('public.attach_express_file(uuid,integer,uuid)',
  $s$v_order.designer_id is distinct from auth.uid()$s$, $s$not private.works_for(v_order.designer_id)$s$);

-- A file waits for its area without anybody: it has nobody to look for yet. Until it has one, its order is not ready for Entrega.
select pg_temp.patch('public.reconcile_active_production_file_owner()',
  $s$  if v_order_status not in ('in_Production', 'in_Termination', 'in_Completed') then$s$,
  $s$  if new.production_area_code is null or v_order_status not in ('in_Production', 'in_Termination', 'in_Completed') then$s$);
select pg_temp.patch('public.recalculate_order_production_status(uuid)',
  $s$    count(*) filter (where production_area_code is not null),
$s$, $s$    case when bool_or(production_area_code is not null) then count(*) else 0 end,
$s$);

-- ---------------------------------------------------------------------------------------------------------------------------
-- Caja, Producción and Entrega
-- ---------------------------------------------------------------------------------------------------------------------------

select pg_temp.patch('private.can_collect_invoice(uuid)', $s$    when 'quote' then true$s$, $s$    when 'quote' then true
    when 'admin' then true$s$);

-- The rest of a partial payment, in the orders without an invoice.
select pg_temp.patch('public.quote_resolve_production_partial_payment_cashier(uuid,text,timestamptz)',
  $s$p.id = v_actor and p.role in ('quote', 'semi_admin')$s$,
  $s$p.id = v_actor and p.role in ('quote', 'semi_admin', 'admin')$s$);
select pg_temp.patch('public.quote_resolve_production_partial_payment_cashier(uuid,text,timestamptz)',
  $s$  if v_order.quote_id is distinct from v_actor then$s$,
  $s$  if v_order.quote_id is distinct from v_actor and not public.current_profile_is_admin() then$s$);

select pg_temp.patch('public.start_production_file(uuid,boolean)',
  $s$v_file.printer_id is null and v_file.production_area_code = public.my_production_room() then$s$,
  $s$v_file.printer_id is null and (v_file.production_area_code = public.my_production_room() or (public.current_profile_is_admin()
    and exists (select 1 from public.production_areas area where area.code = v_file.production_area_code and area.leader_id is not null))) then$s$);
-- The file stays with whoever has it: an admin only moves it.
select pg_temp.patch('public.start_production_file(uuid,boolean)',
  $s$assigned_to = case when p_started then v_uid else assigned_to end$s$,
  $s$assigned_to = case when p_started and not public.current_profile_is_admin() then v_uid else assigned_to end$s$);

select pg_temp.patch('public.update_production_file_status(uuid,text,uuid)',
  $s$  if v_area_code is null then raise exception 'Tu rol no pertenece a un área de Producción.'; end if;$s$,
  $s$  if public.current_profile_is_admin() then
    select opf.production_area_code into v_area_code from public.order_production_files opf where opf.id = p_file_id;
  end if;
  if v_area_code is null then raise exception 'Tu rol no pertenece a un área de Producción.'; end if;$s$);
select pg_temp.patch('public.update_production_file_status(uuid,text,uuid)',
  $s$(opf.assigned_to = v_uid or $s$, $s$(private.works_for(opf.assigned_to) or $s$);
select pg_temp.patch('public.will_complete_production_order(uuid)',
  $s$  if area_code is null then$s$,
  $s$  if public.current_profile_is_admin() then
    select opf.production_area_code into area_code from public.order_production_files opf where opf.id = p_file_id;
  end if;

  if area_code is null then$s$);
select pg_temp.patch('public.will_complete_production_order(uuid)',
  $s$(opf.assigned_to = v_uid or $s$, $s$(private.works_for(opf.assigned_to) or $s$);

alter table public.delivery_confirmations drop constraint delivery_confirmations_executor_type_check;
alter table public.delivery_confirmations add constraint delivery_confirmations_executor_type_check
  check (executor_type in ('assigned_delivery', 'other_person', 'designer', 'semi_admin', 'admin'));
select pg_temp.patch('public.deliver_order(uuid,timestamptz,text,text,text)',
  $s$('delivery', 'designer', 'semi_admin')$s$, $s$('delivery', 'designer', 'semi_admin', 'admin')$s$);
select pg_temp.patch('public.deliver_order(uuid,timestamptz,text,text,text)',
  $s$    when 'designer' then v_order.designer_id is not distinct from v_actor
$s$, $s$    when 'designer' then v_order.designer_id is not distinct from v_actor
    when 'admin' then true
$s$);
select pg_temp.patch('public.deliver_order(uuid,timestamptz,text,text,text)',
  $s$if v_other is not null and v_role <> 'delivery' then$s$, $s$if v_other is not null and v_role not in ('delivery', 'admin') then$s$);
select pg_temp.patch('public.deliver_order(uuid,timestamptz,text,text,text)',
  $s$case when v_role <> 'delivery' then v_role when v_other is null then 'assigned_delivery' else 'other_person' end$s$,
  $s$case when v_other is not null then 'other_person' when v_role = 'delivery' then 'assigned_delivery' else v_role end$s$);

select pg_temp.patch('public.require_active_delivery_rework_actor()',
  $s$p.role = 'delivery'$s$, $s$p.role in ('delivery', 'admin')$s$);
-- What returns to Producción comes back to the same person of Entrega, so there has to be one.
select pg_temp.patch('public.delivery_return_completed_files_to_production(uuid,jsonb,timestamptz)',
  $s$  if v_order.delivery_id is distinct from v_actor then raise exception 'No tienes asignada esta orden.'; end if;$s$,
  $s$  if not private.works_for(v_order.delivery_id) then raise exception 'No tienes asignada esta orden.'; end if;
  if v_order.delivery_id is null then raise exception 'Asigna primero quién la entrega.'; end if;$s$);
select pg_temp.patch('public.delivery_return_completed_files_to_production(uuid,jsonb,timestamptz)',
  $s$values (v_order.id, v_actor, 'files_returned_to_production'$s$, $s$values (v_order.id, v_order.delivery_id, 'files_returned_to_production'$s$);
select pg_temp.patch('public.delivery_return_completed_files_to_production(uuid,jsonb,timestamptz)',
  $s$values (v_order.id, v_event, v_actor) returning$s$, $s$values (v_order.id, v_event, v_order.delivery_id) returning$s$);
select pg_temp.patch('public.delivery_return_completed_files_to_production(uuid,jsonb,timestamptz)',
  $s$notify_many(array[v_actor], 'order_returned'$s$, $s$notify_many(array[v_order.delivery_id], 'order_returned'$s$);
select pg_temp.patch('public.delivery_revert_order_to_completed(uuid,timestamptz)',
  $s$  if v_order.delivery_id is distinct from v_actor then raise exception 'No tienes asignada esta orden.'; end if;$s$,
  $s$  if not private.works_for(v_order.delivery_id) then raise exception 'No tienes asignada esta orden.'; end if;$s$);
select pg_temp.patch('public.delivery_revert_order_to_completed(uuid,timestamptz)',
  $s$values (v_order.id, v_actor, 'delivery_reverted'$s$, $s$values (v_order.id, coalesce(v_order.delivery_id, v_actor), 'delivery_reverted'$s$);

-- Administración sees what Entrega returned, to whoever it was.
select pg_temp.patch('public.get_active_delivery_rework_context(uuid[])',
  $s$  if v_role is null or not exists ($s$, $s$  if v_role is null or v_role <> 'admin' and not exists ($s$);
select pg_temp.patch('public.get_active_delivery_rework_context(uuid[])',
  $s$        and (item.recipient_id = v_actor or $s$, $s$        and (v_role = 'admin' or item.recipient_id = v_actor or $s$);
select pg_temp.patch('public.get_active_delivery_rework_context(uuid[])',
  $s$    and (
      public.producer_can_access_order(handoff.order_id)$s$, $s$    and (
      v_role = 'admin' or public.producer_can_access_order(handoff.order_id)$s$);

-- ---------------------------------------------------------------------------------------------------------------------------
-- What Administración changes from outside the stage
-- ---------------------------------------------------------------------------------------------------------------------------

-- "Mover a otra etapa" sent an order to Caja without its invoice, and so did reopening one whose invoice was voided.
select pg_temp.patch('public.admin_order_action_policy(uuid)',
  $s$      v_reason := public.admin_order_action_blockers(p_order_id, 'route_quote')->0->>'message';$s$,
  $s$      v_reason := case when private.order_lacks_invoice(v_order) then 'Haz primero su factura: con ella pasa a Caja.'
        else public.admin_order_action_blockers(p_order_id, 'route_quote')->0->>'message' end;$s$);
select pg_temp.patch('public.admin_route_quote_to_actor_command(uuid,text,text,timestamptz,text)',
  $s$  v_blockers := public._admin_validate_order_completeness(p_order_id, 'route_quote');$s$,
  $s$  if private.order_lacks_invoice(v_old) then raise exception 'Haz primero su factura: con ella pasa a Caja.'; end if;
  v_blockers := public._admin_validate_order_completeness(p_order_id, 'route_quote');$s$);
select pg_temp.patch('public.admin_execute_order_command_legacy(uuid,text,jsonb,text,text,timestamptz,text)',
  $s$      if jsonb_array_length(v_blockers) > 0 then v_previous_status := 'in_Quote'; end if;
    end if;$s$,
  $s$      if jsonb_array_length(v_blockers) > 0 then v_previous_status := 'in_Quote'; end if;
    end if;
    if v_previous_status not in ('Pending', 'in_Design') and private.order_lacks_invoice(v_old) then
      v_previous_status := case when private.invoice_order_owner(v_old) = v_old.designer_id then 'in_Design' else 'Pending' end;
    end if;$s$);

-- Whoever moves it can also keep it.
select pg_temp.patch('public.admin_intervene_order_legacy(uuid,text,text,text,timestamptz,uuid,jsonb)',
  $s$        and p.role = expected_role$s$,
  $s$        and (p.role = expected_role or p.id = actor_id)$s$);

select pg_temp.patch('public.admin_edit_order_with_assets(uuid,timestamptz,jsonb,jsonb,text[],text)',
  $s$  v_changes_assets boolean;$s$, $s$  v_changes_assets boolean;
  v_result jsonb;$s$);
select pg_temp.patch('public.admin_edit_order_with_assets(uuid,timestamptz,jsonb,jsonb,text[],text)',
  $s$    or cardinality(coalesce(p_removed_file_urls, '{}'::text[])) > 0
    or coalesce(p_changes, '{}'::jsonb) ? 'preview_image'
$s$, $s$    or cardinality(coalesce(p_removed_file_urls, '{}'::text[])) > 0
$s$);
select pg_temp.patch('public.admin_edit_order_with_assets(uuid,timestamptz,jsonb,jsonb,text[],text)',
  $s$  perform set_config('app.admin_intervention_context', 'admin_order_assets', true);
  return public.admin_edit_order_with_assets_legacy(
    p_order_id, p_expected_updated_at, p_changes, p_new_production_files, p_removed_file_urls, p_idempotency_key
  );$s$,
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
  return v_result;$s$);

select pg_temp.patch('public.admin_edit_order_with_assets_legacy(uuid,timestamptz,jsonb,jsonb,text[],text)',
  $s$'delivery_date', 'preview_image', 'reference_images') then
      raise exception 'Campo no permitido: %', v_key;
    end if;
  end loop;$s$,
  $s$'delivery_date', 'order_type', 'preview_image', 'reference_images') then
      raise exception 'Campo no permitido: %', v_key;
    end if;
  end loop;
  if p_changes ? 'order_type' and coalesce(p_changes->>'order_type', '') not in ('orden normal', 'orden 911') then
    raise exception 'Selecciona una prioridad válida.';
  end if;$s$);
select pg_temp.patch('public.admin_edit_order_with_assets_legacy(uuid,timestamptz,jsonb,jsonb,text[],text)',
  $s$v_delivery_date::date < current_date then$s$, $s$v_delivery_date::date < (now() at time zone 'America/Santo_Domingo')::date then$s$);
-- The Voucher can be changed in every stage: Producción works with the last one.
select pg_temp.patch('public.admin_edit_order_with_assets_legacy(uuid,timestamptz,jsonb,jsonb,text[],text)',
  $s$     or p_changes ? 'preview_image' or p_changes ? 'reference_images' then$s$, $s$     or p_changes ? 'reference_images' then$s$);
select pg_temp.patch('public.admin_edit_order_with_assets_legacy(uuid,timestamptz,jsonb,jsonb,text[],text)',
  $s$      or exists (select 1 from public.order_files f where f.order_id = p_order_id and f.provider = 'r2'
        and f.category = 'preview' and f.status = 'uploaded' and f.deleted_at is null
        and ('r2://' || f.bucket || '/' || f.object_key) = v_preview_image)$s$,
  $s$      or exists (select 1 from public.order_files f where f.order_id = p_order_id
        and f.category = 'preview' and f.status = 'uploaded' and f.deleted_at is null
        and v_preview_image in ('r2://' || f.bucket || '/' || f.object_key, 'supabase://' || f.bucket || '/' || f.object_key))$s$);
select pg_temp.patch('public.admin_edit_order_with_assets_legacy(uuid,timestamptz,jsonb,jsonb,text[],text)',
  $s$    order_file_url = v_file_urls::text,$s$,
  $s$    order_type = case when p_changes ? 'order_type' then p_changes->>'order_type' else order_type end,
    order_file_url = case when jsonb_array_length(coalesce(p_new_production_files, '[]'::jsonb)) > 0 or cardinality(v_removed_urls) > 0
      then v_file_urls::text else order_file_url end,$s$);

-- ---------------------------------------------------------------------------------------------------------------------------
-- A new order that starts in Ventas or in Diseño, with whoever Administración chooses
-- ---------------------------------------------------------------------------------------------------------------------------

-- An order somebody else puts in Ventas is new for whoever receives it, as in the other areas.
alter table public.order_assignment_receipts drop constraint order_assignment_receipts_assignment_module_check;
alter table public.order_assignment_receipts add constraint order_assignment_receipts_assignment_module_check
  check (assignment_module in ('sales', 'design', 'quote', 'production', 'delivery'));
select pg_temp.patch('public.record_order_assignment_receipt(uuid,uuid,text,text,uuid)',
  $s$not in ('design', $s$, $s$not in ('sales', 'design', $s$);
select pg_temp.patch('public.mark_order_assignment_receipts_seen(uuid,text)', $s$not in ('design', $s$, $s$not in ('sales', 'design', $s$);
create function private.record_sales_assignment() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.seller_id is distinct from old.seller_id and new.seller_id is distinct from auth.uid() then
    perform public.record_order_assignment_receipt(new.id, new.seller_id, 'sales', 'orders.seller_id');
  end if;
  return new;
end $$;
create trigger trg_record_sales_assignment after update of seller_id on public.orders
  for each row execute function private.record_sales_assignment();

create function public.admin_create_order(p_idempotency_key uuid, p_order jsonb, p_stage text, p_person uuid) returns public.orders
language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := public.require_active_admin_order_actor();
  v_order public.orders%rowtype;
begin
  if p_stage is null or p_stage not in ('sales', 'design') then raise exception 'Elige dónde empieza la orden.'; end if;
  if p_person is null or not exists (
    select 1 from public.profiles p where p.id = p_person and coalesce(p.employment_status, true) and p.deleted_at is null
      and (p.id = v_actor or p.role = case p_stage when 'sales' then 'seller' else 'designer' end)
  ) then
    raise exception 'Elige quién la lleva.';
  end if;
  -- A retry of one that was already created changes nothing.
  if exists (select 1 from public.order_creation_commands c
    where c.actor_id = v_actor and c.idempotency_key = p_idempotency_key and c.status = 'completed') then
    return public.create_seller_order_with_file_specifications(p_idempotency_key, p_order);
  end if;
  v_order := public.create_seller_order_with_file_specifications(p_idempotency_key, p_order);
  if p_stage = 'design' and v_order.order_design_type <> 'INTERNAL_DESING' then
    raise exception 'Una orden con diseño del cliente empieza en Ventas.';
  end if;

  perform set_config('app.neonprint_order_command', 'on', true);
  perform set_config('app.admin_intervention_context', 'create_order', true);
  update public.orders set
    seller_id = case p_stage when 'sales' then p_person else v_actor end,
    designer_id = case p_stage when 'design' then p_person end,
    status = case p_stage when 'design' then 'in_Design' else 'Pending' end,
    updated_by = v_actor, updated_at = clock_timestamp()
  where id = v_order.id returning * into v_order;
  -- Diseño already hears of what it is assigned.
  if p_stage = 'sales' and p_person <> v_actor then
    perform public.notify_many(array[p_person], 'order_assigned', 'Nueva orden para Ventas',
      'Administración te asignó la orden de ' || v_order.client_name || '.', v_order.id,
      jsonb_build_object('event_kind', 'seller_assigned', 'actor_id', v_actor));
  end if;
  return v_order;
end $$;

revoke all on function private.change_label(jsonb), private.works_for(uuid), private.order_lacks_invoice(public.orders), private.order_holders(public.orders),
  private.order_file_names(uuid, text, text), private.tell_admin_change(uuid, public.orders, public.orders, jsonb),
  private.record_sales_assignment() from public, anon, authenticated;
revoke all on function public.admin_create_order(uuid, jsonb, text, uuid) from public, anon;
grant execute on function public.admin_create_order(uuid, jsonb, text, uuid) to authenticated;

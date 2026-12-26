-- Reverse of supabase/migrations/20261226200000_express_invoices.sql.
-- Publish first the code from before it: the new screens read orders.express. It loses which orders are express and what each of
-- their products is; the orders, their invoices, payments and files stay. The ones that wait for a file go on as normal orders:
-- Diseño has to give them a Voucher and send them to Producción.
begin;

-- Changes one line of a function that stays as it is, whatever line endings it was saved with. Stops if the line is not there
-- exactly once.
create function pg_temp.patch(p_function text, p_line text, p_new text) returns void language plpgsql as $$
declare v_def text := replace(pg_get_functiondef(p_function::regprocedure), chr(13), '');
begin
  if (length(v_def) - length(replace(v_def, p_line, ''))) / length(p_line) <> 1 then raise exception 'Could not patch %', p_function; end if;
  execute replace(v_def, p_line, p_new);
end $$;

select pg_temp.patch('public.list_order_invoices(text,uuid)',
  $s$'designer_id', o.designer_id, 'seller_name', seller.name, 'express', o.express, 'is_ready', o.express is not null and private.express_is_ready(o)) end$s$,
  $s$'designer_id', o.designer_id, 'seller_name', seller.name) end$s$);
select pg_temp.patch('public.collect_order_invoice(uuid,integer,text,numeric,text,text,text,uuid)',
  $s$        || case when v_released then '. Pasó sola a Producción.'
          when v_order.express is not null then '. Sube su archivo y pasa sola a Producción.'
          else '. Ya puedes enviar la orden a Producción.' end,$s$,
  $s$        || '. Ya puedes enviar la orden a Producción.',$s$);
select pg_temp.patch('public.collect_order_invoice(uuid,integer,text,numeric,text,text,text,uuid)',
  $s$jsonb_build_object('payment_status', v_target, 'invoice_id', v_invoice.id, 'invoice_number', v_invoice.code));
    v_released := private.release_express_order(v_order.id);
    perform public.notify_many($s$,
  $s$jsonb_build_object('payment_status', v_target, 'invoice_id', v_invoice.id, 'invoice_number', v_invoice.code));
    perform public.notify_many($s$);
select pg_temp.patch('public.collect_order_invoice(uuid,integer,text,numeric,text,text,text,uuid)',
  $s$  v_code text;
  v_released boolean;$s$,
  $s$  v_code text;$s$);
select pg_temp.patch('public.save_order_invoice(uuid,jsonb,integer,boolean)',
  $s$status = 'in_Quote', quote_id = null, invoice_number = v_invoice.code, express = case when v_position <= 2 then express end,$s$,
  $s$status = 'in_Quote', quote_id = null, invoice_number = v_invoice.code,$s$);
select pg_temp.patch('public.check_production_eligibility()',
  $s$if (new.express is null and nullif(trim(coalesce(new.preview_image, '')), '') is null)$s$,
  $s$if nullif(trim(coalesce(new.preview_image, '')), '') is null$s$);

-- As it was before.
create or replace function public.send_order_to_production(p_order_id uuid, p_area_assignments jsonb)
 RETURNS orders
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_profile_role text;
  v_area_assignments jsonb := coalesce(p_area_assignments, '{}'::jsonb);
  v_area record;
  v_extra_area text;
  v_assigned_user_id uuid;
  v_assignment_id uuid;
  v_order public.orders%rowtype;
  v_asset_role text;
  classified_count integer;
  unclassified_count integer;
  participating_area_count integer;
  updated_order public.orders%rowtype;
begin
  if v_uid is null then raise exception 'No tienes una sesión activa.'; end if;
  select p.role into v_profile_role from public.profiles p where p.id = v_uid and coalesce(p.employment_status, true) and p.deleted_at is null;
  if v_profile_role is null or v_profile_role not in ('admin', 'designer', 'seller', 'semi_admin') then raise exception 'Este rol no puede enviar órdenes a Producción.'; end if;
  if jsonb_typeof(v_area_assignments) <> 'object' then raise exception 'Las asignaciones de Producción son inválidas.'; end if;
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'La orden no existe.'; end if;
  if not public.can_send_order_to_production(p_order_id, v_uid) then raise exception 'La orden requiere autorización vigente de Caja o Administración antes de enviarse a Producción.'; end if;
  if v_order.status in ('in_Production', 'in_Termination', 'in_Completed', 'in_Delivered', 'cancelled') then raise exception 'Esta orden no está en un estado válido para enviarse a Producción.'; end if;
  v_asset_role := case when v_order.order_design_type = 'EXTERNAL_DESING' then 'client_source' else 'internal_deliverable' end;
  select count(*) filter (where production_area_code is not null), count(*) filter (where production_area_code is null)
    into classified_count, unclassified_count from public.order_production_files where order_id = p_order_id and design_asset_role = v_asset_role;
  if coalesce(classified_count, 0) = 0 then raise exception 'La orden no tiene archivos activos clasificados para Producción.'; end if;
  if coalesce(unclassified_count, 0) > 0 then raise exception 'Todos los archivos activos deben tener tipo de Producción antes de enviar.'; end if;
  if exists (
    select 1 from public.order_production_files f left join public.production_areas a on a.code = f.production_area_code and a.is_active = true
    where f.order_id = p_order_id and f.design_asset_role = v_asset_role
      and a.code is null
  ) then raise exception 'Cada archivo activo requiere un área de Producción activa antes de enviarse a Producción.'; end if;
  select count(distinct f.production_area_code) into participating_area_count from public.order_production_files f
  join public.production_areas a on a.code = f.production_area_code and a.is_active = true
  where f.order_id = p_order_id and f.design_asset_role = v_asset_role and f.production_area_code is not null;
  if coalesce(participating_area_count, 0) = 0 then raise exception 'La orden no tiene áreas activas para Producción.'; end if;
  select key into v_extra_area from jsonb_object_keys(v_area_assignments) as provided(key)
  where not exists (select 1 from public.order_production_files f join public.production_areas a on a.code = f.production_area_code and a.is_active = true
    where f.order_id = p_order_id and f.design_asset_role = v_asset_role and f.production_area_code = provided.key) limit 1;
  if v_extra_area is not null then raise exception 'El área % no participa en esta orden.', v_extra_area; end if;
  for v_area in select distinct a.code, a.label, a.producer_role from public.order_production_files f
    join public.production_areas a on a.code = f.production_area_code and a.is_active = true
    where f.order_id = p_order_id and f.design_asset_role = v_asset_role and f.production_area_code is not null order by a.code loop
    if not (v_area_assignments ? v_area.code) then raise exception 'Debes asignar un responsable para el área %.', v_area.label; end if;
    begin v_assigned_user_id := nullif(btrim(v_area_assignments ->> v_area.code), '')::uuid;
    exception when invalid_text_representation then raise exception 'El responsable seleccionado para el área % no es válido.', v_area.label; end;
    if v_assigned_user_id is null or not exists (select 1 from public.profiles p where p.id = v_assigned_user_id and p.role = v_area.producer_role and coalesce(p.employment_status, true) and p.deleted_at is null) then
      raise exception 'El responsable seleccionado para el área % no está activo o no pertenece a esa área.', v_area.label;
    end if;
    insert into public.order_production_assignments(order_id, production_area_code, assigned_to, assigned_by)
    values (p_order_id, v_area.code, v_assigned_user_id, v_uid)
    on conflict (order_id, production_area_code) do update set assigned_to = excluded.assigned_to, assigned_by = excluded.assigned_by, updated_at = now()
    returning id into v_assignment_id;
    perform public.notify_many(array[v_assigned_user_id], 'order_assigned', 'Nueva orden de producción',
      'La orden #' || substring(p_order_id::text, 1, 8) || ' de ' || coalesce(v_order.client_name, 'cliente') || ' fue asignada a tu área de ' || coalesce(v_area.label, v_area.code) || '.',
      p_order_id, jsonb_build_object('event_kind', 'production_assigned', 'production_area_code', v_area.code, 'assignment_id', v_assignment_id, 'assigned_by', v_uid, 'status', 'in_Production'));
  end loop;
  delete from public.order_production_assignments opa where opa.order_id = p_order_id and not exists (
    select 1 from public.order_production_files f where f.order_id = opa.order_id and f.production_area_code = opa.production_area_code and f.design_asset_role = v_asset_role);
  update public.order_production_files f set status = case when f.status = 'pending' then 'in_production' else f.status end,
    started_at = case when f.status = 'pending' then coalesce(f.started_at, now()) else f.started_at end,
    assigned_to = opa.assigned_to, updated_by = v_uid
  from public.order_production_assignments opa where f.order_id = p_order_id and f.design_asset_role = v_asset_role
    and opa.order_id = f.order_id and opa.production_area_code = f.production_area_code;
  perform set_config('app.neonprint_order_command', 'on', true);
  update public.orders set status = 'in_Production', production_id = null, updated_at = now() where id = p_order_id returning * into updated_order;
  insert into public.order_events(order_id, actor_id, event_type, old_status, new_status, changes)
    values (p_order_id, v_uid, 'production_routed', 'in_Quote', 'in_Production', jsonb_build_object('authorized_by', v_order.production_authorized_by));
  perform public.notify_many(array[v_uid], 'order_assigned', 'Orden enviada a Producción', 'La orden #' || substring(p_order_id::text, 1, 8) || ' fue enviada a Producción.', p_order_id,
    jsonb_build_object('event_kind', 'production_routed', 'status', 'in_Production'));
  return updated_order;
end;
$function$;

drop function public.create_express_order(uuid, uuid, jsonb, text);
drop function public.attach_express_file(uuid, integer, uuid);
drop function private.release_express_order(uuid);
drop function private.express_is_ready(public.orders);
drop function private.route_order_to_production(public.orders, jsonb, uuid);
alter table public.orders drop column express;
commit;

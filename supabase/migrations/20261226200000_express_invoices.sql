-- Factura express (ADR 0013): one or two simple products that Diseño charges at once. One call makes the order and its invoice, and
-- the order goes to Producción by itself when Caja authorised it and every product has its file.
-- Applied with the code that uses it. Reverse: supabase/rollback/20261226200000_express_invoices.sql

-- What an express order makes: [{ name, area, type, person, file }], in the order of its invoice. `file` is its row in
-- order_production_files, once it is uploaded. Null: a normal order. It has no prices, because Producción reads it.
alter table public.orders add column express jsonb check (jsonb_typeof(express) = 'array' and jsonb_array_length(express) between 1 and 2);

-- Changes one line of a function that stays as it is, whatever line endings it or this file were saved with. Stops if the line is not there
-- exactly once.
create function pg_temp.patch(p_function text, p_line text, p_new text) returns void language plpgsql as $$
declare v_def text := replace(pg_get_functiondef(p_function::regprocedure), chr(13), '');
begin
  p_line := replace(p_line, chr(13), ''); p_new := replace(p_new, chr(13), '');
  if (length(v_def) - length(replace(v_def, p_line, ''))) / length(p_line) <> 1 then raise exception 'Could not patch %', p_function; end if;
  execute replace(v_def, p_line, p_new);
end $$;

-- ---------------------------------------------------------------------------------------------------------------------
-- To Producción
-- ---------------------------------------------------------------------------------------------------------------------
-- What "Enviar a Producción" does once somebody checked that it can be done.
create function private.route_order_to_production(p_order public.orders, p_area_assignments jsonb, p_actor uuid) returns public.orders
language plpgsql security definer set search_path = '' as $$
declare
  v_area_assignments jsonb := coalesce(p_area_assignments, '{}'::jsonb);
  v_area record;
  v_extra_area text;
  v_assigned_user_id uuid;
  v_assignment_id uuid;
  v_asset_role text;
  classified_count integer;
  unclassified_count integer;
  participating_area_count integer;
  updated_order public.orders%rowtype;
begin
  if p_order.status in ('in_Production', 'in_Termination', 'in_Completed', 'in_Delivered', 'cancelled') then raise exception 'Esta orden no está en un estado válido para enviarse a Producción.'; end if;
  v_asset_role := case when p_order.order_design_type = 'EXTERNAL_DESING' then 'client_source' else 'internal_deliverable' end;
  select count(*) filter (where production_area_code is not null), count(*) filter (where production_area_code is null)
    into classified_count, unclassified_count from public.order_production_files where order_id = p_order.id and design_asset_role = v_asset_role;
  if coalesce(classified_count, 0) = 0 then raise exception 'La orden no tiene archivos activos clasificados para Producción.'; end if;
  if coalesce(unclassified_count, 0) > 0 then raise exception 'Todos los archivos activos deben tener tipo de Producción antes de enviar.'; end if;
  if exists (
    select 1 from public.order_production_files f left join public.production_areas a on a.code = f.production_area_code and a.is_active = true
    where f.order_id = p_order.id and f.design_asset_role = v_asset_role
      and a.code is null
  ) then raise exception 'Cada archivo activo requiere un área de Producción activa antes de enviarse a Producción.'; end if;
  select count(distinct f.production_area_code) into participating_area_count from public.order_production_files f
  join public.production_areas a on a.code = f.production_area_code and a.is_active = true
  where f.order_id = p_order.id and f.design_asset_role = v_asset_role and f.production_area_code is not null;
  if coalesce(participating_area_count, 0) = 0 then raise exception 'La orden no tiene áreas activas para Producción.'; end if;
  select key into v_extra_area from jsonb_object_keys(v_area_assignments) as provided(key)
  where not exists (select 1 from public.order_production_files f join public.production_areas a on a.code = f.production_area_code and a.is_active = true
    where f.order_id = p_order.id and f.design_asset_role = v_asset_role and f.production_area_code = provided.key) limit 1;
  if v_extra_area is not null then raise exception 'El área % no participa en esta orden.', v_extra_area; end if;
  for v_area in select distinct a.code, a.label, a.producer_role from public.order_production_files f
    join public.production_areas a on a.code = f.production_area_code and a.is_active = true
    where f.order_id = p_order.id and f.design_asset_role = v_asset_role and f.production_area_code is not null order by a.code loop
    if not (v_area_assignments ? v_area.code) then raise exception 'Debes asignar un responsable para el área %.', v_area.label; end if;
    begin v_assigned_user_id := nullif(btrim(v_area_assignments ->> v_area.code), '')::uuid;
    exception when invalid_text_representation then raise exception 'El responsable seleccionado para el área % no es válido.', v_area.label; end;
    if v_assigned_user_id is null or not exists (select 1 from public.profiles p where p.id = v_assigned_user_id and p.role = v_area.producer_role and coalesce(p.employment_status, true) and p.deleted_at is null) then
      raise exception 'El responsable seleccionado para el área % no está activo o no pertenece a esa área.', v_area.label;
    end if;
    insert into public.order_production_assignments(order_id, production_area_code, assigned_to, assigned_by)
    values (p_order.id, v_area.code, v_assigned_user_id, p_actor)
    on conflict (order_id, production_area_code) do update set assigned_to = excluded.assigned_to, assigned_by = excluded.assigned_by, updated_at = now()
    returning id into v_assignment_id;
    perform public.notify_many(array[v_assigned_user_id], 'order_assigned', 'Nueva orden de producción',
      'La orden #' || substring(p_order.id::text, 1, 8) || ' de ' || coalesce(p_order.client_name, 'cliente') || ' fue asignada a tu área de ' || coalesce(v_area.label, v_area.code) || '.',
      p_order.id, jsonb_build_object('event_kind', 'production_assigned', 'production_area_code', v_area.code, 'assignment_id', v_assignment_id, 'assigned_by', p_actor, 'status', 'in_Production'));
  end loop;
  delete from public.order_production_assignments opa where opa.order_id = p_order.id and not exists (
    select 1 from public.order_production_files f where f.order_id = opa.order_id and f.production_area_code = opa.production_area_code and f.design_asset_role = v_asset_role);
  update public.order_production_files f set status = case when f.status = 'pending' then 'in_production' else f.status end,
    started_at = case when f.status = 'pending' then coalesce(f.started_at, now()) else f.started_at end,
    assigned_to = opa.assigned_to, updated_by = p_actor
  from public.order_production_assignments opa where f.order_id = p_order.id and f.design_asset_role = v_asset_role
    and opa.order_id = f.order_id and opa.production_area_code = f.production_area_code;
  perform set_config('app.neonprint_order_command', 'on', true);
  update public.orders set status = 'in_Production', production_id = null, updated_at = now() where id = p_order.id returning * into updated_order;
  insert into public.order_events(order_id, actor_id, event_type, old_status, new_status, changes)
    values (p_order.id, p_actor, 'production_routed', 'in_Quote', 'in_Production', jsonb_build_object('authorized_by', p_order.production_authorized_by));
  return updated_order;
end;
$$;

create or replace function public.send_order_to_production(p_order_id uuid, p_area_assignments jsonb) returns public.orders
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_profile_role text;
  v_order public.orders%rowtype;
  updated_order public.orders%rowtype;
begin
  if v_uid is null then raise exception 'No tienes una sesión activa.'; end if;
  select p.role into v_profile_role from public.profiles p where p.id = v_uid and coalesce(p.employment_status, true) and p.deleted_at is null;
  if v_profile_role is null or v_profile_role not in ('admin', 'designer', 'seller', 'semi_admin') then raise exception 'Este rol no puede enviar órdenes a Producción.'; end if;
  if jsonb_typeof(coalesce(p_area_assignments, '{}'::jsonb)) <> 'object' then raise exception 'Las asignaciones de Producción son inválidas.'; end if;
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'La orden no existe.'; end if;
  if not public.can_send_order_to_production(p_order_id, v_uid) then raise exception 'La orden requiere autorización vigente de Caja o Administración antes de enviarse a Producción.'; end if;
  updated_order := private.route_order_to_production(v_order, p_area_assignments, v_uid);
  perform public.notify_many(array[v_uid], 'order_assigned', 'Orden enviada a Producción', 'La orden #' || substring(p_order_id::text, 1, 8) || ' fue enviada a Producción.', p_order_id,
    jsonb_build_object('event_kind', 'production_routed', 'status', 'in_Production'));
  return updated_order;
end;
$$;

-- An express order has no Voucher: its file is the work.
select pg_temp.patch('public.check_production_eligibility()', $s$if nullif(trim(coalesce(new.preview_image, '')), '') is null$s$,
  $s$if (new.express is null and nullif(trim(coalesce(new.preview_image, '')), '') is null)$s$);

-- Every product of an express order has its file, and every file an area with somebody who works in it.
create function private.express_is_ready(p_order public.orders) returns boolean language sql stable security definer set search_path = '' as $$
  select not exists (
    select 1 from jsonb_array_elements(p_order.express) product
    where not exists (select 1 from public.order_production_files f where f.order_id = p_order.id and f.id::text = product->>'file')
  ) and not exists (
    select 1 from public.order_production_files f
    left join public.production_areas a on a.code = f.production_area_code and a.is_active
    left join public.order_production_assignments opa on opa.order_id = f.order_id and opa.production_area_code = f.production_area_code
    left join public.profiles p on p.id = opa.assigned_to and p.role = a.producer_role and coalesce(p.employment_status, true) and p.deleted_at is null
    where f.order_id = p_order.id and p.id is null
  )
$$;

-- Sends an express order to Producción once it is authorised and ready. It never fails for what is missing: then the order
-- waits, and Diseño completes it or sends it as any other. Answers whether it went.
create function private.release_express_order(p_order_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_order public.orders%rowtype;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if v_order.express is null or v_order.status <> 'in_Quote' or v_order.payment_status not in ('pagado', 'parcial', 'credito')
     or v_order.production_authorized_at is null or v_order.production_authorized_by is null
     or v_order.operational_status = 'blocked' or coalesce(v_order.is_archived, false)
     or not private.express_is_ready(v_order) then return false; end if;
  perform private.route_order_to_production(v_order, (
    select jsonb_object_agg(opa.production_area_code, opa.assigned_to) from public.order_production_assignments opa
    where opa.order_id = p_order_id and exists (
      select 1 from public.order_production_files f where f.order_id = p_order_id and f.production_area_code = opa.production_area_code)
  ), auth.uid());
  return true;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- Diseño makes it
-- ---------------------------------------------------------------------------------------------------------------------
-- Makes the order and its invoice. `p_products`: [{ description, quantity, unit_price, area, type, person }].
-- In the shop the invoice goes to Caja at once. By WhatsApp it stays as a draft: it goes when the photo of the payment is
-- uploaded, with save_order_invoice. `p_order_id` is also the key: a retry with the same one answers the same invoice.
create function public.create_express_order(p_order_id uuid, p_client_id uuid, p_products jsonb, p_client_location text)
returns public.order_invoices language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_client public.clients%rowtype;
  v_order public.orders%rowtype;
  v_invoice public.order_invoices%rowtype;
  v_product jsonb;
  v_area public.production_areas%rowtype;
  v_person uuid;
  v_people jsonb := '{}'::jsonb;
  v_express jsonb := '[]'::jsonb;
begin
  if jsonb_typeof(p_products) is distinct from 'array' or jsonb_array_length(p_products) not between 1 and 2 then
    raise exception 'La factura express lleva uno o dos productos.';
  end if;
  select * into v_client from public.clients c where c.id = p_client_id and c.deleted_at is null;

  -- It checks the person and the client, and answers the same order to a retry.
  v_order := public.designer_create_order_with_file_specifications(p_order_id, jsonb_build_object(
    'id', p_order_id, 'client_id', p_client_id, 'client_name', v_client.name, 'client_contact', v_client.phone,
    'invoice_number', '', 'material', '', 'order_type', 'orden normal', 'order_design_type', 'INTERNAL_DESING',
    'delivery_date', (now() at time zone 'America/Santo_Domingo')::date,
    'description', (select string_agg(case when p->>'quantity' = '1' then '' else (p->>'quantity') || ' x ' end || btrim(p->>'description'), E'\n' order by n)
      from jsonb_array_elements(p_products) with ordinality t(p, n)),
    'products', p_products));
  select * into v_invoice from public.order_invoices i where i.order_id = v_order.id and i.status <> 'void';
  if found then return v_invoice; end if;

  for v_product in select value from jsonb_array_elements(p_products) loop
    select * into v_area from public.production_areas a where a.code = v_product->>'area' and a.is_active;
    if not found then raise exception 'Elige el departamento de cada producto.'; end if;
    if v_product->>'type' is not null and private.print_type_area(v_product->>'type') is distinct from v_area.code then
      raise exception 'El tipo no es de ese departamento.';
    end if;
    -- An area has one person in the whole order. Whoever leads it receives its work, and somebody who works alone has no one to choose.
    v_person := (v_people->>v_area.code)::uuid;
    if v_person is null then
      select p.id into v_person from public.profiles p
      where p.role = v_area.producer_role and coalesce(p.employment_status, true) and p.deleted_at is null
      order by (p.id = v_area.leader_id) desc nulls last, (p.id::text = v_product->>'person') desc nulls last limit 1;
      if v_person is null or (v_person is distinct from v_area.leader_id and v_person::text is distinct from v_product->>'person' and (
        select count(*) from public.profiles p
        where p.role = v_area.producer_role and coalesce(p.employment_status, true) and p.deleted_at is null) <> 1) then
        raise exception 'Elige quién hace el trabajo de %.', v_area.label;
      end if;
    end if;
    v_people := v_people || jsonb_build_object(v_area.code, v_person);
    v_express := v_express || jsonb_build_object('name', btrim(v_product->>'description'), 'area', v_area.code,
      'type', v_product->>'type', 'person', v_person, 'file', null);
  end loop;

  perform set_config('app.neonprint_order_command', 'on', true);
  update public.orders set express = v_express where id = v_order.id;
  return public.save_order_invoice(v_order.id, jsonb_build_object('items', p_products, 'client_location', p_client_location), null, p_client_location = 'shop');
end;
$$;

-- Gives a product the file that was just uploaded, with its area, its type and its person, and sends the order if it was the
-- last thing it waited for. Answers whether it went to Producción. A retry with the same file changes nothing.
create function public.attach_express_file(p_order_id uuid, p_position integer, p_order_file_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders%rowtype;
  v_product jsonb;
  v_file public.order_production_files%rowtype;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  v_product := v_order.express->p_position;
  if v_product is null or v_order.designer_id is distinct from auth.uid() then raise exception 'La orden no está disponible para Diseño.'; end if;
  if exists (select 1 from public.order_production_files f
    where f.order_id = p_order_id and f.id::text = v_product->>'file' and f.order_file_id is distinct from p_order_file_id) then
    raise exception 'Este producto ya tiene su archivo.';
  end if;
  perform public.designer_mutate_order_file(p_order_id, 'add', null, p_order_file_id, null, null, null, v_product->>'name');
  select * into v_file from public.order_production_files f where f.order_id = p_order_id and f.order_file_id = p_order_file_id;
  if v_file.production_area_code is null then
    perform public.designer_configure_order_file(p_order_id, v_file.id, v_file.url, v_product->>'name', v_product->>'area',
      (v_product->>'person')::uuid, v_product->>'type');
  end if;
  update public.orders set express = jsonb_set(express, array[p_position::text, 'file'], to_jsonb(v_file.id)) where id = p_order_id;
  return private.release_express_order(p_order_id);
end;
$$;

-- With a third product it goes on as a normal invoice.
select pg_temp.patch('public.save_order_invoice(uuid,jsonb,integer,boolean)',
  $s$status = 'in_Quote', quote_id = null, invoice_number = v_invoice.code,$s$,
  $s$status = 'in_Quote', quote_id = null, invoice_number = v_invoice.code, express = case when v_position <= 2 then express end,$s$);

-- ---------------------------------------------------------------------------------------------------------------------
-- Caja collects it
-- ---------------------------------------------------------------------------------------------------------------------
select pg_temp.patch('public.collect_order_invoice(uuid,integer,text,numeric,text,text,text,uuid)',
  $s$  v_code text;$s$, $s$  v_code text;
  v_released boolean;$s$);
select pg_temp.patch('public.collect_order_invoice(uuid,integer,text,numeric,text,text,text,uuid)',
  $s$jsonb_build_object('payment_status', v_target, 'invoice_id', v_invoice.id, 'invoice_number', v_invoice.code));
    perform public.notify_many($s$,
  $s$jsonb_build_object('payment_status', v_target, 'invoice_id', v_invoice.id, 'invoice_number', v_invoice.code));
    v_released := private.release_express_order(v_order.id);
    perform public.notify_many($s$);
select pg_temp.patch('public.collect_order_invoice(uuid,integer,text,numeric,text,text,text,uuid)',
  $s$        || '. Ya puedes enviar la orden a Producción.',$s$,
  $s$        || case when v_released then '. Pasó sola a Producción.'
          when v_order.express is not null then '. Sube su archivo y pasa sola a Producción.'
          else '. Ya puedes enviar la orden a Producción.' end,$s$);

-- What an express order makes, and whether it goes to Producción as soon as it is paid.
select pg_temp.patch('public.list_order_invoices(text,uuid)',
  $s$'designer_id', o.designer_id, 'seller_name', seller.name) end$s$,
  $s$'designer_id', o.designer_id, 'seller_name', seller.name, 'express', o.express, 'is_ready', o.express is not null and private.express_is_ready(o)) end$s$);

revoke all on function private.route_order_to_production(public.orders, jsonb, uuid), private.express_is_ready(public.orders),
  private.release_express_order(uuid) from public, anon, authenticated;
revoke all on function public.create_express_order(uuid, uuid, jsonb, text), public.attach_express_file(uuid, integer, uuid) from public, anon;
grant execute on function public.create_express_order(uuid, uuid, jsonb, text), public.attach_express_file(uuid, integer, uuid) to authenticated;

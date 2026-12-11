-- File-level material and termination values remain historical metadata.
-- File identity, active Production area, payment and role guards remain required.

create or replace function public.save_order_production_file_specifications(
  p_order_id uuid,
  p_expected_updated_at timestamptz,
  p_specifications jsonb
)
returns public.orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_order public.orders%rowtype;
  v_spec jsonb;
  v_url text;
  v_area text;
  v_public_label text;
  v_existing_public_label text;
  v_materials text[];
  v_termination text;
begin
  if v_actor is null or jsonb_typeof(coalesce(p_specifications, '[]'::jsonb)) <> 'array' then
    raise exception 'Especificaciones de archivo inválidas.';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found or v_order.updated_at is distinct from p_expected_updated_at then
    raise exception 'ORDER_STALE';
  end if;

  if not (
    public.current_profile_is_admin()
    or v_actor in (v_order.created_by, v_order.seller_id, v_order.designer_id, v_order.quote_id)
  ) or v_order.status in ('in_Production', 'in_Termination', 'in_Completed', 'in_Delivered', 'cancelled') then
    raise exception 'No tienes permiso para actualizar las especificaciones de estos archivos.';
  end if;

  perform set_config('app.neonprint_order_command', 'on', true);
  for v_spec in select value from jsonb_array_elements(p_specifications) loop
    v_url := nullif(trim(v_spec->>'url'), '');
    v_area := nullif(trim(v_spec->>'production_area_code'), '');
    v_public_label := nullif(trim(v_spec->>'public_label'), '');
    v_termination := nullif(trim(v_spec->>'termination_name'), '');
    if v_url is null then
      raise exception 'Cada archivo debe tener un nombre visible y un área de producción.';
    end if;
    select public_label into v_existing_public_label
    from public.order_production_files
    where order_id = p_order_id and url = v_url;
    if not found then
      raise exception 'El archivo no pertenece a esta orden.';
    end if;
    select public.normalize_production_material_names(array_agg(value))
    into v_materials
    from jsonb_array_elements_text(coalesce(v_spec->'material_names', '[]'::jsonb)) as item(value);

    if v_area is null
       or nullif(trim(coalesce(v_public_label, v_existing_public_label)), '') is null then
      raise exception 'Cada archivo debe tener un nombre visible y un área de producción.';
    end if;
    if not exists (select 1 from public.production_areas where code = v_area and is_active) then
      raise exception 'Selecciona un área de producción activa.';
    end if;

    update public.order_production_files
    set public_label = coalesce(v_public_label, public_label),
        production_area_code = v_area,
        material_names = case
          when coalesce(cardinality(v_materials), 0) = 0 then material_names
          else v_materials
        end,
        termination_name = case
          when v_termination is null then termination_name
          else v_termination
        end,
        updated_by = v_actor,
        updated_at = now()
    where order_id = p_order_id and url = v_url;
    if not found then
      raise exception 'El archivo no pertenece a esta orden.';
    end if;
  end loop;

  perform public.refresh_order_file_specification_summary(p_order_id);
  select * into v_order from public.orders where id = p_order_id;
  return v_order;
end;
$$;

create or replace function public.semi_admin_create_order_with_client(
  p_idempotency_key uuid,
  p_order jsonb,
  p_client jsonb default null,
  p_production_files jsonb default '[]'::jsonb,
  p_asset_refs jsonb default '[]'::jsonb
)
returns public.orders
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := public.require_active_semi_admin_actor();
  v_client_id uuid;
  v_order public.orders;
  v_order_id uuid;
  v_file jsonb;
  v_asset jsonb;
  v_hash text;
  v_command public.order_creation_commands%rowtype;
  v_reservation public.order_asset_preupload_reservations%rowtype;
  v_materials text[];
  v_termination text;
begin
  if p_idempotency_key is null
    or jsonb_typeof(coalesce(p_order, '{}'::jsonb)) <> 'object'
    or jsonb_typeof(coalesce(p_production_files, '[]'::jsonb)) <> 'array'
    or jsonb_typeof(coalesce(p_asset_refs, '[]'::jsonb)) <> 'array' then
    raise exception 'Solicitud de creacion invalida';
  end if;

  perform set_config(
    'app.neonprint_invoice_assignment_mode',
    coalesce(nullif(lower(btrim(p_order->>'invoice_assignment_mode')), ''), 'seller'),
    true
  );
  if coalesce(nullif(lower(btrim(p_order->>'invoice_assignment_mode')), ''), 'seller') not in ('seller', 'cashier') then
    raise exception 'Responsabilidad de facturación inválida.';
  end if;
  v_hash := md5(coalesce(p_order, '{}'::jsonb)::text || coalesce(p_client, 'null'::jsonb)::text || coalesce(p_production_files, '[]'::jsonb)::text || coalesce(p_asset_refs, '[]'::jsonb)::text);
  select * into v_command from public.order_creation_commands
    where actor_id = v_actor and idempotency_key = p_idempotency_key for update;
  if found then
    if v_command.request_hash <> v_hash then raise exception 'ORDER_IDEMPOTENCY_CONFLICT'; end if;
    if v_command.status = 'completed' and v_command.order_id is not null then
      select * into v_order from public.orders where id = v_command.order_id;
      return v_order;
    end if;
    raise exception 'ORDER_CREATION_IN_PROGRESS';
  end if;

  insert into public.order_creation_commands(actor_id, idempotency_key, request_hash)
    values(v_actor, p_idempotency_key, v_hash);
  v_client_id := nullif(p_order->>'client_id', '')::uuid;
  if v_client_id is null and jsonb_typeof(coalesce(p_client, 'null'::jsonb)) = 'object' then
    if nullif(trim(p_client->>'name'), '') is null or nullif(trim(p_client->>'phone'), '') is null then
      raise exception 'El nuevo cliente requiere nombre y teléfono.';
    end if;
    perform pg_advisory_xact_lock(hashtextextended(lower(trim(p_client->>'name')) || '|' || regexp_replace(p_client->>'phone', '\D', '', 'g'), 0));
    select c.id into v_client_id from public.clients c
      where c.deleted_at is null and lower(trim(c.name)) = lower(trim(p_client->>'name'))
        and regexp_replace(c.phone, '\D', '', 'g') = regexp_replace(p_client->>'phone', '\D', '', 'g')
      limit 1 for update;
    if v_client_id is null then
      insert into public.clients(name, phone, email, address, notes, created_by)
      values (trim(p_client->>'name'), trim(p_client->>'phone'), nullif(trim(p_client->>'email'), ''), nullif(trim(p_client->>'address'), ''), nullif(trim(p_client->>'notes'), ''), v_actor)
      returning id into v_client_id;
    end if;
  end if;
  if v_client_id is null or not exists (select 1 from public.clients c where c.id = v_client_id and c.deleted_at is null) then
    raise exception 'Cada orden debe tener un cliente registrado activo.';
  end if;

  v_order_id := coalesce(nullif(p_order->>'id', '')::uuid, gen_random_uuid());
  perform set_config('app.neonprint_order_command', 'on', true);
  insert into public.orders(id, client_id, client_name, client_contact, invoice_number, description, material,
    termination_type, order_type, order_design_type, delivery_date, status, payment_status, seller_id, created_by,
    order_file_url, preview_image, reference_images, updated_by)
  values (v_order_id, v_client_id, p_order->>'client_name', nullif(p_order->>'client_contact', ''), p_order->>'invoice_number',
    p_order->>'description', p_order->>'material', nullif(p_order->>'termination_type', ''), p_order->>'order_type',
    p_order->>'order_design_type', nullif(p_order->>'delivery_date', '')::date, 'Pending', 'Pending_Payment', v_actor, v_actor,
    p_order->>'order_file_url', p_order->>'preview_image', coalesce(p_order->'reference_images', '[]'::jsonb), v_actor)
  returning * into v_order;

  for v_file in select value from jsonb_array_elements(p_production_files) loop
    if nullif(trim(v_file->>'url'), '') is null or nullif(trim(v_file->>'public_label'), '') is null or nullif(trim(v_file->>'production_area_code'), '') is null then
      raise exception 'Archivo de producción inválido.';
    end if;
    if not exists (select 1 from public.production_areas where code = trim(v_file->>'production_area_code') and is_active = true) then
      raise exception 'Área de producción inválida.';
    end if;
    select public.normalize_production_material_names(array_agg(value)) into v_materials
      from jsonb_array_elements_text(coalesce(v_file->'material_names', '[]'::jsonb)) as item(value);
    v_termination := nullif(trim(v_file->>'termination_name'), '');
    insert into public.order_production_files(order_id, url, filename, public_label, production_area_code, material_names, termination_name, status, created_by, updated_by)
    values (v_order_id, trim(v_file->>'url'), coalesce(nullif(trim(v_file->>'filename'), ''), 'Archivo'), trim(v_file->>'public_label'), trim(v_file->>'production_area_code'), coalesce(v_materials, '{}'::text[]), v_termination, 'pending', v_actor, v_actor)
    on conflict (order_id, url) do update set filename = excluded.filename, public_label = excluded.public_label, production_area_code = excluded.production_area_code, material_names = case when coalesce(cardinality(excluded.material_names), 0) > 0 then excluded.material_names else order_production_files.material_names end, termination_name = coalesce(nullif(btrim(excluded.termination_name), ''), order_production_files.termination_name), updated_by = excluded.updated_by, updated_at = now();
  end loop;

  for v_asset in select value from jsonb_array_elements(coalesce(p_asset_refs, '[]'::jsonb)) loop
    if nullif(trim(v_asset->>'bucket'), '') is null or nullif(trim(v_asset->>'objectKey'), '') is null
       or (v_asset->>'objectKey') !~ ('^orders/' || v_order_id::text || '/')
       or coalesce(v_asset->>'category', '') not in ('design', 'preview', 'reference')
       or coalesce(v_asset->>'provider', '') not in ('supabase', 'r2')
       or (v_asset->>'provider') = 'supabase' and v_asset->>'bucket' not in ('order-docs', 'order-previews')
       or nullif(trim(v_asset->>'reservationId'), '') is null then
      raise exception 'Referencia de archivo previo inválida.';
    end if;
    select * into v_reservation from public.order_asset_preupload_reservations
      where id = nullif(v_asset->>'reservationId', '')::uuid and actor_id = v_actor and order_id = v_order_id and idempotency_key = p_idempotency_key
        and provider = v_asset->>'provider' and bucket = trim(v_asset->>'bucket') and object_key = trim(v_asset->>'objectKey') and category = v_asset->>'category'
        and status = 'reserved' and expires_at > now() for update;
    if not found then raise exception 'La reserva del archivo previo no es válida o expiró.'; end if;
    insert into public.order_files(order_id, provider, bucket, object_key, original_filename, content_type, size_bytes, category, status, uploaded_by)
      values(v_order_id, v_asset->>'provider', trim(v_asset->>'bucket'), trim(v_asset->>'objectKey'), nullif(trim(v_asset->>'originalFilename'), ''), nullif(trim(v_asset->>'contentType'), ''), nullif(v_asset->>'sizeBytes', '')::bigint, v_asset->>'category', 'uploaded', v_actor)
      on conflict(provider, bucket, object_key) do nothing;
    update public.order_asset_preupload_reservations set status = 'bound', bound_at = now() where id = v_reservation.id;
  end loop;

  update public.order_creation_commands set order_id = v_order_id, status = 'completed', updated_at = now() where actor_id = v_actor and idempotency_key = p_idempotency_key;
  insert into public.order_events(order_id, actor_id, event_type, changes) values (v_order.id, v_actor, 'semi_admin_order_created', jsonb_build_object('role', 'semi_admin', 'client_id', v_client_id, 'invoice_assignment_mode', v_order.invoice_assignment_mode));
  return v_order;
end;
$$;

create or replace function public.designer_update_full_order(
  p_order_id uuid,
  p_expected_updated_at timestamptz,
  p_changes jsonb,
  p_active_file_specs jsonb default '[]'::jsonb,
  p_new_production_files jsonb default '[]'::jsonb
) returns public.orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_order public.orders%rowtype;
  v_updated public.orders%rowtype;
  v_client public.clients%rowtype;
  v_key text;
  v_type text;
  v_role text;
  v_design_urls jsonb;
  v_next_urls jsonb;
  v_reference_urls jsonb;
  v_asset jsonb;
  v_url text;
  v_materials text[];
  v_preview text;
  v_delivery_date date;
  v_delivery_date_text text;
  v_changed_fields text[] := array[]::text[];
begin
  if v_actor is null or not exists (
    select 1 from public.profiles p
    where p.id = v_actor and p.role = 'designer'
      and coalesce(p.employment_status, true) and p.deleted_at is null
  ) then
    raise exception 'Solo Diseño activo puede editar órdenes.';
  end if;
  if p_order_id is null or p_expected_updated_at is null
     or jsonb_typeof(coalesce(p_changes, '{}'::jsonb)) <> 'object'
     or jsonb_typeof(coalesce(p_active_file_specs, '[]'::jsonb)) <> 'array'
     or jsonb_typeof(coalesce(p_new_production_files, '[]'::jsonb)) <> 'array' then
    raise exception 'ORDER_STALE';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'La orden no existe.'; end if;
  if v_order.updated_at is distinct from p_expected_updated_at then raise exception 'ORDER_STALE'; end if;
  if v_order.created_by is distinct from v_actor or v_order.designer_id is distinct from v_actor
     or v_order.status <> 'in_Design'
     or coalesce(v_order.is_archived, false)
     or coalesce(v_order.is_archived_designer, false)
     or v_order.operational_status = 'blocked' then
    raise exception 'La orden no está disponible para editar en Diseño.';
  end if;

  if p_changes ? 'material' or p_changes ? 'termination_type' then
    raise exception 'Material y terminación generales no se pueden editar desde Diseño.';
  end if;
  for v_key in select jsonb_object_keys(p_changes) loop
    if v_key not in (
      'client_id', 'order_type', 'description', 'delivery_date', 'material',
      'termination_type', 'order_design_type', 'order_file_url', 'preview_image',
      'reference_images'
    ) then
      raise exception 'Campo no permitido: %', v_key;
    end if;
  end loop;

  if not (p_changes ? 'client_id') or jsonb_typeof(p_changes->'client_id') <> 'string' then
    raise exception 'Selecciona un cliente registrado.';
  end if;
  select * into v_client from public.clients c
  where c.id = (p_changes->>'client_id')::uuid and c.deleted_at is null;
  if not found then raise exception 'El cliente seleccionado no está disponible.'; end if;

  v_type := coalesce(p_changes->>'order_design_type', v_order.order_design_type);
  if v_type not in ('INTERNAL_DESING', 'EXTERNAL_DESING') then raise exception 'La modalidad de diseño no es válida.'; end if;
  if v_type is distinct from v_order.order_design_type and exists (
    select 1 from public.order_events e where e.order_id = p_order_id and e.new_status = 'in_Quote'
  ) then
    raise exception 'La modalidad no se puede cambiar después del primer envío a Caja.';
  end if;
  if v_type = 'INTERNAL_DESING' and (
    p_changes ?| array['order_file_url', 'preview_image', 'reference_images']
    or jsonb_array_length(coalesce(p_active_file_specs, '[]'::jsonb)) > 0
    or jsonb_array_length(coalesce(p_new_production_files, '[]'::jsonb)) > 0
  ) then
    raise exception 'La edición de diseño interno no permite modificar archivos.';
  end if;
  v_role := case when v_type = 'EXTERNAL_DESING' then 'client_source' else 'internal_deliverable' end;

  if p_changes ? 'order_type' and (jsonb_typeof(p_changes->'order_type') <> 'string' or p_changes->>'order_type' not in ('normal', 'orden 911')) then
    raise exception 'El tipo de orden no es válido.';
  end if;
  if p_changes ? 'description' and (jsonb_typeof(p_changes->'description') <> 'string'
     or nullif(btrim(p_changes->>'description'), '') is null
     or char_length(btrim(p_changes->>'description')) > 5000) then
    raise exception 'La descripción debe tener entre 1 y 5000 caracteres.';
  end if;
  if p_changes ? 'material' and jsonb_typeof(p_changes->'material') not in ('string', 'null') then raise exception 'El material no es válido.'; end if;
  if p_changes ? 'material' and char_length(btrim(coalesce(p_changes->>'material', ''))) > 200 then raise exception 'El material supera el límite permitido.'; end if;
  if p_changes ? 'termination_type' and jsonb_typeof(p_changes->'termination_type') not in ('string', 'null') then raise exception 'La terminación no es válida.'; end if;
  if p_changes ? 'termination_type' and char_length(btrim(coalesce(p_changes->>'termination_type', ''))) > 200 then raise exception 'La terminación supera el límite permitido.'; end if;

  if p_changes ? 'delivery_date' then
    if jsonb_typeof(p_changes->'delivery_date') not in ('string', 'null') then raise exception 'La fecha de entrega no es válida.'; end if;
    v_delivery_date_text := nullif(btrim(p_changes->>'delivery_date'), '');
    if v_delivery_date_text is not null and v_delivery_date_text !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'La fecha de entrega debe tener formato AAAA-MM-DD.'; end if;
    if v_delivery_date_text is not null then
      begin v_delivery_date := v_delivery_date_text::date;
      exception when others then raise exception 'La fecha de entrega no es válida.'; end;
      if v_delivery_date_text is distinct from v_order.delivery_date
         and v_delivery_date < (now() at time zone 'America/Asuncion')::date then
        raise exception 'La fecha de entrega no puede ser anterior a hoy.';
      end if;
    end if;
  end if;

  begin
    v_design_urls := case
      when nullif(trim(coalesce(v_order.order_file_url, '')), '') is null then '[]'::jsonb
      when left(trim(v_order.order_file_url), 1) = '[' then v_order.order_file_url::jsonb
      else jsonb_build_array(v_order.order_file_url)
    end;
    v_next_urls := case when p_changes ? 'order_file_url' then p_changes->'order_file_url' else v_design_urls end;
    if jsonb_typeof(v_next_urls) = 'string' then v_next_urls := (v_next_urls #>> '{}')::jsonb; end if;
  exception when others then raise exception 'Los archivos de diseño no son válidos.';
  end;
  if jsonb_typeof(v_design_urls) <> 'array' or jsonb_typeof(v_next_urls) <> 'array'
     or exists (select 1 from jsonb_array_elements(v_next_urls) item where jsonb_typeof(item) <> 'string') then
    raise exception 'Los archivos de diseño no son válidos.';
  end if;
  if exists (select 1 from jsonb_array_elements_text(v_design_urls) old_item(value)
    where not exists (select 1 from jsonb_array_elements_text(v_next_urls) next_item(value) where next_item.value = old_item.value)) then
    raise exception 'Los archivos históricos no se pueden retirar desde este formulario.';
  end if;
  if exists (
    select 1 from jsonb_array_elements_text(v_next_urls) next_item(value)
    where not exists (select 1 from jsonb_array_elements_text(v_design_urls) old_item(value) where old_item.value = next_item.value)
      and (
        not exists (select 1 from jsonb_array_elements(p_new_production_files) manifest(value)
          where manifest.value->>'url' = next_item.value)
        or not exists (select 1 from public.order_files f where f.order_id = p_order_id
          and f.category = 'design' and f.status = 'uploaded' and f.deleted_at is null
          and f.bucket = 'order-docs' and f.object_key like ('orders/' || p_order_id::text || '/files/%')
          and (('r2://' || f.bucket || '/' || f.object_key) = next_item.value
            or ('supabase://' || f.bucket || '/' || f.object_key) = next_item.value))
      )
  ) then
    raise exception 'order_file_url contains an unregistered design asset';
  end if;

  for v_asset in select value from jsonb_array_elements(p_new_production_files) loop
    v_url := nullif(trim(v_asset->>'url'), '');
    if v_url is null or v_asset->>'design_asset_role' is distinct from v_role
       or nullif(trim(v_asset->>'public_label'), '') is null
       or nullif(trim(v_asset->>'production_area_code'), '') is null
       or not exists (select 1 from jsonb_array_elements_text(v_next_urls) item(value) where item.value = v_url)
       or not exists (select 1 from public.production_areas a where a.code = trim(v_asset->>'production_area_code') and a.is_active)
       or not exists (select 1 from public.order_files f where f.order_id = p_order_id
         and f.category = 'design' and f.status = 'uploaded' and f.deleted_at is null
         and f.bucket = 'order-docs' and f.object_key like ('orders/' || p_order_id::text || '/files/%')
         and (('r2://' || f.bucket || '/' || f.object_key) = v_url
           or ('supabase://' || f.bucket || '/' || f.object_key) = v_url)) then
      raise exception 'Archivo de diseño inválido o no asociado a la orden.';
    end if;
  end loop;

  if p_changes ? 'preview_image' then
    v_preview := nullif(trim(p_changes->>'preview_image'), '');
  else
    v_preview := nullif(trim(v_order.preview_image), '');
  end if;
  if v_preview is not null and not exists (
    select 1 from public.order_files f where f.order_id = p_order_id
      and f.category = 'preview' and f.status = 'uploaded' and f.deleted_at is null
      and f.bucket = 'order-previews' and f.object_key like ('orders/' || p_order_id::text || '/preview/%')
      and (('r2://' || f.bucket || '/' || f.object_key) = v_preview
        or ('supabase://' || f.bucket || '/' || f.object_key) = v_preview)
  ) then raise exception 'La imagen de orden de trabajo no tiene un registro seguro de almacenamiento.'; end if;

  v_reference_urls := case when p_changes ? 'reference_images' then p_changes->'reference_images' else coalesce(v_order.reference_images, '[]'::jsonb) end;
  if jsonb_typeof(v_reference_urls) <> 'array'
     or exists (select 1 from jsonb_array_elements(v_reference_urls) item where jsonb_typeof(item) <> 'string') then
    raise exception 'Las referencias no son válidas.';
  end if;
  if exists (select 1 from jsonb_array_elements_text(coalesce(v_order.reference_images, '[]'::jsonb)) old_item(value)
    where not exists (select 1 from jsonb_array_elements_text(v_reference_urls) next_item(value) where next_item.value = old_item.value)) then
    raise exception 'Las referencias históricas no se pueden retirar desde este formulario.';
  end if;
  if exists (select 1 from jsonb_array_elements_text(v_reference_urls) item(value)
    where not exists (select 1 from jsonb_array_elements_text(coalesce(v_order.reference_images, '[]'::jsonb)) old_item(value) where old_item.value = item.value)
      and not exists (select 1 from public.order_files f where f.order_id = p_order_id
        and f.category = 'reference' and f.status = 'uploaded' and f.deleted_at is null
        and (('r2://' || f.bucket || '/' || f.object_key) = item.value
          or ('supabase://' || f.bucket || '/' || f.object_key) = item.value))) then
    raise exception 'La referencia no tiene un registro seguro de almacenamiento.';
  end if;

  if v_type is distinct from v_order.order_design_type then
    update public.order_production_files
       set design_asset_role = 'reference', updated_by = v_actor, updated_at = now()
     where order_id = p_order_id and design_asset_role is distinct from 'reference';
  end if;

  for v_asset in select value from jsonb_array_elements(coalesce(p_active_file_specs, '[]'::jsonb)) loop
    v_url := nullif(trim(v_asset->>'url'), '');
    v_materials := '{}'::text[];
    if jsonb_typeof(v_asset->'material_names') = 'array' then
      select coalesce(public.normalize_production_material_names(array_agg(item.value)), '{}'::text[])
      into v_materials
      from jsonb_array_elements_text(v_asset->'material_names') as item(value)
      where nullif(btrim(item.value), '') is not null;
    end if;
    if v_url is null or not exists (
      select 1 from public.order_production_files pf
      where pf.order_id = p_order_id and pf.url = v_url
        and pf.design_asset_role = v_role
        and exists (select 1 from jsonb_array_elements_text(v_next_urls) item(value) where item.value = pf.url)
    ) then raise exception 'Un archivo activo ya no está disponible para editar.'; end if;
    if nullif(trim(v_asset->>'public_label'), '') is null
       or nullif(trim(v_asset->>'production_area_code'), '') is null then
      raise exception 'Cada archivo activo requiere nombre y área de producción.';
    end if;
    if not exists (select 1 from public.production_areas a where a.code = trim(v_asset->>'production_area_code') and a.is_active) then
      raise exception 'Selecciona un área de producción activa.';
    end if;
    update public.order_production_files set
      public_label = trim(v_asset->>'public_label'),
      production_area_code = trim(v_asset->>'production_area_code'),
      material_names = case when coalesce(cardinality(v_materials), 0) > 0 then v_materials else material_names end,
      termination_name = coalesce(nullif(trim(v_asset->>'termination_name'), ''), termination_name),
      updated_by = v_actor, updated_at = now()
    where order_id = p_order_id and url = v_url and design_asset_role = v_role;
  end loop;

  perform set_config('app.neonprint_order_command', 'on', true);
  update public.orders set
    client_id = v_client.id,
    client_name = v_client.name,
    client_contact = v_client.phone,
    order_type = case when p_changes ? 'order_type' then p_changes->>'order_type' else order_type end,
    description = case when p_changes ? 'description' then btrim(p_changes->>'description') else description end,
    delivery_date = case when p_changes ? 'delivery_date' then v_delivery_date_text else delivery_date end,
    material = case when p_changes ? 'material' then nullif(btrim(p_changes->>'material'), '') else material end,
    termination_type = case when p_changes ? 'termination_type' then nullif(btrim(p_changes->>'termination_type'), '') else termination_type end,
    order_design_type = v_type,
    order_file_url = v_next_urls::text,
    preview_image = v_preview,
    reference_images = v_reference_urls,
    updated_at = now(), updated_by = v_actor
  where id = p_order_id returning * into v_updated;

  for v_asset in select value from jsonb_array_elements(p_new_production_files) loop
    v_materials := '{}'::text[];
    if jsonb_typeof(v_asset->'material_names') = 'array' then
      select coalesce(public.normalize_production_material_names(array_agg(item.value)), '{}'::text[])
      into v_materials
      from jsonb_array_elements_text(v_asset->'material_names') as item(value)
      where nullif(btrim(item.value), '') is not null;
    end if;
    insert into public.order_production_files (
      order_id, order_file_id, url, filename, public_label, production_area_code, material_names,
      termination_name, design_asset_role, status, created_by, updated_by
    ) values (
      p_order_id,
      (select f.id from public.order_files f where f.order_id = p_order_id
        and f.category = 'design' and f.status = 'uploaded' and f.deleted_at is null
        and (('r2://' || f.bucket || '/' || f.object_key) = trim(v_asset->>'url')
          or ('supabase://' || f.bucket || '/' || f.object_key) = trim(v_asset->>'url')) limit 1),
      trim(v_asset->>'url'), coalesce(nullif(trim(v_asset->>'filename'), ''), 'Archivo'),
      trim(v_asset->>'public_label'), trim(v_asset->>'production_area_code'),
      coalesce(v_materials, '{}'::text[]),
      nullif(trim(v_asset->>'termination_name'), ''), v_role, 'pending', v_actor, v_actor
    ) on conflict (order_id, url) do update set
      filename = excluded.filename, public_label = excluded.public_label,
      production_area_code = excluded.production_area_code,
      material_names = case when coalesce(cardinality(v_materials), 0) > 0 then v_materials else order_production_files.material_names end,
      termination_name = coalesce(nullif(btrim(excluded.termination_name), ''), order_production_files.termination_name), design_asset_role = excluded.design_asset_role,
      updated_by = excluded.updated_by, updated_at = now();
  end loop;

  if v_order.client_id is distinct from v_updated.client_id then v_changed_fields := array_append(v_changed_fields, 'client_id'); end if;
  if v_order.order_type is distinct from v_updated.order_type then v_changed_fields := array_append(v_changed_fields, 'order_type'); end if;
  if v_order.description is distinct from v_updated.description then v_changed_fields := array_append(v_changed_fields, 'description'); end if;
  if v_order.delivery_date is distinct from v_updated.delivery_date then v_changed_fields := array_append(v_changed_fields, 'delivery_date'); end if;
  if v_order.material is distinct from v_updated.material then v_changed_fields := array_append(v_changed_fields, 'material'); end if;
  if v_order.termination_type is distinct from v_updated.termination_type then v_changed_fields := array_append(v_changed_fields, 'termination_type'); end if;
  if v_order.order_design_type is distinct from v_updated.order_design_type then v_changed_fields := array_append(v_changed_fields, 'order_design_type'); end if;
  if v_order.order_file_url is distinct from v_updated.order_file_url then v_changed_fields := array_append(v_changed_fields, 'design_files'); end if;
  if v_order.preview_image is distinct from v_updated.preview_image then v_changed_fields := array_append(v_changed_fields, 'preview_image'); end if;
  if v_order.reference_images is distinct from v_updated.reference_images then v_changed_fields := array_append(v_changed_fields, 'reference_images'); end if;
  insert into public.order_events(order_id, actor_id, event_type, old_status, new_status, changes)
  values (p_order_id, v_actor, 'designer_full_order_edited', v_order.status, v_updated.status,
    jsonb_build_object('fields', to_jsonb(v_changed_fields), 'design_mode_changed', v_order.order_design_type is distinct from v_updated.order_design_type));

  return v_updated;
end;
$$;

create or replace function public.assert_order_ready_for_quote(p_order_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders%rowtype;
  v_design_urls jsonb;
  v_active_role text;
begin
  select * into v_order from public.orders where id = p_order_id;
  if not found then raise exception 'La orden no existe.'; end if;
  v_active_role := case when v_order.order_design_type = 'EXTERNAL_DESING' then 'client_source' else 'internal_deliverable' end;
  if nullif(trim(coalesce(v_order.preview_image, '')), '') is null or not exists (
    select 1 from public.order_files f where f.order_id = p_order_id and f.category = 'preview'
      and f.status = 'uploaded' and f.deleted_at is null and f.bucket = 'order-previews'
      and f.object_key like ('orders/' || p_order_id::text || '/preview/%')
      and (('r2://' || f.bucket || '/' || f.object_key) = v_order.preview_image
        or ('supabase://' || f.bucket || '/' || f.object_key) = v_order.preview_image
        or (f.provider = 'supabase' and f.object_key = regexp_replace(v_order.preview_image,
          '^https?://[^/]+/storage/v1/object/(?:public|sign)/order-previews/([^?]+).*$', '\1')))
  ) then raise exception 'Falta una orden de trabajo válida. Adjuntala antes de enviar a Caja.'; end if;
  begin
    v_design_urls := case when nullif(trim(coalesce(v_order.order_file_url, '')), '') is null then '[]'::jsonb
      when left(trim(v_order.order_file_url), 1) = '[' then v_order.order_file_url::jsonb
      else jsonb_build_array(v_order.order_file_url) end;
  exception when others then raise exception 'Los archivos de diseño no son válidos.'; end;
  if jsonb_typeof(v_design_urls) <> 'array' or not exists (
    select 1 from jsonb_array_elements_text(v_design_urls) item(value)
    join public.order_production_files pf on pf.order_id = p_order_id and pf.url = item.value
      and pf.design_asset_role = v_active_role
    join public.order_files f on f.order_id = p_order_id and f.category = 'design'
      and f.status = 'uploaded' and f.deleted_at is null
      and (f.id = pf.order_file_id or ('r2://' || f.bucket || '/' || f.object_key) = pf.url
        or ('supabase://' || f.bucket || '/' || f.object_key) = pf.url)
  ) then raise exception 'Falta un archivo activo de diseño de la modalidad seleccionada.'; end if;
  if exists (
    select 1 from public.order_production_files pf where pf.order_id = p_order_id
      and pf.design_asset_role = v_active_role
      and (nullif(trim(coalesce(pf.public_label, '')), '') is null
        or nullif(trim(coalesce(pf.production_area_code, '')), '') is null)
  ) then raise exception 'Cada archivo activo debe tener nombre visible y área de Producción activa.'; end if;
end;
$$;

create or replace function public.can_send_order_to_production(
  p_order_id uuid,
  p_actor_id uuid default auth.uid()
) returns boolean language plpgsql security definer set search_path = '' stable as $$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_order public.orders%rowtype;
  v_asset_role text;
begin
  if v_actor is null or p_actor_id is distinct from v_actor then return false; end if;
  select * into v_order from public.orders where id = p_order_id;
  if not found or coalesce(v_order.is_archived, false) or coalesce(v_order.is_archived_quote, false)
     or coalesce(v_order.is_archived_designer, false) or v_order.operational_status = 'blocked'
     or v_order.status <> 'in_Quote' or v_order.payment_status not in ('pagado', 'parcial', 'credito')
     or v_order.production_authorized_at is null or v_order.production_authorized_by is null then return false; end if;
  v_asset_role := case when v_order.order_design_type = 'EXTERNAL_DESING' then 'client_source' else 'internal_deliverable' end;
  if not exists (select 1 from public.order_production_files f where f.order_id = p_order_id and f.design_asset_role = v_asset_role) then return false; end if;
  select p.role into v_role from public.profiles p where p.id = v_actor and coalesce(p.employment_status, true) and p.deleted_at is null;
  if v_role = 'admin' then return true; end if;
  if v_role = 'designer' then
    return v_order.designer_id = v_actor
      and (v_order.order_design_type = 'INTERNAL_DESING'
        or (v_order.order_design_type = 'EXTERNAL_DESING' and v_order.created_by = v_actor));
  end if;
  if v_role = 'seller' then return v_order.order_design_type = 'EXTERNAL_DESING' and (v_order.seller_id = v_actor or v_order.created_by = v_actor); end if;
  if v_role = 'semi_admin' then return public.semi_admin_can_operate_stage(p_order_id, 'quote', null); end if;
  return false;
end;
$$;

create or replace function public.send_order_to_production(p_order_id uuid, p_area_assignments jsonb)
returns public.orders language plpgsql security definer set search_path = '' as $$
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
$$;

create or replace function public.authorize_order_for_production(
  p_order_id uuid,
  p_expected_updated_at timestamptz
) returns public.orders
language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_profile_role text;
  v_order public.orders%rowtype;
  v_updated public.orders%rowtype;
  v_asset_role text;
  v_paid_payment_version timestamptz;
begin
  select p.role into v_profile_role
  from public.profiles p
  where p.id = v_actor and coalesce(p.employment_status, true) and p.deleted_at is null;
  if v_actor is null or v_profile_role is null or v_profile_role not in ('quote', 'admin') then
    raise exception 'Solo Caja o Administración pueden autorizar Producción.';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'La orden no existe.'; end if;
  if p_expected_updated_at is null or v_order.updated_at is distinct from p_expected_updated_at then
    raise exception 'ORDER_STALE';
  end if;
  if v_profile_role <> 'admin' and v_order.quote_id is distinct from v_actor then
    raise exception 'Solo la Caja responsable puede autorizar esta orden.';
  end if;
  if v_order.status <> 'in_Quote' or coalesce(v_order.is_archived, false)
     or coalesce(v_order.is_archived_admin, false) or coalesce(v_order.is_archived_designer, false)
     or coalesce(v_order.is_archived_quote, false) or coalesce(v_order.is_archived_production, false)
     or coalesce(v_order.is_archived_delivery, false) or v_order.operational_status = 'blocked' then
    raise exception 'La orden no está disponible para autorizar Producción.';
  end if;
  if v_order.payment_status not in ('pagado', 'parcial', 'credito') then
    raise exception 'El pago debe estar pagado, parcial o a crédito antes de autorizar Producción.';
  end if;

  if v_order.payment_status = 'pagado' then
    if nullif(btrim(coalesce(v_order.invoice_number, '')), '') is null then
      raise exception 'El pago confirmado requiere código de facturación y comprobante verificado o pago registrado por Caja.';
    end if;
    if v_order.invoice_payment is not null then
      if not public.quote_has_uploaded_payment_receipt(v_order.id, v_order.invoice_payment) then
        raise exception 'El comprobante registrado no es válido para esta orden.';
      end if;
    elsif v_order.invoice_payment is null then
      select case
        when e.changes->>'payment_version' ~ '^[0-9]+(\.[0-9]+)?$'
          then pg_catalog.to_timestamp((e.changes->>'payment_version')::double precision)
        else null
      end
      into v_paid_payment_version
      from public.order_events e
      join public.profiles actor on actor.id = e.actor_id
      where e.order_id = v_order.id
        and e.event_type = 'cashier_paid_without_receipt'
        and e.new_payment_status = 'pagado'
        and e.changes->>'source' in (
          'quote_save_cashier_payment',
          'quote_resolve_production_partial_payment_cashier',
          'settle_credit_orders'
        )
        and e.changes->>'invoice_number' = nullif(btrim(coalesce(v_order.invoice_number, '')), '')
        and e.changes->>'payment_version' ~ '^[0-9]+(\.[0-9]+)?$'
        and actor.role in ('quote', 'admin')
      order by case
        when e.changes->>'payment_version' ~ '^[0-9]+(\.[0-9]+)?$'
          then (e.changes->>'payment_version')::numeric
        else null
      end desc
      limit 1;

      if not public.order_has_cashier_confirmable_payment(v_order.id, v_order.invoice_number, v_order.invoice_payment, v_paid_payment_version) then
        raise exception 'El pago confirmado requiere código de facturación y comprobante verificado o pago registrado por Caja.';
      end if;
    end if;
  end if;

  v_asset_role := case when v_order.order_design_type = 'EXTERNAL_DESING' then 'client_source' else 'internal_deliverable' end;
  if not exists (
    select 1 from public.order_production_files f
    join public.production_areas a on a.code = f.production_area_code and a.is_active = true
    where f.order_id = p_order_id and f.design_asset_role = v_asset_role
  ) then
    raise exception 'La orden requiere al menos un archivo activo clasificado para Producción.';
  end if;
  if exists (
    select 1 from public.order_production_files f
    left join public.production_areas a on a.code = f.production_area_code and a.is_active = true
    where f.order_id = p_order_id and f.design_asset_role = v_asset_role
      and a.code is null
  ) then
    raise exception 'Cada archivo activo requiere un área de Producción activa antes de autorizar.';
  end if;
  if v_order.production_authorized_at is not null then return v_order; end if;

  perform pg_catalog.set_config('app.neonprint_order_command', 'on', true);
  perform pg_catalog.set_config('app.neonprint_production_authorization', 'on', true);
  update public.orders
  set production_authorized_at = now(), production_authorized_by = v_actor,
      updated_at = now(), updated_by = v_actor
  where id = p_order_id returning * into v_updated;
  insert into public.order_events(order_id, actor_id, event_type, changes)
  values (p_order_id, v_actor, 'production_authorized', pg_catalog.jsonb_build_object('payment_status', v_updated.payment_status));
  perform public.notify_many(
    array_remove(array[
      case when v_updated.order_design_type = 'INTERNAL_DESING' or (v_updated.order_design_type = 'EXTERNAL_DESING' and v_updated.created_by = v_updated.designer_id) then v_updated.designer_id else null end,
      case when v_updated.order_design_type = 'EXTERNAL_DESING' and v_updated.created_by is distinct from v_updated.designer_id then coalesce(v_updated.seller_id, v_updated.created_by) else null end,
      v_actor
    ], null),
    'order_assigned', 'Orden autorizada para Producción',
    'La orden #' || substring(p_order_id::text, 1, 8) || ' fue autorizada y está lista para que el responsable operativo la envíe a Producción.', p_order_id,
    pg_catalog.jsonb_build_object('event_kind', 'production_authorized', 'status', v_updated.status, 'authorized_by', v_actor)
  );
  return v_updated;
end;
$$;

create or replace function public.semi_admin_get_order_command_catalog(p_order_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_order public.orders%rowtype;
  v_catalog jsonb;
  v_actions jsonb;
  v_ready boolean;
  v_asset_role text;
begin
  v_catalog := public.semi_admin_get_order_command_catalog_before_cashier_routing(p_order_id);
  select * into v_order from public.orders where id = p_order_id;
  if not found then return v_catalog; end if;
  v_asset_role := case when v_order.order_design_type = 'EXTERNAL_DESING' then 'client_source' else 'internal_deliverable' end;
  v_actions := coalesce(v_catalog->'actions', '[]'::jsonb);
  select coalesce(jsonb_agg(action.value), '[]'::jsonb) into v_actions
  from jsonb_array_elements(v_actions) action(value)
  where action.value->>'key' not in ('register_payment', 'set_payment', 'mark_credit', 'grant_credit', 'payment_operations', 'route_production');
  select exists (select 1 from public.order_production_files f where f.order_id = p_order_id and f.design_asset_role = v_asset_role)
    and not exists (
      select 1 from public.order_production_files f left join public.production_areas a on a.code = f.production_area_code and a.is_active = true
      where f.order_id = p_order_id and f.design_asset_role = v_asset_role
        and a.code is null
    ) into v_ready;
  if not coalesce((v_catalog->>'locked')::boolean, false) and v_actor is not null
     and v_order.status = 'in_Quote' and v_order.payment_status in ('pagado', 'parcial', 'credito')
     and v_order.production_authorized_at is not null and v_order.production_authorized_by is not null
     and not coalesce(v_order.is_archived, false) and not coalesce(v_order.is_archived_admin, false)
     and not coalesce(v_order.is_archived_quote, false) and not coalesce(v_order.is_archived_designer, false)
     and not coalesce(v_order.is_archived_production, false) and not coalesce(v_order.is_archived_delivery, false)
     and v_order.operational_status is distinct from 'blocked' and v_ready
     and public.semi_admin_is_order_routing_responsible(p_order_id, v_actor) then
    v_actions := v_actions || jsonb_build_array(jsonb_build_object('key', 'route_production', 'title', 'Enviar a Producción'));
  end if;
  v_catalog := jsonb_set(v_catalog, '{actions}', v_actions, true);
  return v_catalog;
end;
$$;

revoke all on function public.save_order_production_file_specifications(uuid, timestamptz, jsonb) from public, anon;
grant execute on function public.save_order_production_file_specifications(uuid, timestamptz, jsonb) to authenticated;
revoke all on function public.semi_admin_create_order_with_client(uuid, jsonb, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.semi_admin_create_order_with_client(uuid, jsonb, jsonb, jsonb, jsonb) to authenticated;
revoke all on function public.designer_update_full_order(uuid, timestamptz, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.designer_update_full_order(uuid, timestamptz, jsonb, jsonb, jsonb) to authenticated;
revoke all on function public.assert_order_ready_for_quote(uuid) from public, anon, authenticated;
revoke all on function public.can_send_order_to_production(uuid, uuid) from public, anon;
grant execute on function public.can_send_order_to_production(uuid, uuid) to authenticated;
revoke all on function public.send_order_to_production(uuid, jsonb) from public, anon;
grant execute on function public.send_order_to_production(uuid, jsonb) to authenticated;
revoke all on function public.authorize_order_for_production(uuid, timestamptz) from public, anon;
grant execute on function public.authorize_order_for_production(uuid, timestamptz) to authenticated;
revoke all on function public.semi_admin_get_order_command_catalog(uuid) from public, anon;
grant execute on function public.semi_admin_get_order_command_catalog(uuid) to authenticated;

notify pgrst, 'reload schema';

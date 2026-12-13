-- Keep orders.delivery_date text-typed in the designer edit RPC; parse separately for date validation.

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
       or nullif(trim(v_asset->>'termination_name'), '') is null
       or not exists (select 1 from jsonb_array_elements_text(v_next_urls) item(value) where item.value = v_url)
       or not exists (select 1 from public.production_areas a where a.code = trim(v_asset->>'production_area_code') and a.is_active)
       or exists (select 1 from jsonb_array_elements_text(coalesce(v_asset->'material_names', '[]'::jsonb)) item(value)
         where not exists (select 1 from public.materials m where m.production_area_code = trim(v_asset->>'production_area_code') and m.name = item.value))
       or not exists (select 1 from public.production_terminations t where t.production_area_code = trim(v_asset->>'production_area_code') and t.name = trim(v_asset->>'termination_name'))
       or not exists (select 1 from public.order_files f where f.order_id = p_order_id
         and f.category = 'design' and f.status = 'uploaded' and f.deleted_at is null
         and f.bucket = 'order-docs' and f.object_key like ('orders/' || p_order_id::text || '/files/%')
         and (('r2://' || f.bucket || '/' || f.object_key) = v_url
           or ('supabase://' || f.bucket || '/' || f.object_key) = v_url)) then
      raise exception 'Archivo de diseño inválido o no asociado a la orden.';
    end if;
    if jsonb_typeof(coalesce(v_asset->'material_names', '[]'::jsonb)) <> 'array'
       or jsonb_array_length(coalesce(v_asset->'material_names', '[]'::jsonb)) = 0 then
      raise exception 'Cada archivo requiere al menos un material.';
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
    if v_url is null or not exists (
      select 1 from public.order_production_files pf
      where pf.order_id = p_order_id and pf.url = v_url
        and pf.design_asset_role = v_role
        and exists (select 1 from jsonb_array_elements_text(v_next_urls) item(value) where item.value = pf.url)
    ) then raise exception 'Un archivo activo ya no está disponible para editar.'; end if;
    if nullif(trim(v_asset->>'public_label'), '') is null
       or nullif(trim(v_asset->>'production_area_code'), '') is null
       or jsonb_typeof(coalesce(v_asset->'material_names', '[]'::jsonb)) <> 'array'
       or jsonb_array_length(coalesce(v_asset->'material_names', '[]'::jsonb)) = 0
       or nullif(trim(v_asset->>'termination_name'), '') is null then
      raise exception 'Cada archivo activo requiere nombre, área, materiales y terminación.';
    end if;
    if not exists (select 1 from public.production_areas a where a.code = trim(v_asset->>'production_area_code') and a.is_active)
       or exists (select 1 from jsonb_array_elements_text(v_asset->'material_names') item(value)
         where not exists (select 1 from public.materials m where m.production_area_code = trim(v_asset->>'production_area_code') and m.name = item.value))
       or not exists (select 1 from public.production_terminations t where t.production_area_code = trim(v_asset->>'production_area_code') and t.name = trim(v_asset->>'termination_name')) then
      raise exception 'El área, los materiales y la terminación deben pertenecer al catálogo activo.';
    end if;
    update public.order_production_files set
      public_label = trim(v_asset->>'public_label'),
      production_area_code = trim(v_asset->>'production_area_code'),
      material_names = array(select jsonb_array_elements_text(v_asset->'material_names')),
      termination_name = trim(v_asset->>'termination_name'),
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
      array(select jsonb_array_elements_text(v_asset->'material_names')),
      trim(v_asset->>'termination_name'), v_role, 'pending', v_actor, v_actor
    ) on conflict (order_id, url) do update set
      filename = excluded.filename, public_label = excluded.public_label,
      production_area_code = excluded.production_area_code, material_names = excluded.material_names,
      termination_name = excluded.termination_name, design_asset_role = excluded.design_asset_role,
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

revoke all on function public.designer_update_full_order(uuid, timestamptz, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.designer_update_full_order(uuid, timestamptz, jsonb, jsonb, jsonb) to authenticated;


-- Designer records the tracking label and production area here. Material and
-- termination remain optional only for the assigned Designer on design-stage
-- orders; other existing callers retain the four-field validation.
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
  v_allow_missing_specs boolean := false;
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

  v_allow_missing_specs := v_order.designer_id = v_actor
    and v_order.status = 'in_Design'
    and not coalesce(v_order.is_archived, false)
    and not coalesce(v_order.is_archived_designer, false)
    and exists (
      select 1 from public.profiles p
      where p.id = v_actor and p.role = 'designer'
        and coalesce(p.employment_status, true) and p.deleted_at is null
    );

  perform set_config('app.neonprint_order_command', 'on', true);
  for v_spec in select value from jsonb_array_elements(p_specifications) loop
    v_url := nullif(trim(v_spec->>'url'), '');
    v_area := nullif(trim(v_spec->>'production_area_code'), '');
    v_public_label := nullif(trim(v_spec->>'public_label'), '');
    v_termination := nullif(trim(v_spec->>'termination_name'), '');
    if v_url is null then
      raise exception 'Cada archivo debe tener área, material y terminación.';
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
       or (v_allow_missing_specs and nullif(trim(coalesce(v_public_label, v_existing_public_label)), '') is null)
       or (not v_allow_missing_specs and (v_termination is null or cardinality(v_materials) = 0)) then
      raise exception 'Cada archivo debe tener área, material y terminación.';
    end if;
    if not exists (select 1 from public.production_areas where code = v_area and is_active) then
      raise exception 'Selecciona un área de producción activa.';
    end if;

    update public.order_production_files
    set public_label = coalesce(v_public_label, public_label),
        production_area_code = v_area,
        material_names = case
          when v_allow_missing_specs and coalesce(cardinality(v_materials), 0) = 0 then material_names
          else v_materials
        end,
        termination_name = case
          when v_allow_missing_specs and v_termination is null then termination_name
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

revoke all on function public.save_order_production_file_specifications(uuid, timestamptz, jsonb) from public, anon;
grant execute on function public.save_order_production_file_specifications(uuid, timestamptz, jsonb) to authenticated;

-- Preserve the Designer-specific actor, assignment, stage, archive and active
-- quote guards. Inline the shared readiness checks so this command can require
-- active-mode files, voucher, label and area without changing shared consumers.
create or replace function public.designer_send_order_to_quote(
  p_order_id uuid,
  p_quote_id uuid
)
returns public.orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_order public.orders%rowtype;
  v_updated public.orders%rowtype;
  v_file_urls jsonb;
  v_active_role text;
begin
  if v_actor is null or not exists (
    select 1 from public.profiles p
    where p.id = v_actor and p.role = 'designer'
      and coalesce(p.employment_status, true) and p.deleted_at is null
  ) then
    raise exception 'Solo Diseño activo puede enviar a Caja.';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found
     or v_order.designer_id is distinct from v_actor
     or v_order.status <> 'in_Design'
     or coalesce(v_order.is_archived, false)
     or coalesce(v_order.is_archived_designer, false) then
    raise exception 'La orden no está disponible en Diseño.';
  end if;
  if not exists (
    select 1 from public.profiles p
    where p.id = p_quote_id and p.role = 'quote'
      and coalesce(p.employment_status, true) and p.deleted_at is null
  ) then
    raise exception 'Caja no disponible.';
  end if;

  v_active_role := case when v_order.order_design_type = 'EXTERNAL_DESING'
    then 'client_source' else 'internal_deliverable' end;
  if nullif(trim(coalesce(v_order.preview_image, '')), '') is null or not exists (
    select 1 from public.order_files f
    where f.order_id = p_order_id and f.category = 'preview'
      and f.status = 'uploaded' and f.deleted_at is null and f.bucket = 'order-previews'
      and f.object_key like ('orders/' || p_order_id::text || '/preview/%')
      and (('r2://' || f.bucket || '/' || f.object_key) = v_order.preview_image
        or ('supabase://' || f.bucket || '/' || f.object_key) = v_order.preview_image
        or (f.provider = 'supabase' and f.object_key = regexp_replace(
          v_order.preview_image,
          '^https?://[^/]+/storage/v1/object/(?:public|sign)/order-previews/([^?]+).*$', '\1')))
  ) then
    raise exception 'Falta una orden de trabajo válida. Adjuntala antes de enviar a Caja.';
  end if;

  begin
    v_file_urls := case
      when nullif(trim(coalesce(v_order.order_file_url, '')), '') is null then '[]'::jsonb
      when left(trim(v_order.order_file_url), 1) = '[' then v_order.order_file_url::jsonb
      else jsonb_build_array(v_order.order_file_url)
    end;
  exception when others then
    raise exception 'Los archivos de diseño no son válidos.';
  end;
  if jsonb_typeof(v_file_urls) <> 'array' or not exists (
    select 1 from jsonb_array_elements_text(v_file_urls) item(value)
    join public.order_production_files pf
      on pf.order_id = p_order_id and pf.url = item.value and pf.design_asset_role = v_active_role
    join public.order_files f
      on f.order_id = p_order_id and f.category = 'design'
        and f.status = 'uploaded' and f.deleted_at is null
        and (f.id = pf.order_file_id
          or ('r2://' || f.bucket || '/' || f.object_key) = pf.url
          or ('supabase://' || f.bucket || '/' || f.object_key) = pf.url)
  ) then
    raise exception 'Falta un archivo activo de diseño de la modalidad seleccionada.';
  end if;

  if exists (
    select 1 from public.order_production_files pf
    where pf.order_id = p_order_id and pf.design_asset_role = v_active_role
      and (nullif(trim(coalesce(pf.public_label, '')), '') is null
        or nullif(trim(coalesce(pf.production_area_code, '')), '') is null)
  ) then
    raise exception 'Cada archivo activo debe tener nombre visible y área.';
  end if;

  perform set_config('app.neonprint_order_command', 'on', true);
  update public.orders
  set status = 'in_Quote', quote_id = p_quote_id, return_reason = null,
      returned_to_designer_at = null, updated_at = now(), updated_by = v_actor
  where id = p_order_id returning * into v_updated;
  return v_updated;
end;
$$;

revoke all on function public.designer_send_order_to_quote(uuid, uuid) from public, anon;
grant execute on function public.designer_send_order_to_quote(uuid, uuid) to authenticated;

notify pgrst, 'reload schema';

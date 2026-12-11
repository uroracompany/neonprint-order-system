-- Designer file edits are serialized per order, but use canonical order_files
-- identity and a per-file URL precondition so unrelated concurrent uploads do
-- not invalidate one another.
create or replace function public.designer_mutate_order_file(
  p_order_id uuid,
  p_action text,
  p_file_id uuid default null,
  p_order_file_id uuid default null,
  p_expected_url text default null,
  p_area_code text default null,
  p_assigned_to uuid default null
)
returns public.orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_order public.orders%rowtype;
  v_file public.order_production_files%rowtype;
  v_new_file public.order_files%rowtype;
  v_updated public.orders%rowtype;
  v_urls jsonb;
  v_next_urls jsonb;
  v_url text;
  v_area text;
  v_area_target text;
  v_producer_role text;
  v_existing_owner uuid;
  v_area_owner uuid;
  v_closed boolean;
begin
  if p_order_id is null or p_action is null or p_action not in ('add', 'replace', 'remove', 'area') then
    raise exception 'La solicitud de archivo no es válida.';
  end if;
  if v_actor is null or not exists (
    select 1 from public.profiles p
    where p.id = v_actor and p.role = 'designer'
      and coalesce(p.employment_status, true) and p.deleted_at is null
  ) then
    raise exception 'Solo Diseño activo puede administrar archivos.';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found or v_order.designer_id is distinct from v_actor
     or coalesce(v_order.is_archived, false)
     or coalesce(v_order.is_archived_admin, false)
     or coalesce(v_order.is_archived_designer, false)
     or v_order.operational_status = 'blocked' then
    raise exception 'La orden no está disponible para Diseño.';
  end if;

  v_closed := v_order.status in ('in_Completed', 'in_Delivered', 'cancelled');
  begin
    v_urls := case
      when nullif(trim(coalesce(v_order.order_file_url, '')), '') is null then '[]'::jsonb
      when left(trim(v_order.order_file_url), 1) = '[' then v_order.order_file_url::jsonb
      else jsonb_build_array(v_order.order_file_url)
    end;
  exception when others then
    raise exception 'Los archivos actuales de la orden no son válidos.';
  end;
  if jsonb_typeof(v_urls) <> 'array' or exists (
    select 1 from jsonb_array_elements(v_urls) item where jsonb_typeof(item) <> 'string'
  ) then
    raise exception 'Los archivos actuales de la orden no son válidos.';
  end if;

  -- A committed replacement may be retried after the client loses its ACK;
  -- recognize the canonical upload before looking for the now-replaced row.
  if p_action = 'replace' and p_file_id is not null and p_order_file_id is not null
     and exists (
       select 1 from public.order_files f
       join public.order_production_files pf
         on pf.order_id = p_order_id and pf.order_file_id = f.id
       where f.id = p_order_file_id and f.order_id = p_order_id
         and f.category = 'design' and f.status = 'uploaded'
         and f.deleted_at is null and f.uploaded_by = v_actor
         and f.bucket = 'order-docs'
         and f.object_key like ('orders/' || p_order_id::text || '/%')
     ) then
    return v_order;
  end if;

  if p_action in ('replace', 'remove', 'area') then
    if p_file_id is null or nullif(trim(coalesce(p_expected_url, '')), '') is null then
      raise exception 'ORDER_STALE';
    end if;
    select * into v_file from public.order_production_files
    where id = p_file_id and order_id = p_order_id for update;
    if not found or v_file.url is distinct from p_expected_url then
      raise exception 'ORDER_STALE';
    end if;
    if not exists (
      select 1 from public.order_files f
      where f.order_id = p_order_id and f.category = 'design'
        and f.status = 'uploaded' and f.deleted_at is null
        and f.bucket = 'order-docs'
        and f.object_key like ('orders/' || p_order_id::text || '/%')
        and (f.id = v_file.order_file_id
          or ('r2://' || f.bucket || '/' || f.object_key) = v_file.url
          or ('supabase://' || f.bucket || '/' || f.object_key) = v_file.url)
    ) then
      raise exception 'El archivo no tiene un registro seguro de almacenamiento.';
    end if;
    if not exists (
      select 1 from jsonb_array_elements_text(v_urls) item(value) where item.value = v_file.url
    ) then
      raise exception 'El archivo no está asociado a la orden.';
    end if;
  end if;

  if p_action in ('add', 'replace') then
    if p_order_file_id is null then
      raise exception 'Falta el archivo subido.';
    end if;
    select * into v_new_file from public.order_files f
    where f.id = p_order_file_id and f.order_id = p_order_id
      and f.category = 'design' and f.status = 'uploaded' and f.deleted_at is null
      and f.uploaded_by = v_actor and f.bucket = 'order-docs'
      and f.object_key like ('orders/' || p_order_id::text || '/%')
    for update;
    if not found then
      raise exception 'El archivo subido no pertenece a esta orden.';
    end if;
    v_url := case when v_new_file.provider = 'r2'
      then 'r2://' || v_new_file.bucket || '/' || v_new_file.object_key
      else 'supabase://' || v_new_file.bucket || '/' || v_new_file.object_key end;
    if p_action = 'replace' and v_url = v_file.url then
      raise exception 'El archivo nuevo debe ser distinto al reemplazado.';
    end if;

    -- An acknowledged retry is a no-op; the canonical file ID is the
    -- idempotency key, so it cannot create a second operational row or event.
    if exists (select 1 from public.order_production_files pf
      where pf.order_id = p_order_id and pf.order_file_id = p_order_file_id) then
      return v_order;
    end if;
  end if;

  v_area_target := case
    when p_action = 'area' then p_area_code
    when p_action = 'add' then p_area_code
    when p_action = 'replace' then coalesce(p_area_code, v_file.production_area_code)
    else null
  end;
  if v_area_target is not null then
    select pa.producer_role into v_producer_role
    from public.production_areas pa
    where pa.code = v_area_target and pa.is_active
    for share;
    if not found or v_producer_role is null then
      raise exception 'Selecciona un área de Producción activa.';
    end if;

    select opa.assigned_to into v_existing_owner
    from public.order_production_assignments opa
    where opa.order_id = p_order_id and opa.production_area_code = v_area_target
    for update;
    if found and exists (
      select 1 from public.profiles p
      where p.id = v_existing_owner and p.role = v_producer_role
        and coalesce(p.employment_status, true) and p.deleted_at is null
    ) then
      -- Never replace a valid area owner with a user supplied by the client.
      v_area_owner := v_existing_owner;
    else
      if p_assigned_to is null then
        raise exception 'PRODUCTION_ASSIGNEE_REQUIRED';
      end if;
      select p.id into v_area_owner
      from public.profiles p
      where p.id = p_assigned_to and p.role = v_producer_role
        and coalesce(p.employment_status, true) and p.deleted_at is null
      for share;
      if not found then
        raise exception 'El responsable seleccionado no pertenece al área o no está activo.';
      end if;

      -- Upsert repairs a stale assignment, while preserving a valid owner if
      -- another authorized command created one concurrently.
      insert into public.order_production_assignments(
        order_id, production_area_code, assigned_to, assigned_by
      ) values (p_order_id, v_area_target, v_area_owner, v_actor)
      on conflict (order_id, production_area_code) do update set
        assigned_to = case when exists (
          select 1 from public.profiles p
          where p.id = order_production_assignments.assigned_to
            and p.role = v_producer_role
            and coalesce(p.employment_status, true) and p.deleted_at is null
        ) then order_production_assignments.assigned_to else excluded.assigned_to end,
        assigned_by = case when exists (
          select 1 from public.profiles p
          where p.id = order_production_assignments.assigned_to
            and p.role = v_producer_role
            and coalesce(p.employment_status, true) and p.deleted_at is null
        ) then order_production_assignments.assigned_by else excluded.assigned_by end,
        updated_at = now()
      returning assigned_to into v_area_owner;
    end if;
  end if;

  if p_action = 'area' then
    if nullif(trim(coalesce(p_area_code, '')), '') is null then
      raise exception 'Selecciona un área de Producción activa.';
    end if;
    update public.order_production_files pf
    set production_area_code = p_area_code,
        assigned_to = v_area_owner,
        updated_by = v_actor, updated_at = now()
    where pf.id = p_file_id and pf.order_id = p_order_id;
    delete from public.order_production_assignments opa
    where opa.order_id = p_order_id and opa.production_area_code = v_file.production_area_code
      and not exists (select 1 from public.order_production_files pf
        where pf.order_id = p_order_id and pf.production_area_code = v_file.production_area_code);
    update public.orders set updated_at = now(), updated_by = v_actor
    where id = p_order_id returning * into v_updated;
    insert into public.order_events(order_id, actor_id, event_type, old_status, new_status, changes)
    values (p_order_id, v_actor, 'designer_file_area_changed', v_order.status, v_updated.status,
      jsonb_build_object('file_id', v_file.id, 'filename', v_file.filename,
        'old_area', v_file.production_area_code, 'area', p_area_code));
    return v_updated;
  end if;

  if p_action = 'add' then
    v_next_urls := case when v_urls @> jsonb_build_array(v_url) then v_urls else v_urls || jsonb_build_array(v_url) end;
    perform set_config('app.neonprint_order_command', 'on', true);
    perform set_config('app.neonprint_skip_legacy_order_file_sync', 'on', true);
    update public.orders set order_file_url = v_next_urls::text,
      updated_at = now(), updated_by = v_actor where id = p_order_id returning * into v_updated;
    insert into public.order_production_files(
      order_id, order_file_id, url, filename, public_label, production_area_code,
      status, created_by, updated_by, assigned_to
    ) values (
      p_order_id, v_new_file.id, v_url, v_new_file.original_filename,
      v_new_file.original_filename, p_area_code, 'pending', v_actor, v_actor,
      v_area_owner
    ) on conflict (order_id, url) do update set
      order_file_id = excluded.order_file_id,
      filename = excluded.filename,
      public_label = coalesce(nullif(trim(order_production_files.public_label), ''), excluded.public_label),
      production_area_code = coalesce(order_production_files.production_area_code, excluded.production_area_code),
      updated_by = v_actor, updated_at = now();
    insert into public.order_events(order_id, actor_id, event_type, old_status, new_status, changes)
    values (p_order_id, v_actor, 'designer_file_added', v_order.status, v_updated.status,
      jsonb_build_object('file_id', p_order_file_id, 'filename', v_new_file.original_filename,
        'area', p_area_code));
    return v_updated;
  end if;

  if p_action = 'replace' then
    -- The replacement receives a new operational ID. Late Production actions
    -- against the previous ID can no longer complete the replacement.
    delete from public.order_production_files where id = v_file.id and order_id = p_order_id;
    select coalesce(jsonb_agg(to_jsonb(item.value)), '[]'::jsonb) into v_next_urls
    from jsonb_array_elements_text(v_urls) item(value) where item.value <> v_file.url;
    v_next_urls := case when v_next_urls @> jsonb_build_array(v_url) then v_next_urls else v_next_urls || jsonb_build_array(v_url) end;
    perform set_config('app.neonprint_order_command', 'on', true);
    perform set_config('app.neonprint_skip_legacy_order_file_sync', 'on', true);
    update public.orders set order_file_url = v_next_urls::text,
      updated_at = now(), updated_by = v_actor where id = p_order_id returning * into v_updated;
    insert into public.order_production_files(
      order_id, order_file_id, url, filename, public_label, production_area_code,
      material_names, termination_name, status, created_by, updated_by, assigned_to
    ) values (
      p_order_id, v_new_file.id, v_url, v_new_file.original_filename,
      coalesce(nullif(trim(v_file.public_label), ''), v_new_file.original_filename),
      coalesce(p_area_code, v_file.production_area_code), v_file.material_names,
      v_file.termination_name, 'pending',
      v_actor, v_actor, v_area_owner
    ) on conflict (order_id, url) do update set
      order_file_id = excluded.order_file_id,
      filename = excluded.filename,
      public_label = excluded.public_label,
      production_area_code = excluded.production_area_code,
      material_names = excluded.material_names,
      termination_name = excluded.termination_name,
      status = 'pending', started_at = null, completed_at = null,
      assigned_to = excluded.assigned_to, updated_by = v_actor, updated_at = now();
    if v_file.production_area_code is distinct from coalesce(p_area_code, v_file.production_area_code) then
      delete from public.order_production_assignments opa
      where opa.order_id = p_order_id and opa.production_area_code = v_file.production_area_code
        and not exists (select 1 from public.order_production_files pf
          where pf.order_id = p_order_id and pf.production_area_code = v_file.production_area_code);
    end if;
    perform public.enqueue_admin_order_asset_deletion(p_order_id, v_file.url, 'order-docs');
    insert into public.order_events(order_id, actor_id, event_type, old_status, new_status, changes)
    values (p_order_id, v_actor, 'designer_file_replaced', v_order.status, v_updated.status,
      jsonb_build_object('file_id', p_file_id, 'order_file_id', p_order_file_id,
        'filename', v_new_file.original_filename, 'old_area', v_file.production_area_code,
        'area', coalesce(p_area_code, v_file.production_area_code), 'closed_order', v_closed));
    return v_updated;
  end if;

  -- Remove only detaches design assets. Storage cleanup is deferred through
  -- the existing transactional outbox.
  perform public.enqueue_admin_order_asset_deletion(p_order_id, v_file.url, 'order-docs');
  delete from public.order_production_files where id = v_file.id and order_id = p_order_id;
  select coalesce(jsonb_agg(to_jsonb(item.value)), '[]'::jsonb) into v_next_urls
  from jsonb_array_elements_text(v_urls) item(value) where item.value <> v_file.url;
  perform set_config('app.neonprint_order_command', 'on', true);
  perform set_config('app.neonprint_skip_legacy_order_file_sync', 'on', true);
  update public.orders set order_file_url = v_next_urls::text,
    updated_at = now(), updated_by = v_actor where id = p_order_id returning * into v_updated;
  delete from public.order_production_assignments opa
  where opa.order_id = p_order_id and opa.production_area_code = v_file.production_area_code
    and not exists (select 1 from public.order_production_files pf
      where pf.order_id = p_order_id and pf.production_area_code = v_file.production_area_code);
  insert into public.order_events(order_id, actor_id, event_type, old_status, new_status, changes)
  values (p_order_id, v_actor, 'designer_file_removed', v_order.status, v_updated.status,
    jsonb_build_object('file_id', p_file_id, 'filename', v_file.filename,
      'area', v_file.production_area_code));
  return v_updated;
end;
$$;

revoke all on function public.designer_mutate_order_file(uuid, text, uuid, uuid, text, text, uuid) from public, anon;
grant execute on function public.designer_mutate_order_file(uuid, text, uuid, uuid, text, text, uuid) to authenticated;

-- Caja remains gated by a persisted, canonical design deliverable with an
-- active Production area. Voucher/preview is intentionally not part of this
-- predicate, and older files without areas remain editable and removable.
create or replace function public.designer_send_order_to_quote_with_files(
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
begin
  if v_actor is null or not exists (
    select 1 from public.profiles p
    where p.id = v_actor and p.role = 'designer'
      and coalesce(p.employment_status, true) and p.deleted_at is null
  ) then
    raise exception 'Solo Diseño activo puede enviar a Caja.';
  end if;
  select * into v_order from public.orders where id = p_order_id for update;
  if not found or v_order.designer_id is distinct from v_actor
     or v_order.status <> 'in_Design'
     or coalesce(v_order.is_archived, false)
     or coalesce(v_order.is_archived_designer, false) then
    raise exception 'La orden no está disponible en Diseño.';
  end if;
  if not exists (
    select 1 from public.profiles p where p.id = p_quote_id and p.role = 'quote'
      and coalesce(p.employment_status, true) and p.deleted_at is null
  ) then
    raise exception 'Caja no disponible.';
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
  if jsonb_typeof(v_file_urls) <> 'array' or exists (
    select 1 from jsonb_array_elements(v_file_urls) item where jsonb_typeof(item) <> 'string'
  ) or not exists (
    select 1 from jsonb_array_elements_text(v_file_urls) item(value)
    join public.order_production_files pf
      on pf.order_id = p_order_id and pf.url = item.value
      and nullif(trim(coalesce(pf.production_area_code, '')), '') is not null
    join public.order_files f
      on f.order_id = p_order_id and f.category = 'design'
        and f.status = 'uploaded' and f.deleted_at is null
        and (f.id = pf.order_file_id
          or ('r2://' || f.bucket || '/' || f.object_key) = pf.url
          or ('supabase://' || f.bucket || '/' || f.object_key) = pf.url)
    join public.production_areas pa on pa.code = pf.production_area_code and pa.is_active
  ) then
    raise exception 'Asigna un archivo de diseño a un área activa antes de enviar a Caja.';
  end if;

  perform set_config('app.neonprint_order_command', 'on', true);
  update public.orders set status = 'in_Quote', quote_id = p_quote_id,
      return_reason = null, returned_to_designer_at = null,
      updated_at = now(), updated_by = v_actor
  where id = p_order_id returning * into v_updated;
  return v_updated;
end;
$$;

revoke all on function public.designer_send_order_to_quote_with_files(uuid, uuid) from public, anon;
grant execute on function public.designer_send_order_to_quote_with_files(uuid, uuid) to authenticated;

-- Designer-created orders must carry a Voucher that was actually uploaded and
-- registered for this order; client-side required validation is not sufficient.
create or replace function public.designer_create_order_with_voucher(
  p_idempotency_key uuid,
  p_order jsonb,
  p_production_files jsonb default '[]'::jsonb,
  p_asset_refs jsonb default '[]'::jsonb
)
returns public.orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_order public.orders%rowtype;
  v_preview text;
  v_completed_replay boolean := false;
begin
  select exists (
    select 1 from public.order_creation_commands c
    where c.actor_id = v_actor and c.idempotency_key = p_idempotency_key
      and c.status = 'completed'
  ) into v_completed_replay;
  v_order := public.designer_create_order_with_file_specifications(
    p_idempotency_key, p_order, p_production_files, p_asset_refs
  );
  if not v_completed_replay then
    v_preview := nullif(trim(coalesce(v_order.preview_image, '')), '');
    if v_preview is null or not exists (
      select 1 from public.order_files f
      where f.order_id = v_order.id and f.category = 'preview'
        and f.status = 'uploaded' and f.deleted_at is null
        and f.bucket = 'order-previews'
        and f.object_key like ('orders/' || v_order.id::text || '/preview/%')
        and (
          ('r2://' || f.bucket || '/' || f.object_key) = v_preview
          or ('supabase://' || f.bucket || '/' || f.object_key) = v_preview
          or (f.provider = 'supabase' and f.object_key = regexp_replace(
            v_preview,
            '^https?://[^/]+/storage/v1/object/(?:public|sign)/order-previews/([^?]+).*$',
            '\1'
          ))
        )
    ) then
      raise exception 'Adjunta un Voucher válido antes de crear la orden.';
    end if;
  end if;

  if jsonb_array_length(coalesce(p_production_files, '[]'::jsonb)) > 0 then
    v_order := public.save_order_production_file_specifications(
      v_order.id, v_order.updated_at, p_production_files
    );
  end if;
  return v_order;
end;
$$;

revoke all on function public.designer_create_order_with_voucher(uuid, jsonb, jsonb, jsonb)
  from public, anon;
grant execute on function public.designer_create_order_with_voucher(uuid, jsonb, jsonb, jsonb)
  to authenticated;
-- ============================================================
-- RPC: get_order_participation_timeline
-- Returns a chronological timeline of all users who participated
-- in an order: creation, assignments, production, delivery, etc.
-- ============================================================

CREATE OR REPLACE FUNCTION public.get_order_participation_timeline(p_order_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order record;
  v_timeline jsonb := '[]'::jsonb;
  v_entry jsonb;
  v_actor_name text;
  v_event record;
  v_prod record;
  v_old jsonb;
  v_new jsonb;
  v_changes jsonb;
  v_area_label text;
  v_creator_role text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHORIZED' USING ERRCODE = '42501';
  END IF;

  -- Load order base data
  SELECT
    o.id, o.created_by, o.seller_id, o.designer_id, o.quote_id,
    o.delivery_id, o.status, o.created_at
  INTO v_order
  FROM public.orders o
  WHERE o.id = p_order_id;

  IF v_order IS NULL THEN
    RETURN '[]'::jsonb;
  END IF;

  IF NOT (
    public.current_profile_is_admin()
    OR public.current_profile_is_order_operator()
    OR auth.uid() IN (v_order.created_by, v_order.seller_id, v_order.designer_id, v_order.quote_id, v_order.delivery_id)
    OR public.producer_can_access_order(v_order.id)
  ) THEN
    RAISE EXCEPTION 'NOT_AUTHORIZED' USING ERRCODE = '42501';
  END IF;

  -- 1. Order creation
  IF v_order.created_by IS NOT NULL THEN
    SELECT coalesce(p.name, 'Usuario'), p.role INTO v_actor_name, v_creator_role
    FROM public.profiles p WHERE p.id = v_order.created_by;

    v_timeline := v_timeline || jsonb_build_object(
      'role', CASE WHEN v_creator_role = 'designer' THEN 'design' ELSE 'seller' END,
      'role_label', CASE WHEN v_creator_role = 'designer' THEN 'Diseñador' ELSE 'Vendedor' END,
      'user_name', coalesce(v_actor_name, 'Desconocido'),
      'user_id', v_order.created_by,
      'action', 'Creó la orden',
      'timestamp', v_order.created_at,
      'metadata', '{}'::jsonb
    );
  END IF;

  -- 2. Walk order_events for assignments and status changes
  FOR v_event IN
    SELECT
      oe.id, oe.actor_id, oe.event_type, oe.old_status, oe.new_status,
      oe.changes, oe.created_at
    FROM public.order_events oe
    WHERE oe.order_id = p_order_id
      AND oe.event_type IN (
        'order_created', 'order_updated', 'admin_edited_order',
        'admin_intervention'
      )
    ORDER BY oe.created_at ASC
  LOOP
    v_changes := v_event.changes;
    v_old := v_changes -> 'old';
    v_new := v_changes -> 'new';

    -- Skip the initial creation event (already handled above)
    CONTINUE WHEN v_event.event_type = 'order_created';

    -- Detect designer assignment change
    IF v_old IS NOT NULL AND v_new IS NOT NULL
       AND (v_old ->> 'designer_id') IS DISTINCT FROM (v_new ->> 'designer_id')
       AND (v_new ->> 'designer_id') IS NOT NULL
    THEN
      SELECT coalesce(p.name, 'Usuario') INTO v_actor_name
      FROM public.profiles p WHERE p.id = (v_new ->> 'designer_id')::uuid;

      v_timeline := v_timeline || jsonb_build_object(
        'role', 'design',
        'role_label', 'Diseñador',
        'user_name', coalesce(v_actor_name, 'Desconocido'),
        'user_id', (v_new ->> 'designer_id')::uuid,
        'action', 'Asignada a diseño',
        'timestamp', v_event.created_at,
        'metadata', '{}'::jsonb
      );
    END IF;

    -- Detect quote assignment change
    IF v_old IS NOT NULL AND v_new IS NOT NULL
       AND (v_old ->> 'quote_id') IS DISTINCT FROM (v_new ->> 'quote_id')
       AND (v_new ->> 'quote_id') IS NOT NULL
    THEN
      SELECT coalesce(p.name, 'Usuario') INTO v_actor_name
      FROM public.profiles p WHERE p.id = (v_new ->> 'quote_id')::uuid;

      v_timeline := v_timeline || jsonb_build_object(
        'role', 'quote',
        'role_label', 'Cotizador',
        'user_name', coalesce(v_actor_name, 'Desconocido'),
        'user_id', (v_new ->> 'quote_id')::uuid,
        'action', 'Asignada a cotización',
        'timestamp', v_event.created_at,
        'metadata', '{}'::jsonb
      );
    END IF;

    -- Detect delivery assignment change
    IF v_old IS NOT NULL AND v_new IS NOT NULL
       AND (v_old ->> 'delivery_id') IS DISTINCT FROM (v_new ->> 'delivery_id')
       AND (v_new ->> 'delivery_id') IS NOT NULL
    THEN
      SELECT coalesce(p.name, 'Usuario') INTO v_actor_name
      FROM public.profiles p WHERE p.id = (v_new ->> 'delivery_id')::uuid;

      v_timeline := v_timeline || jsonb_build_object(
        'role', 'delivery',
        'role_label', 'Entrega',
        'user_name', coalesce(v_actor_name, 'Desconocido'),
        'user_id', (v_new ->> 'delivery_id')::uuid,
        'action', 'Asignada a entrega',
        'timestamp', v_event.created_at,
        'metadata', '{}'::jsonb
      );
    END IF;

    -- Detect status change to in_Production
    IF (v_event.old_status IS DISTINCT FROM v_event.new_status)
       AND v_event.new_status = 'in_Production'
    THEN
      -- Get actor name
      SELECT coalesce(p.name, 'Usuario') INTO v_actor_name
      FROM public.profiles p WHERE p.id = v_event.actor_id;

      v_timeline := v_timeline || jsonb_build_object(
        'role', 'production',
        'role_label', 'Producción',
        'user_name', coalesce(v_actor_name, 'Desconocido'),
        'user_id', v_event.actor_id,
        'action', 'Orden enviada a producción',
        'timestamp', v_event.created_at,
        'metadata', '{}'::jsonb
      );
    END IF;

    -- Detect status change to in_Delivered
    IF (v_event.old_status IS DISTINCT FROM v_event.new_status)
       AND v_event.new_status = 'in_Delivered'
    THEN
      SELECT coalesce(p.name, 'Usuario') INTO v_actor_name
      FROM public.profiles p WHERE p.id = v_event.actor_id;

      v_timeline := v_timeline || jsonb_build_object(
        'role', 'delivery',
        'role_label', 'Entrega',
        'user_name', coalesce(v_actor_name, 'Desconocido'),
        'user_id', v_event.actor_id,
        'action', 'Orden entregada',
        'timestamp', v_event.created_at,
        'metadata', '{}'::jsonb
      );
    END IF;

    -- Detect status change to in_Completed
    IF (v_event.old_status IS DISTINCT FROM v_event.new_status)
       AND v_event.new_status = 'in_Completed'
    THEN
      SELECT coalesce(p.name, 'Usuario') INTO v_actor_name
      FROM public.profiles p WHERE p.id = v_event.actor_id;

      v_timeline := v_timeline || jsonb_build_object(
        'role', 'production',
        'role_label', 'Producción',
        'user_name', coalesce(v_actor_name, 'Desconocido'),
        'user_id', v_event.actor_id,
        'action', 'Orden completada',
        'timestamp', v_event.created_at,
        'metadata', '{}'::jsonb
      );
    END IF;

    -- Detect admin intervention
    IF v_event.event_type = 'admin_intervention'
       AND v_changes ? 'action'
    THEN
      SELECT coalesce(p.name, 'Usuario') INTO v_actor_name
      FROM public.profiles p WHERE p.id = v_event.actor_id;

      v_timeline := v_timeline || jsonb_build_object(
        'role', 'admin',
        'role_label', 'Administrador',
        'user_name', coalesce(v_actor_name, 'Desconocido'),
        'user_id', v_event.actor_id,
        'action', 'Intervención admin: ' || coalesce(v_changes ->> 'action', 'acción'),
        'timestamp', v_event.created_at,
        'metadata', jsonb_build_object(
          'reason', v_changes ->> 'reason_label',
          'detail', v_changes ->> 'reason_detail'
        )
      );
    END IF;
  END LOOP;

  -- 3. Production file events
  FOR v_prod IN
    SELECT
      opf.id, opf.production_area_code, opf.assigned_to, opf.created_by,
      opf.status, opf.filename, opf.created_at
    FROM public.order_production_files opf
    WHERE opf.order_id = p_order_id
    ORDER BY opf.created_at ASC
  LOOP
    -- File added
    IF v_prod.created_by IS NOT NULL THEN
      SELECT coalesce(p.name, 'Usuario') INTO v_actor_name
      FROM public.profiles p WHERE p.id = v_prod.created_by;

      -- Get area label, falling back to the stored code when the area no longer exists.
      SELECT coalesce(
        (SELECT pa.label FROM public.production_areas pa
         WHERE pa.code = v_prod.production_area_code),
        v_prod.production_area_code
      ) INTO v_area_label;

      v_timeline := v_timeline || jsonb_build_object(
        'role', 'production',
        'role_label', 'Producción',
        'user_name', coalesce(v_actor_name, 'Desconocido'),
        'user_id', v_prod.created_by,
        'action', 'Archivo agregado: ' || coalesce(v_prod.filename, 'sin nombre'),
        'timestamp', v_prod.created_at,
        'metadata', jsonb_build_object(
          'production_area', v_area_label,
          'filename', v_prod.filename,
          'status', v_prod.status
        )
      );
    END IF;

    -- File assigned to someone
    IF v_prod.assigned_to IS NOT NULL AND v_prod.assigned_to IS DISTINCT FROM v_prod.created_by THEN
      SELECT coalesce(p.name, 'Usuario') INTO v_actor_name
      FROM public.profiles p WHERE p.id = v_prod.assigned_to;

      SELECT coalesce(
        (SELECT pa.label FROM public.production_areas pa
         WHERE pa.code = v_prod.production_area_code),
        v_prod.production_area_code
      ) INTO v_area_label;

      v_timeline := v_timeline || jsonb_build_object(
        'role', 'production',
        'role_label', 'Producción',
        'user_name', coalesce(v_actor_name, 'Desconocido'),
        'user_id', v_prod.assigned_to,
        'action', 'Archivo asignado: ' || coalesce(v_prod.filename, 'sin nombre'),
        'timestamp', v_prod.created_at,
        'metadata', jsonb_build_object(
          'production_area', v_area_label,
          'filename', v_prod.filename
        )
      );
    END IF;
  END LOOP;

  -- 4. Production area assignments
  FOR v_prod IN
    SELECT
      opa.production_area_code, opa.assigned_to, opa.assigned_by, opa.created_at
    FROM public.order_production_assignments opa
    WHERE opa.order_id = p_order_id
    ORDER BY opa.created_at ASC
  LOOP
    IF v_prod.assigned_to IS NOT NULL THEN
      SELECT coalesce(p.name, 'Usuario') INTO v_actor_name
      FROM public.profiles p WHERE p.id = v_prod.assigned_to;

      SELECT coalesce(
        (SELECT pa.label FROM public.production_areas pa
         WHERE pa.code = v_prod.production_area_code),
        v_prod.production_area_code
      ) INTO v_area_label;

      v_timeline := v_timeline || jsonb_build_object(
        'role', 'production',
        'role_label', 'Producción',
        'user_name', coalesce(v_actor_name, 'Desconocido'),
        'user_id', v_prod.assigned_to,
        'action', 'Asignado al área: ' || coalesce(v_area_label, v_prod.production_area_code),
        'timestamp', v_prod.created_at,
        'metadata', jsonb_build_object(
          'production_area', v_area_label,
          'assigned_by', v_prod.assigned_by
        )
      );
    END IF;
  END LOOP;

  -- Show explicitly recorded file mutations and existing Production status events.
  FOR v_event IN
    SELECT oe.actor_id, oe.event_type, oe.changes, oe.created_at, p.name
    FROM public.order_events oe
    LEFT JOIN public.profiles p ON p.id = oe.actor_id
    WHERE oe.order_id = p_order_id
      AND oe.event_type IN (
        'designer_file_added', 'designer_file_replaced', 'designer_file_removed',
        'designer_file_area_changed', 'production_file_status_changed'
      )
  LOOP
    v_changes := v_event.changes;
    v_area_label := coalesce(v_changes ->> 'area', v_changes ->> 'production_area_code',
      v_changes ->> 'new_area', v_changes -> 'new' ->> 'production_area_code');
    SELECT coalesce((SELECT label FROM public.production_areas WHERE code = v_area_label), v_area_label)
      INTO v_area_label;
    v_timeline := v_timeline || jsonb_build_object(
      'role', CASE WHEN v_event.event_type = 'production_file_status_changed' THEN 'production' ELSE 'design' END,
      'role_label', CASE WHEN v_event.event_type = 'production_file_status_changed' THEN 'Producción' ELSE 'Diseñador' END,
      'user_name', coalesce(v_event.name, 'Desconocido'),
      'user_id', v_event.actor_id,
      'action', CASE v_event.event_type
        WHEN 'designer_file_added' THEN 'Subió un archivo'
        WHEN 'designer_file_replaced' THEN 'Reemplazó un archivo'
        WHEN 'designer_file_removed' THEN 'Eliminó un archivo'
        WHEN 'designer_file_area_changed' THEN 'Cambió el área de un archivo'
        ELSE 'Cambió el estado de un archivo'
      END,
      'timestamp', v_event.created_at,
      'metadata', jsonb_build_object(
        'filename', coalesce(v_changes ->> 'filename', v_changes -> 'new' ->> 'filename', v_changes -> 'old' ->> 'filename'),
        'production_area', v_area_label
      )
    );
  END LOOP;

  -- Sort everything by timestamp ascending
  SELECT jsonb_agg(entry ORDER BY (entry ->> 'timestamp')::timestamptz ASC)
  INTO v_timeline
  FROM jsonb_array_elements(v_timeline) AS entry;

  RETURN coalesce(v_timeline, '[]'::jsonb);
END;
$$;

-- Match the existing orders SELECT boundary for this SECURITY DEFINER RPC.
REVOKE ALL ON FUNCTION public.get_order_participation_timeline(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_order_participation_timeline(uuid) TO authenticated;


notify pgrst, 'reload schema';

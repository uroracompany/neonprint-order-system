-- Designer file edits are serialized per order, but use canonical order_files
-- identity and a per-file URL precondition so unrelated concurrent uploads do
-- not invalidate one another.
create or replace function public.designer_mutate_order_file(
  p_order_id uuid,
  p_action text,
  p_file_id uuid,
  p_order_file_id uuid,
  p_expected_url text,
  p_area_code text,
  p_assigned_to uuid,
  p_public_label text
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
  v_cancelled_rework_items integer := 0;
  v_cancelled_handoff_id uuid;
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
        public_label = coalesce(nullif(trim(p_public_label), ''), pf.public_label),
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
      coalesce(nullif(trim(p_public_label), ''), v_new_file.original_filename), p_area_code, 'pending', v_actor, v_actor,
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
    -- Keep the operational identity: Delivery rework items reference it with
    -- ON DELETE RESTRICT. Preserve closed-file status so completed work remains
    -- eligible for the existing Delivery rework flow. Open work restarts as
    -- pending; the Production RPC below rejects stale advances from pending.
    update public.order_production_files
    set order_file_id = v_new_file.id,
        url = v_url,
        filename = v_new_file.original_filename,
        public_label = coalesce(nullif(trim(p_public_label), ''), nullif(trim(v_file.public_label), ''), v_new_file.original_filename),
        production_area_code = v_area_target,
        status = case when v_closed then v_file.status else 'pending' end,
        started_at = case when v_closed then v_file.started_at else null end,
        in_termination_at = case when v_closed then v_file.in_termination_at else null end,
        completed_at = case when v_closed then v_file.completed_at else null end,
        assigned_to = coalesce(v_area_owner, v_file.assigned_to),
        updated_by = v_actor,
        updated_at = now()
    where id = v_file.id and order_id = p_order_id;
    select coalesce(jsonb_agg(to_jsonb(item.value)), '[]'::jsonb) into v_next_urls
    from jsonb_array_elements_text(v_urls) item(value) where item.value <> v_file.url;
    v_next_urls := case when v_next_urls @> jsonb_build_array(v_url) then v_next_urls else v_next_urls || jsonb_build_array(v_url) end;
    perform set_config('app.neonprint_order_command', 'on', true);
    perform set_config('app.neonprint_skip_legacy_order_file_sync', 'on', true);
    update public.orders set order_file_url = v_next_urls::text,
      updated_at = now(), updated_by = v_actor where id = p_order_id returning * into v_updated;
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
        'old_order_file_id', v_file.order_file_id, 'old_filename', v_file.filename,
        'filename', v_new_file.original_filename, 'old_url', v_file.url, 'url', v_url,
        'old_area', v_file.production_area_code, 'area', v_area_target,
        'old_file_status', v_file.status,
        'file_status', case when v_closed then v_file.status else 'pending' end,
        'closed_order', v_closed));
    return v_updated;
  end if;

  -- Remove only detaches design assets. Storage cleanup is deferred through
  -- the existing transactional outbox.
  perform public.enqueue_admin_order_asset_deletion(p_order_id, v_file.url, 'order-docs');
  update public.delivery_rework_event_items item
  set cancelled_at = now(), cancelled_by = v_actor
  from public.delivery_rework_handoffs handoff
  where item.production_file_id = v_file.id
    and handoff.event_id = item.event_id
    and handoff.order_id = p_order_id
    and handoff.returned_to_delivery_at is null
    and handoff.cancelled_at is null
    and item.cancelled_at is null;
  get diagnostics v_cancelled_rework_items = row_count;
  update public.delivery_rework_handoffs handoff
  set cancelled_at = now(), cancelled_by = v_actor
  where handoff.order_id = p_order_id
    and handoff.returned_to_delivery_at is null
    and handoff.cancelled_at is null
    and v_cancelled_rework_items > 0
    and not exists (
      select 1 from public.delivery_rework_event_items item
      where item.event_id = handoff.event_id and item.cancelled_at is null
    )
  returning handoff.id into v_cancelled_handoff_id;
  -- The legacy last-file trigger only honors this command after independently
  -- verifying the active assigned Designer. Direct table DELETE has no context.
  perform set_config('app.neonprint_order_command', 'designer_file_remove', true);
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
      'area', v_file.production_area_code,
      'cancelled_rework_items', v_cancelled_rework_items,
      'cancelled_handoff_id', v_cancelled_handoff_id));
  return v_updated;
end;
$$;

revoke all on function public.designer_mutate_order_file(uuid, text, uuid, uuid, text, text, uuid, text) from public, anon;
grant execute on function public.designer_mutate_order_file(uuid, text, uuid, uuid, text, text, uuid, text) to authenticated;

-- Preserve the established seven-argument contract for any older clients.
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
language sql
security definer
set search_path = ''
as $$
  select public.designer_mutate_order_file(
    p_order_id, p_action, p_file_id, p_order_file_id,
    p_expected_url, p_area_code, p_assigned_to, null
  );
$$;

revoke all on function public.designer_mutate_order_file(uuid, text, uuid, uuid, text, text, uuid) from public, anon;
grant execute on function public.designer_mutate_order_file(uuid, text, uuid, uuid, text, text, uuid) to authenticated;

-- Caja requires both a registered Voucher and a separate persisted design
-- deliverable with an active Production area. Older files without areas remain
-- editable and removable, but cannot satisfy the send-to-Caja requirement.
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
  v_preview text;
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

  -- Voucher is independently mandatory. It is not a production file and does
  -- not satisfy the design-file/area requirement above.
  v_preview := nullif(trim(coalesce(v_order.preview_image, '')), '');
  if v_preview is null or not exists (
    select 1 from public.order_files f
    where f.order_id = p_order_id and f.category = 'preview'
      and f.status = 'uploaded' and f.deleted_at is null
      and f.bucket = 'order-previews'
      and f.object_key like ('orders/' || p_order_id::text || '/preview/%')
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
    raise exception 'Adjunta un Voucher válido antes de enviar a Caja.';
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

-- Preserve Delivery-rework history when its current production file is removed.
alter table public.delivery_rework_event_items
  add column if not exists production_file_name text,
  add column if not exists cancelled_at timestamptz,
  add column if not exists cancelled_by uuid references public.profiles(id) on delete restrict;

alter table public.delivery_rework_handoffs
  add column if not exists cancelled_at timestamptz,
  add column if not exists cancelled_by uuid references public.profiles(id) on delete restrict;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'delivery_rework_event_items_cancelled_actor_check') then
    alter table public.delivery_rework_event_items
      add constraint delivery_rework_event_items_cancelled_actor_check
      check ((cancelled_at is null) = (cancelled_by is null));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'delivery_rework_handoffs_cancelled_actor_check') then
    alter table public.delivery_rework_handoffs
      add constraint delivery_rework_handoffs_cancelled_actor_check
      check ((cancelled_at is null) = (cancelled_by is null));
  end if;
end;
$$;

update public.delivery_rework_event_items item
set production_file_name = coalesce(nullif(trim(item.production_file_name), ''), file.filename, 'Archivo de producción')
from public.order_production_files file
where file.id = item.production_file_id
  and (item.production_file_name is null or btrim(item.production_file_name) = '');

alter table public.delivery_rework_event_items
  alter column production_file_name set not null;

do $$
declare v_constraint record;
begin
  for v_constraint in
    select conname
    from pg_constraint
    where conrelid = 'public.delivery_rework_event_items'::regclass
      and confrelid = 'public.order_production_files'::regclass
      and contype = 'f'
  loop
    execute format('alter table public.delivery_rework_event_items drop constraint %I', v_constraint.conname);
  end loop;
end;
$$;

drop index if exists public.delivery_rework_handoffs_one_active_order_idx;
create unique index delivery_rework_handoffs_one_active_order_idx
  on public.delivery_rework_handoffs(order_id)
  where returned_to_delivery_at is null and cancelled_at is null;
drop index if exists public.delivery_rework_handoffs_active_order_idx;
create index delivery_rework_handoffs_active_order_idx
  on public.delivery_rework_handoffs(order_id, opened_at desc)
  where returned_to_delivery_at is null and cancelled_at is null;
drop index if exists public.delivery_rework_handoffs_returning_delivery_idx;
create index delivery_rework_handoffs_returning_delivery_idx
  on public.delivery_rework_handoffs(returning_delivery_id)
  where returned_to_delivery_at is null and cancelled_at is null;
create index if not exists delivery_rework_event_items_active_event_recipient_idx
  on public.delivery_rework_event_items(event_id, recipient_id, created_at)
  where cancelled_at is null;

-- Snapshot the file name and area on every future Delivery rework item before
-- its source row can be removed. The event's UUID remains a historical ID.
create or replace function public.capture_delivery_rework_file_snapshot()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_file public.order_production_files%rowtype;
begin
  select * into v_file
  from public.order_production_files
  where id = new.production_file_id;
  if not found then
    raise exception 'El archivo de producción no existe para crear el registro de reproceso.';
  end if;
  new.production_file_name := coalesce(nullif(trim(v_file.filename), ''), 'Archivo de producción');
  new.production_area_code := v_file.production_area_code;
  return new;
end;
$$;

drop trigger if exists capture_delivery_rework_file_snapshot on public.delivery_rework_event_items;
create trigger capture_delivery_rework_file_snapshot
before insert on public.delivery_rework_event_items
for each row execute function public.capture_delivery_rework_file_snapshot();
revoke all on function public.capture_delivery_rework_file_snapshot() from public, anon, authenticated;

-- Only the assigned active Designer RPC may bypass the legacy last-file guard.
-- The active identity, order assignment and order availability are rechecked by
-- the trigger in addition to the RPC's own authorization checks.
create or replace function public._admin_prevent_last_file_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order_status text;
  v_file_count integer;
  v_actor uuid := auth.uid();
  v_command text := current_setting('app.neonprint_order_command', true);
begin
  select status into v_order_status
  from public.orders
  where id = old.order_id;

  if v_order_status in ('Pending', 'in_Design', 'cancelled') then
    return old;
  end if;

  select count(*) into v_file_count
  from public.order_production_files
  where order_id = old.order_id
    and id <> old.id;

  if v_file_count = 0 and v_command = 'designer_file_remove' and v_actor is not null
     and exists (
       select 1
       from public.orders o
       join public.profiles p on p.id = v_actor
       where o.id = old.order_id
         and o.designer_id = v_actor
         and p.role = 'designer'
         and coalesce(p.employment_status, true)
         and p.deleted_at is null
         and not coalesce(o.is_archived, false)
         and not coalesce(o.is_archived_admin, false)
         and not coalesce(o.is_archived_designer, false)
         and o.operational_status is distinct from 'blocked'
     ) then
    return old;
  end if;

  if v_file_count = 0 then
    raise exception 'No se puede eliminar el único archivo de áreas. Debe cargar otro archivo antes de eliminar este.';
  end if;
  return old;
end;
$$;

revoke all on function public._admin_prevent_last_file_delete() from public, anon, authenticated;
comment on function public._admin_prevent_last_file_delete() is
  'Prevents deleting the last production file except through the authorized assigned-Designer remove command.';

-- Keep the existing participant boundary and additionally let only a current
-- recipient read an active rework order after its last production file is gone.
create or replace function public.producer_can_access_order(p_order_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_order_id is not null and (
    exists (
      select 1
      from public.order_production_files opf
      join public.production_areas pa
        on pa.code = opf.production_area_code
       and pa.is_active = true
      join public.profiles profile
        on profile.id = (select auth.uid())
       and profile.role = pa.producer_role
       and profile.deleted_at is null
       and coalesce(profile.employment_status, true) = true
      where opf.order_id = p_order_id
        and opf.assigned_to = (select auth.uid())
    )
    or exists (
      select 1
      from public.delivery_rework_handoffs handoff
      join public.delivery_rework_event_items item on item.event_id = handoff.event_id
      join public.production_areas pa
        on pa.code = item.production_area_code
       and pa.is_active = true
      join public.profiles profile
        on profile.id = (select auth.uid())
       and profile.role = pa.producer_role
       and profile.deleted_at is null
       and coalesce(profile.employment_status, true) = true
      where handoff.order_id = p_order_id
        and handoff.returned_to_delivery_at is null
        and handoff.cancelled_at is null
        and item.recipient_id = (select auth.uid())
        and item.cancelled_at is null
    )
  );
$$;

revoke all on function public.producer_can_access_order(uuid) from public, anon;
grant execute on function public.producer_can_access_order(uuid) to authenticated;

create or replace function public.get_active_delivery_rework_handoffs(p_order_ids uuid[])
returns table (order_id uuid, handoff_id uuid, returned_at timestamptz, returning_delivery_id uuid)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_role text;
begin
  if v_actor is null or p_order_ids is null or cardinality(p_order_ids) = 0 then return; end if;
  select profile.role into v_role from public.profiles profile
  where profile.id = v_actor and profile.deleted_at is null and coalesce(profile.employment_status, true) = true;
  if v_role is null or not exists (
    select 1 from public.production_areas pa where pa.producer_role = v_role and pa.is_active
  ) then raise exception 'No tienes acceso a los reingresos de Producción.'; end if;
  return query
  select handoff.order_id, handoff.id, handoff.opened_at, handoff.returning_delivery_id
  from public.delivery_rework_handoffs handoff
  where handoff.returned_to_delivery_at is null
    and handoff.cancelled_at is null
    and handoff.order_id = any(p_order_ids)
    and public.producer_can_access_order(handoff.order_id);
end;
$$;

revoke all on function public.get_active_delivery_rework_handoffs(uuid[]) from public, anon, authenticated;
grant execute on function public.get_active_delivery_rework_handoffs(uuid[]) to authenticated;

-- Allow a later Delivery rework cycle after the previous handoff was
-- explicitly cancelled because its only remaining task was removed.
do $$
declare
  v_definition text;
  v_patched_definition text;
begin
  select pg_get_functiondef('public.delivery_return_completed_files_to_production(uuid,jsonb,timestamptz)'::regprocedure)
    into v_definition;
  v_patched_definition := replace(
    v_definition,
    'where order_id = v_order.id and returned_to_delivery_at is null for update;',
    'where order_id = v_order.id and returned_to_delivery_at is null and cancelled_at is null for update;'
  );
  if v_patched_definition = v_definition then
    raise exception 'Cannot safely patch delivery_return_completed_files_to_production for cancelled handoffs';
  end if;
  execute v_patched_definition;
end;
$$;

create or replace function public.get_active_delivery_rework_context(
  p_order_ids uuid[]
) returns table (
  order_id uuid,
  handoff_id uuid,
  returned_at timestamptz,
  returning_delivery_id uuid,
  returned_files jsonb
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_role text;
begin
  if v_actor is null or p_order_ids is null or cardinality(p_order_ids) = 0 then return; end if;
  select profile.role into v_role
  from public.profiles profile
  where profile.id = v_actor and profile.deleted_at is null
    and coalesce(profile.employment_status, true) = true;
  if v_role is null or not exists (
    select 1 from public.production_areas pa where pa.producer_role = v_role and pa.is_active
  ) then raise exception 'No tienes acceso a los reingresos de Producción.'; end if;

  return query
  select
    handoff.order_id,
    handoff.id,
    handoff.opened_at,
    handoff.returning_delivery_id,
    coalesce((
      select jsonb_agg(jsonb_build_object(
        'production_file_id', item.production_file_id,
        'filename', coalesce(nullif(item.production_file_name, ''), file.filename, 'Archivo de producción'),
        'production_area_code', item.production_area_code,
        'production_area_label', coalesce(pa.label, item.production_area_code),
        'reason', item.correction_note,
        'returned_at', item.created_at
      ) order by item.created_at, item.production_file_id)
      from public.delivery_rework_event_items item
      left join public.order_production_files file on file.id = item.production_file_id
      left join public.production_areas pa on pa.code = item.production_area_code
      where item.event_id = handoff.event_id
        and item.recipient_id = v_actor
        and item.cancelled_at is null
    ), '[]'::jsonb)
  from public.delivery_rework_handoffs handoff
  where handoff.returned_to_delivery_at is null
    and handoff.cancelled_at is null
    and handoff.order_id = any(p_order_ids)
    and (
      public.producer_can_access_order(handoff.order_id)
      or exists (
        select 1
        from public.delivery_rework_event_items item
        join public.production_areas pa on pa.code = item.production_area_code and pa.is_active
        where item.event_id = handoff.event_id
          and item.recipient_id = v_actor
          and item.cancelled_at is null
          and pa.producer_role = v_role
      )
    );
end;
$$;

revoke all on function public.get_active_delivery_rework_context(uuid[]) from public, anon, authenticated;
grant execute on function public.get_active_delivery_rework_context(uuid[]) to authenticated;
notify pgrst, 'reload schema';

-- Keep Production from advancing a replacement with a stale client action.
-- Replacements on open orders reuse the referenced row ID and reset it to
-- pending; the next valid step is in_production, never in_termination.
create or replace function public.update_production_file_status(
  p_file_id uuid,
  p_next_status text,
  p_delivery_id uuid default null
) returns public.order_production_files
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_profile_role text;
  v_area_code text;
  file_row public.order_production_files;
  order_row public.orders;
  v_handoff public.delivery_rework_handoffs;
  is_last_pending_file boolean := false;
begin
  if v_uid is null then raise exception 'No tienes una sesión activa.'; end if;
  select profile.role, pa.code into v_profile_role, v_area_code
  from public.profiles profile
  join public.production_areas pa on pa.producer_role = profile.role and pa.is_active = true
  where profile.id = v_uid and profile.deleted_at is null and coalesce(profile.employment_status, true) = true
  limit 1;
  if v_area_code is null then raise exception 'Tu rol no pertenece a un área de Producción.'; end if;
  if p_next_status not in ('in_production', 'in_termination', 'completed') then raise exception 'Transición de estado no permitida.'; end if;

  select opf.* into file_row
  from public.order_production_files opf
  where opf.id = p_file_id
    and opf.production_area_code = v_area_code
    and opf.assigned_to = v_uid
  for update;
  if not found then raise exception 'No tienes acceso a este archivo de Producción.'; end if;
  if file_row.status = 'completed' then raise exception 'No se puede cambiar el estado de un archivo completado.'; end if;
  if p_next_status = 'in_production' and file_row.status <> 'in_termination' then raise exception 'Solo archivos en terminación pueden volver a Producción.'; end if;
  if p_next_status = 'in_termination' and file_row.status <> 'in_production' then raise exception 'Solo archivos en Producción pueden pasar a terminación.'; end if;
  if p_next_status = 'completed' and file_row.status <> 'in_termination' then raise exception 'El archivo debe estar en terminación antes de completarse.'; end if;

  select * into order_row from public.orders where id = file_row.order_id for update;
  if order_row.status in ('cancelled', 'in_Delivered') then raise exception 'La orden ya no está disponible para Producción.'; end if;

  if p_next_status = 'completed' then
    select not exists (
      select 1 from public.order_production_files opf
      where opf.order_id = file_row.order_id and opf.id <> file_row.id and opf.status <> 'completed'
    ) into is_last_pending_file;
    if is_last_pending_file then
      select * into v_handoff from public.delivery_rework_handoffs
      where order_id = order_row.id and returned_to_delivery_at is null and cancelled_at is null for update;
      if p_delivery_id is null then raise exception 'Selecciona un usuario Delivery activo para completar el último archivo.'; end if;
      if v_handoff.id is not null and p_delivery_id is distinct from v_handoff.returning_delivery_id then
        raise exception 'Esta orden devuelta solo puede reenviarse al Delivery que la devolvió.';
      end if;
      if not exists (
        select 1 from public.profiles profile where profile.id = p_delivery_id and profile.role = 'delivery'
          and profile.deleted_at is null and coalesce(profile.employment_status, true) = true
      ) then raise exception 'Selecciona un usuario Delivery activo para completar el último archivo.'; end if;
    elsif p_delivery_id is not null then raise exception 'El Delivery solo se asigna al completar el último archivo.'; end if;
  elsif p_delivery_id is not null then raise exception 'El Delivery solo se asigna al completar el último archivo.'; end if;

  perform set_config('app.neonprint_order_command', 'on', true);
  if is_last_pending_file then
    update public.orders set delivery_id = p_delivery_id, updated_at = now() where id = order_row.id;
  end if;
  update public.order_production_files
  set status = p_next_status, updated_by = v_uid, updated_at = now()
  where id = p_file_id
  returning * into file_row;
  perform public.recalculate_order_production_status(file_row.order_id);
  if is_last_pending_file and v_handoff.id is not null then
    update public.delivery_rework_handoffs set returned_to_delivery_at = now(), returned_to_delivery_by = v_uid
    where id = v_handoff.id and returned_to_delivery_at is null and cancelled_at is null;
    if not found then raise exception 'La devolución ya no está activa. Actualiza la orden e intenta nuevamente.'; end if;
  end if;
  return file_row;
end;
$$;

revoke all on function public.update_production_file_status(uuid, text, uuid) from public, anon;
grant execute on function public.update_production_file_status(uuid, text, uuid) to authenticated;

notify pgrst, 'reload schema';

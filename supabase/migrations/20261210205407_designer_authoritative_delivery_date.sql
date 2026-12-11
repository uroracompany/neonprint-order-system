-- Return the business date only to an authenticated, active Designer.
create or replace function public.designer_get_business_date()
returns date
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_role text;
begin
  select p.role into v_role
  from public.profiles p
  where p.id = v_actor
    and coalesce(p.employment_status, true)
    and p.deleted_at is null;

  if v_actor is null or v_role is distinct from 'designer' then
    raise exception 'Perfil activo de diseñador requerido.';
  end if;

  return (pg_catalog.now() at time zone 'America/Asuncion')::date;
end;
$$;

revoke all on function public.designer_get_business_date() from public, anon, authenticated, service_role;
grant execute on function public.designer_get_business_date() to authenticated;

-- Keep the authoritative date guard inside the existing Designer-only
-- creation command, before its atomic order/assets workflow is invoked.
create or replace function public.designer_create_order_with_file_specifications(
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
  v_role text;
  v_delivery_date_text text := p_order ->> 'delivery_date';
  v_delivery_date date;
  v_order public.orders%rowtype;
begin
  select p.role into v_role
  from public.profiles p
  where p.id = v_actor
    and coalesce(p.employment_status, true)
    and p.deleted_at is null;

  if v_actor is null or v_role is distinct from 'designer' then
    raise exception 'Perfil activo de diseñador requerido.';
  end if;

  if v_delivery_date_text is not null and v_delivery_date_text <> '' then
    if v_delivery_date_text !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
      raise exception 'La fecha de entrega no es válida.';
    end if;
    begin
      v_delivery_date := v_delivery_date_text::date;
    exception when others then
      raise exception 'La fecha de entrega no es válida.';
    end;
    if v_delivery_date < (pg_catalog.now() at time zone 'America/Asuncion')::date then
      raise exception 'La fecha de entrega no puede ser anterior a hoy.';
    end if;
  end if;

  v_order := private.create_order_with_assets_as_actor(
    p_idempotency_key, p_order, p_production_files, p_asset_refs, 'designer'
  );
  if jsonb_array_length(coalesce(p_production_files, '[]'::jsonb)) > 0 then
    v_order := public.save_order_production_file_specifications(
      v_order.id, v_order.updated_at, p_production_files
    );
  end if;
  return v_order;
end;
$$;

revoke all on function public.designer_create_order_with_file_specifications(uuid, jsonb, jsonb, jsonb)
  from public, anon;
grant execute on function public.designer_create_order_with_file_specifications(uuid, jsonb, jsonb, jsonb)
  to authenticated;

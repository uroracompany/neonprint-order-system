-- An upload that was registered in order_files but never attached to the order
-- (no order_production_files row, not in order_file_url) is listed in the
-- designer's Files tab, counts as an unconfigured file and blocks "Enviar a Caja",
-- yet designer_mutate_order_file('remove') needs a production row to act on.
-- This command lets the responsible designer discard exactly that kind of file.
-- Storage cleanup stays asynchronous through the existing deletion outbox.
create or replace function public.designer_remove_unattached_order_file(
  p_order_id uuid,
  p_order_file_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_order public.orders%rowtype;
  v_file public.order_files%rowtype;
  v_ref text;
begin
  if p_order_id is null or p_order_file_id is null then
    raise exception 'La solicitud de archivo no es válida.';
  end if;
  if v_actor is null or not exists (
    select 1 from public.profiles p
    where p.id = v_actor and p.role = 'designer'
      and coalesce(p.employment_status, true) and p.deleted_at is null
  ) then
    raise exception 'Solo Diseño activo puede retirar archivos.';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found or v_order.designer_id is distinct from v_actor
     or v_order.status <> 'in_Design'
     or coalesce(v_order.is_archived, false)
     or coalesce(v_order.is_archived_designer, false) then
    raise exception 'La orden no está disponible en Diseño.';
  end if;

  select * into v_file from public.order_files f
  where f.id = p_order_file_id and f.order_id = p_order_id
    and f.category in ('design', 'production')
    and f.status = 'uploaded' and f.deleted_at is null
    and f.uploaded_by = v_actor
    and f.object_key like ('orders/' || p_order_id::text || '/%')
  for update;
  if not found then
    raise exception 'El archivo no pertenece a esta orden.';
  end if;

  v_ref := case when v_file.provider = 'r2'
    then 'r2://' || v_file.bucket || '/' || v_file.object_key
    else 'supabase://' || v_file.bucket || '/' || v_file.object_key end;

  -- Only files that never became part of the order: attached files go through
  -- designer_mutate_order_file so the order file list stays consistent.
  if exists (
    select 1 from public.order_production_files pf
    where pf.order_id = p_order_id and (pf.order_file_id = v_file.id or pf.url = v_ref)
  ) or position(v_file.object_key in coalesce(v_order.order_file_url, '')) > 0 then
    raise exception 'El archivo ya está asociado a la orden.';
  end if;

  perform set_config('app.neonprint_order_command', 'on', true);
  perform public.enqueue_admin_order_asset_deletion(p_order_id, v_ref, 'order-docs');
end;
$$;

revoke all on function public.designer_remove_unattached_order_file(uuid, uuid) from public, anon;
grant execute on function public.designer_remove_unattached_order_file(uuid, uuid) to authenticated;

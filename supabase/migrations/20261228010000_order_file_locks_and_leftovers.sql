-- Two failures seen with a slow server while a designer replaced a file that Producción had sent back.
-- 1. Saving the thumbnail took the file and then the order, and replacing the file takes them the other way round: the two waited for
--    each other and the database cancelled one. Now both start with the order.
-- 2. A file that was uploaded but never joined the order could only be removed in Diseño. The designer can replace files after that, so
--    now it can be removed at any stage. It is still only a file of theirs that the order does not use.
-- Run it before publishing the code. The reverse step is supabase/rollback/20261228010000_order_file_locks_and_leftovers.sql.
CREATE OR REPLACE FUNCTION public.set_order_file_thumbnail(p_order_id uuid, p_order_file_id uuid, p_data_url text, p_lqip text, p_width integer, p_height integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor uuid := auth.uid();
  v_order public.orders%rowtype;
  v_file public.order_files%rowtype;
begin
  if v_actor is null or not exists (
    select 1 from public.profiles p
    where p.id = v_actor and coalesce(p.employment_status, true) and p.deleted_at is null
  ) then
    raise exception 'Solo un usuario activo puede guardar miniaturas.';
  end if;

  -- The order first, like every command that changes its files: in another order the two wait for each other.
  select * into v_order from public.orders where id = p_order_id for key share;
  select * into v_file from public.order_files
    where id = p_order_file_id and order_id = p_order_id and status = 'uploaded' and deleted_at is null;
  if v_order.id is null or v_file.id is null then
    raise exception 'El archivo no existe o no está disponible.';
  end if;
  if v_file.category = 'payment' then
    raise exception 'Los comprobantes de pago no tienen miniatura.';
  end if;

  -- Same people who can add/replace order files: admin and operators, or the
  -- order's own creator / seller / designer / Caja.
  -- Every operand is coalesced: `x in (a, null)` is NULL (not false) when x does
  -- not match, and `if not NULL` would silently skip the exception.
  if not (
    coalesce(public.current_profile_is_admin(), false)
    or coalesce(public.current_profile_is_order_operator(), false)
    or coalesce(v_actor in (v_order.created_by, v_order.seller_id, v_order.designer_id, v_order.quote_id), false)
  ) then
    raise exception 'No tienes permiso para guardar la miniatura de este archivo.';
  end if;

  if p_data_url is null or p_data_url !~ '^data:image/webp;base64,[A-Za-z0-9+/=]+$' or length(p_data_url) > 90000 then
    raise exception 'La miniatura no es válida.';
  end if;
  if p_lqip is not null and (p_lqip !~ '^data:image/webp;base64,[A-Za-z0-9+/=]+$' or length(p_lqip) > 3000) then
    raise exception 'El marcador de la miniatura no es válido.';
  end if;
  if p_width is null or p_height is null or p_width not between 1 and 1024 or p_height not between 1 and 1024 then
    raise exception 'Las dimensiones de la miniatura no son válidas.';
  end if;

  insert into public.order_file_thumbnails(order_file_id, order_id, data_url, lqip, width, height, source)
  values (p_order_file_id, p_order_id, p_data_url, p_lqip, p_width, p_height, 'client')
  on conflict (order_file_id) do update
    set data_url = excluded.data_url, lqip = excluded.lqip,
        width = excluded.width, height = excluded.height, updated_at = now();
end;
$function$;

CREATE OR REPLACE FUNCTION public.designer_remove_unattached_order_file(p_order_id uuid, p_order_file_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    where p.id = v_actor and p.role in ('designer', 'semi_admin', 'admin')
      and coalesce(p.employment_status, true) and p.deleted_at is null
  ) then
    raise exception 'Solo Diseño activo puede retirar archivos.';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if v_order.id is null or not private.works_for(v_order.designer_id)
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
$function$;

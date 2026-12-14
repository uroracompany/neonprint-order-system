-- Production file status: allow reverting a COMPLETED file back to termination, but only while the order has not been
-- sent to Delivery. Sending to Delivery happens when the last file is completed (order -> in_Completed, delivery_id set),
-- so only files completed before that last one can be reverted. Everything else of the RPC is unchanged from
-- 20261211210001 (guards, ownership, last-file delivery assignment, rework handoff). Reverting clears completed_at so a
-- later completion stamps a fresh date, and recalculate_order_production_status moves the order back to
-- in_Production / in_Termination automatically.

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
  -- A completed file can be reverted ONE step (back to termination) while the order has not been sent to Delivery.
  if file_row.status = 'completed' and p_next_status <> 'in_termination' then
    raise exception 'Un archivo completado solo puede volver a terminación.';
  end if;
  if p_next_status = 'in_production' and file_row.status <> 'in_termination' then raise exception 'Solo archivos en terminación pueden volver a Producción.'; end if;
  if p_next_status = 'in_termination' and file_row.status not in ('in_production', 'completed') then raise exception 'Solo archivos en Producción pueden pasar a terminación.'; end if;
  if p_next_status = 'completed' and file_row.status <> 'in_termination' then raise exception 'El archivo debe estar en terminación antes de completarse.'; end if;

  select * into order_row from public.orders where id = file_row.order_id for update;
  if order_row.status in ('cancelled', 'in_Delivered') then raise exception 'La orden ya no está disponible para Producción.'; end if;
  -- in_Completed means the last file was completed and the order was handed to Delivery: no more reverting.
  -- (delivery_id alone is not used: it is preserved while a Delivery-returned order is reworked in Production.)
  if file_row.status = 'completed' and order_row.status = 'in_Completed' then
    raise exception 'La orden ya fue enviada a Entrega; no se puede revertir este archivo.';
  end if;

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
  set status = p_next_status, updated_by = v_uid, updated_at = now(),
      completed_at = case when file_row.status = 'completed' then null else completed_at end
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

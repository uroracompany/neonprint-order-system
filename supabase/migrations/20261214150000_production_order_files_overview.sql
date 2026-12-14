-- Production detail: show every file of the order (read-only for files that belong to another operator or area)
-- and keep their status live.
--
-- 1) get_production_order_files_overview: read-only metadata of all non-reference files of an order. RLS on
--    order_production_files only lets a producer SELECT the rows assigned to them, so this definer RPC is the only
--    read path for the rest. It returns NO url, storage key or size: another area's file can be seen (label, area,
--    owner, status) but never opened or downloaded through it. Access guard = get_production_order_team's guard.
-- 2) broadcast_production_file_realtime_change: file status/ownership changes by a teammate do not reach the other
--    operators (postgres_changes is filtered by RLS and no orders row changes). Reuse the existing PRIVATE per-user
--    broadcast (topic orders:user:<uid>, event order_changed, protected by the realtime.messages policy already in
--    place) so the Production screen refreshes without a new channel or client subscription. Payload = change signal.

create or replace function public.get_production_order_files_overview(p_order_id uuid)
returns table (
  id uuid,
  production_area_code text,
  production_area_label text,
  public_label text,
  filename text,
  status text,
  assigned_to uuid,
  assigned_name text,
  is_mine boolean,
  updated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'No tienes una sesión activa.'; end if;
  if not (public.current_profile_is_admin() or public.producer_can_access_order(p_order_id)) then
    raise exception 'No tienes acceso a esta orden.';
  end if;

  return query
  select
    opf.id,
    opf.production_area_code::text,
    coalesce(pa.label, opf.production_area_code)::text,
    opf.public_label::text,
    opf.filename::text,
    coalesce(opf.status, 'pending')::text,
    opf.assigned_to,
    case when opf.assigned_to is null then null
         else coalesce(nullif(profile.name, ''), 'Usuario de producción') end::text,
    opf.assigned_to is not distinct from (select auth.uid()),
    opf.updated_at
  from public.order_production_files opf
  left join public.production_areas pa on pa.code = opf.production_area_code
  left join public.profiles profile on profile.id = opf.assigned_to
  where opf.order_id = p_order_id
    and coalesce(opf.design_asset_role, '') <> 'reference'
  order by opf.production_area_code nulls last, opf.created_at, opf.id;
end;
$$;

revoke all on function public.get_production_order_files_overview(uuid) from public, anon;
grant execute on function public.get_production_order_files_overview(uuid) to authenticated;

create or replace function public.broadcast_production_file_realtime_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order_id uuid := case when tg_op = 'DELETE' then old.order_id else new.order_id end;
  v_order public.orders;
  v_recipient uuid;
  v_changed_at timestamptz := clock_timestamp();
begin
  select o.* into v_order from public.orders o where o.id = v_order_id;

  if v_order.id is not null then
    foreach v_recipient in array public.order_realtime_recipient_ids(v_order, v_order)
    loop
      begin
        perform realtime.send(
          jsonb_build_object(
            'order_id', v_order_id,
            'operation', 'UPDATE',
            'changed_at', v_changed_at
          ),
          'order_changed',
          'orders:user:' || v_recipient::text,
          true
        );
      exception
        when others then
          raise warning 'Could not broadcast production file change of order % to user %: %', v_order_id, v_recipient, sqlerrm;
      end;
    end loop;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

revoke all on function public.broadcast_production_file_realtime_change() from public, anon, authenticated;

drop trigger if exists trg_broadcast_production_file_realtime_change on public.order_production_files;
create trigger trg_broadcast_production_file_realtime_change
after insert or update of status, production_area_code, assigned_to, public_label or delete
on public.order_production_files
for each row execute function public.broadcast_production_file_realtime_change();

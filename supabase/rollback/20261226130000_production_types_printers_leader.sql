-- Reverse of supabase/migrations/20261226130000_production_types_printers_leader.sql.
-- Publish first the code from before it: the new screens read these columns. It loses the type of each file, the printers and
-- who leads; the orders, their files and their states stay. To work without a room it is NOT needed: take the leader off in
-- Administración, Producción.
begin;

-- Changes one line of a function that stays as it is, whatever line endings it was saved with. Stops if the line is not there
-- exactly once.
create function pg_temp.patch(p_function text, p_line text, p_new text) returns void language plpgsql as $$
declare v_def text := replace(pg_get_functiondef(p_function::regprocedure), chr(13), '');
begin
  if (length(v_def) - length(replace(v_def, p_line, ''))) / length(p_line) <> 1 then raise exception 'Could not patch %', p_function; end if;
  execute replace(v_def, p_line, p_new);
end $$;

drop policy if exists order_production_files_select_room on public.order_production_files;
drop trigger if exists trg_broadcast_production_file_work_change on public.order_production_files;
drop trigger if exists trg_settle_production_file_work on public.order_production_files;

-- Who can read the orders of Producción: in my_production_orders since 20261227010000, whose reverse leaves that function.
do $do$ begin
if to_regprocedure('public.my_production_orders()') is not null then
  perform pg_temp.patch('public.my_production_orders()',
  $s$  -- The room sees the orders of its area once they are in Producción.
  union
  select file.order_id from public.order_production_files file join public.orders room_order on room_order.id = file.order_id
  where file.production_area_code = (select public.my_production_room())
    and room_order.status in ('in_Production', 'in_Termination', 'in_Completed', 'in_Delivered')
$s$, '');
else
  perform pg_temp.patch('public.producer_can_access_order(uuid)',
  $s$-- The room sees the orders of its area once they are in Producción.
    or exists (
      select 1
      from public.order_production_files opf
      join public.orders room_order on room_order.id = opf.order_id
      where opf.order_id = p_order_id
        and opf.production_area_code = (select public.my_production_room())
        and room_order.status in ('in_Production', 'in_Termination', 'in_Completed', 'in_Delivered')
    )
    or exists (
      select 1
      from public.delivery_rework_handoffs handoff$s$,
  $s$or exists (
      select 1
      from public.delivery_rework_handoffs handoff$s$);
end if;
end $do$;
select pg_temp.patch('public.update_production_file_status(uuid,text,uuid)',
  'and (opf.assigned_to = v_uid or opf.production_area_code = public.my_production_room())',
  'and opf.assigned_to = v_uid');
select pg_temp.patch('public.will_complete_production_order(uuid)',
  'and (opf.assigned_to = v_uid or opf.production_area_code = public.my_production_room())',
  'and opf.assigned_to = v_uid');
select pg_temp.patch('public.get_active_delivery_rework_context(uuid[])',
  $s$and (item.recipient_id = v_actor or item.production_area_code = public.my_production_room())
        and item.cancelled_at is null
    ), '[]'::jsonb)$s$,
  $s$and item.recipient_id = v_actor
        and item.cancelled_at is null
    ), '[]'::jsonb)$s$);
select pg_temp.patch('public.order_realtime_recipient_ids(public.orders,public.orders)',
  $s$
    union all
    select person.id from order_versions
    join public.order_production_files file on file.order_id = (order_row).id
    join public.production_areas area on area.code = file.production_area_code and area.is_active and area.leader_id is not null
    join public.profiles person on person.role = area.producer_role
    where (order_row).status in ('in_Production', 'in_Termination', 'in_Completed', 'in_Delivered')
  )
  select coalesce(array_agg(distinct candidate.recipient_id)$s$,
  $s$
  )
  select coalesce(array_agg(distinct candidate.recipient_id)$s$);

do $$
declare
  v_now constant text := 'public.designer_configure_order_file(uuid,uuid,text,text,text,uuid,text)';
  v_def text := pg_get_functiondef(v_now::regprocedure);
begin
  v_def := replace(v_def, ', p_print_type text DEFAULT NULL::text)', ')');
  v_def := regexp_replace(v_def, 'assigned_to=case when v_file.*?, updated_by=v_actor', 'assigned_to=v_owner, updated_by=v_actor');
  if v_def like '%print_type%' then raise exception 'Could not restore %', v_now; end if;
  execute 'drop function ' || v_now;
  execute v_def;
end $$;
revoke all on function public.designer_configure_order_file(uuid, uuid, text, text, text, uuid) from public, anon;
grant execute on function public.designer_configure_order_file(uuid, uuid, text, text, text, uuid) to authenticated, service_role;

drop function public.get_production_order_files_overview(uuid);
create function public.get_production_order_files_overview(p_order_id uuid)
 RETURNS TABLE(id uuid, production_area_code text, production_area_label text, public_label text, filename text, status text, assigned_to uuid, assigned_name text, is_mine boolean, updated_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
$function$;
revoke all on function public.get_production_order_files_overview(uuid) from public, anon;
grant execute on function public.get_production_order_files_overview(uuid) to authenticated, service_role;

drop function public.start_production_file(uuid, boolean), public.assign_production_printer(uuid, uuid),
  public.set_production_file_type(uuid, text), public.set_production_area_leader(text, uuid),
  public.save_production_printer(uuid, text, text, boolean), public.my_production_room(),
  private.lock_production_file(uuid, boolean), private.settle_production_file_work(), private.print_type_area(text);
alter table public.order_production_files drop column machine_started_at, drop column printer_id, drop column print_type;
drop table public.production_printers;
alter table public.production_areas drop column leader_id;

commit;

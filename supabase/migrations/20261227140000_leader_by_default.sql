-- Who leads an area receives its work by default, and Diseño can choose another person (ADR 0010).
-- 1. Diseño can change who receives the files of an area of the order, while they have not been started. Before, the first one stayed.
-- 2. What is given to another person goes straight to them: it does not wait for the leader to choose its printer.
-- 3. A new leader receives what has not been started, and what loses its printer goes back to them.
-- It changes no order by itself, but who has what waits in an area that already has a leader.
-- Changes the lines of a function that stays as it is, whatever line endings they were saved with. Stops if they are not there
-- exactly once.
create function pg_temp.patch(p_function text, p_line text, p_new text) returns void language plpgsql as $$
declare v_def text := replace(pg_get_functiondef(p_function::regprocedure), chr(13), '');
begin
  p_line := replace(p_line, chr(13), '');
  p_new := replace(p_new, chr(13), '');
  if (length(v_def) - length(replace(v_def, p_line, ''))) / length(p_line) <> 1 then
    raise exception 'Could not patch %: %', p_function, left(p_line, 60);
  end if;
  execute replace(v_def, p_line, p_new);
end $$;

create function private.hand_area_to_leader(p_area_code text, p_previous uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_leader uuid := (select leader_id from public.production_areas where code = p_area_code);
begin
  -- Without a leader before, everything that waits; with one, what was of theirs: what somebody gave to another person stays.
  if v_leader is null or v_leader is not distinct from p_previous then return; end if;
  update public.order_production_assignments assignment set assigned_to = v_leader, updated_at = now()
  from public.orders o
  where o.id = assignment.order_id and o.status not in ('in_Completed', 'in_Delivered', 'cancelled') and assignment.production_area_code = p_area_code
    and assignment.assigned_to is distinct from v_leader and assignment.assigned_to = coalesce(p_previous, assignment.assigned_to);
  update public.order_production_files file set assigned_to = v_leader, updated_at = now()
  from public.orders o
  where o.id = file.order_id and o.status not in ('in_Completed', 'in_Delivered', 'cancelled') and file.production_area_code = p_area_code
    and file.status in ('pending', 'in_production') and file.machine_started_at is null and file.printer_id is null
    and file.assigned_to is distinct from v_leader and file.assigned_to = coalesce(p_previous, file.assigned_to);
end $$;
revoke execute on function private.hand_area_to_leader(text, uuid) from public, anon, authenticated;

select pg_temp.patch('public.start_production_file(uuid,boolean)',
  $s$  if p_started and v_file.printer_id is null and (v_file.production_area_code = public.my_production_room() or (public.current_profile_is_admin()
    and exists (select 1 from public.production_areas area where area.code = v_file.production_area_code and area.leader_id is not null))) then
$s$,
  $s$  if p_started and v_file.printer_id is null and exists (select 1 from public.production_areas area
    where area.code = v_file.production_area_code and area.is_active and area.leader_id = coalesce(v_file.assigned_to, area.leader_id)) then
$s$);
select pg_temp.patch('private.settle_production_file_work()',
  $s$    if new.status <> 'completed' then new.machine_started_at := null; end if;
  end if;
  return new;
$s$,
  $s$    if new.status <> 'completed' then new.machine_started_at := null; end if;
  end if;

  -- What loses its printer waits for whoever leads the area, even if somebody had started it before.
  if old.printer_id is not null and new.printer_id is null and new.machine_started_at is null and new.status in ('pending', 'in_production')
    and new.assigned_to is not distinct from old.assigned_to and new.production_area_code is not distinct from old.production_area_code then
    new.assigned_to := coalesce((select person.id from public.production_areas area join public.profiles person on person.id = area.leader_id
      where area.code = new.production_area_code and person.deleted_at is null and coalesce(person.employment_status, true)), new.assigned_to);
  end if;
  return new;
$s$);
select pg_temp.patch('public.set_production_area_leader(text,uuid)',
  $s$
begin
  if not public.current_profile_is_admin() then$s$,
  $s$
declare v_previous uuid := (select leader_id from public.production_areas where code = p_area_code);
begin
  if not public.current_profile_is_admin() then$s$);
select pg_temp.patch('public.set_production_area_leader(text,uuid)',
  $s$  update public.production_areas set leader_id = p_leader_id where code = p_area_code;
$s$,
  $s$  update public.production_areas set leader_id = p_leader_id where code = p_area_code;
  perform private.hand_area_to_leader(p_area_code, v_previous);
$s$);
select pg_temp.patch('public.designer_configure_order_file(uuid,uuid,text,text,text,uuid,text)',
  $s$v_role text; v_owner uuid; v_updated$s$,
  $s$v_role text; v_owner uuid; v_previous uuid; v_updated$s$);
select pg_temp.patch('public.designer_configure_order_file(uuid,uuid,text,text,text,uuid,text)',
  $s$    if not exists(select 1 from public.profiles p where p.id=v_owner and$s$,
  $s$    v_previous := v_owner;
    if (p_assigned_to is not null and p_assigned_to is distinct from v_owner) or not exists(select 1 from public.profiles p where p.id=v_owner and$s$);
select pg_temp.patch('public.designer_configure_order_file(uuid,uuid,text,text,text,uuid,text)',
  $s$        on conflict(order_id,production_area_code) do update set assigned_to=excluded.assigned_to,assigned_by=excluded.assigned_by,updated_at=now();
$s$,
  $s$        on conflict(order_id,production_area_code) do update set assigned_to=excluded.assigned_to,assigned_by=excluded.assigned_by,updated_at=now();
      -- An area has one person in the whole order: the other files that wait there go too.
      update public.order_production_files set assigned_to=v_owner,updated_by=v_actor,updated_at=now()
        where order_id=p_order_id and id<>p_file_id and production_area_code=p_area_code and assigned_to is not distinct from v_previous
        and status in ('pending','in_production') and machine_started_at is null and printer_id is null;
$s$);
select pg_temp.patch('public.designer_configure_order_file(uuid,uuid,text,text,text,uuid,text)',
  $s$assigned_to=case when v_file.status<>'pending' and v_file.production_area_code is not distinct from nullif(trim(coalesce(p_area_code,'')),'')
$s$,
  $s$assigned_to=case when v_file.status<>'pending' and v_file.production_area_code is not distinct from nullif(trim(coalesce(p_area_code,'')),'')
      and (v_owner is not distinct from v_previous or v_file.status<>'in_production' or v_file.machine_started_at is not null or v_file.printer_id is not null)
$s$);

-- Areas that already had a leader: until now everything without a printer waited for them.
select private.hand_area_to_leader(code, null) from public.production_areas where leader_id is not null;

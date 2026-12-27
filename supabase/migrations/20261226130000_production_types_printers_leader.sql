-- Producción (ADR 0010): the type of each file, the printers, the leader of an area and when a file really enters the machine.
--
-- An area with a leader works as a ROOM: everything reaches the leader, who sends each file to a PRINTER, and everybody of the
-- area sees and works the files of that printer. An area without one works as always, each file with its person. No area has a
-- leader until Administración chooses it, so applying this migration changes nothing for the users.
-- Run it before publishing the code: the new screens read these columns.

-- 1. Who leads, the printers and what each file remembers -------------------------------------------------------------------

alter table public.production_areas add column leader_id uuid references public.profiles(id);
comment on column public.production_areas.leader_id is 'Who receives and distributes the work of the area. With a leader, the area is a room that shares its files.';

create table public.production_printers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 40),
  print_type text not null check (print_type in ('estandar', 'roland')),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index production_printers_active_name on public.production_printers (lower(btrim(name))) where is_active;
alter table public.production_printers enable row level security;
revoke all on public.production_printers from public, anon, authenticated;
grant select on public.production_printers to authenticated, service_role;
create policy production_printers_select on public.production_printers for select to authenticated using (true);

insert into public.production_printers(name, print_type)
values ('Estándar 1', 'estandar'), ('Estándar 2', 'estandar'), ('Estándar 3', 'estandar'), ('Roland', 'roland');

alter table public.order_production_files
  add column print_type text constraint order_production_files_print_type_check check (print_type in ('textil', 'uv', 'estandar', 'roland')),
  add column printer_id uuid references public.production_printers(id),
  add column machine_started_at timestamptz;
create index order_production_files_printer_idx on public.order_production_files (printer_id) where printer_id is not null;
comment on column public.order_production_files.machine_started_at is 'When somebody pressed Empezar. In production without it, the file waits its turn.';

-- 2. Rules that hold whoever writes the file --------------------------------------------------------------------------------

create function private.print_type_area(p_print_type text) returns text language sql immutable set search_path = '' as $$
  select case when p_print_type in ('textil', 'uv') then 'dtf' when p_print_type in ('estandar', 'roland') then 'ploteo' end
$$;

create function private.settle_production_file_work() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- A type belongs to one area, and a printer makes one type.
  if private.print_type_area(new.print_type) is distinct from new.production_area_code then new.print_type := null; end if;
  if new.printer_id is not null and not exists (
    select 1 from public.production_printers p where p.id = new.printer_id and p.print_type = new.print_type
  ) then new.printer_id := null; end if;
  if tg_op = 'INSERT' then return new; end if;

  if new.status = 'in_termination' then
    new.machine_started_at := coalesce(new.machine_started_at, now());
  elsif new.status = 'pending' or old.status = 'completed'
    -- Another person, area or printer has it now, and has not started it.
    or (new.machine_started_at is not distinct from old.machine_started_at and (
      new.assigned_to is distinct from old.assigned_to or new.printer_id is distinct from old.printer_id
      or new.production_area_code is distinct from old.production_area_code)) then
    if new.status <> 'completed' then new.machine_started_at := null; end if;
  end if;
  return new;
end $$;
create trigger trg_settle_production_file_work before insert or update on public.order_production_files
  for each row execute function private.settle_production_file_work();

-- 3. The room: who is in it and what they see -------------------------------------------------------------------------------

-- The area of whoever asks, only if it has a leader. Null for everybody else.
create function public.my_production_room() returns text language sql stable security definer set search_path = '' as $$
  select area.code from public.profiles person
  join public.production_areas area on area.producer_role = person.role and area.is_active and area.leader_id is not null
  where person.id = (select auth.uid()) and person.deleted_at is null and coalesce(person.employment_status, true)
$$;

-- Changes one line of a function that stays as it is, whatever line endings it was saved with. Stops if the line is not there
-- exactly once.
create function pg_temp.patch(p_function text, p_line text, p_new text) returns void language plpgsql as $$
declare v_def text := replace(pg_get_functiondef(p_function::regprocedure), chr(13), '');
begin
  if (length(v_def) - length(replace(v_def, p_line, ''))) / length(p_line) <> 1 then raise exception 'Could not patch %', p_function; end if;
  execute replace(v_def, p_line, p_new);
end $$;

select pg_temp.patch('public.producer_can_access_order(uuid)', $s$or exists (
      select 1
      from public.delivery_rework_handoffs handoff$s$, $s$-- The room sees the orders of its area once they are in Producción.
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
      from public.delivery_rework_handoffs handoff$s$);
select pg_temp.patch('public.update_production_file_status(uuid,text,uuid)',
  'and opf.assigned_to = v_uid', 'and (opf.assigned_to = v_uid or opf.production_area_code = public.my_production_room())');
select pg_temp.patch('public.will_complete_production_order(uuid)',
  'and opf.assigned_to = v_uid', 'and (opf.assigned_to = v_uid or opf.production_area_code = public.my_production_room())');
select pg_temp.patch('public.get_active_delivery_rework_context(uuid[])',
  $s$and item.recipient_id = v_actor
        and item.cancelled_at is null
    ), '[]'::jsonb)$s$,
  $s$and (item.recipient_id = v_actor or item.production_area_code = public.my_production_room())
        and item.cancelled_at is null
    ), '[]'::jsonb)$s$);

create policy order_production_files_select_room on public.order_production_files for select to authenticated
  using (production_area_code = (select public.my_production_room()) and public.producer_can_access_order(order_id));

-- What changes in an order of the room reaches everybody in it.
select pg_temp.patch('public.order_realtime_recipient_ids(public.orders,public.orders)', $s$
  )
  select coalesce(array_agg(distinct candidate.recipient_id)$s$, $s$
    union all
    select person.id from order_versions
    join public.order_production_files file on file.order_id = (order_row).id
    join public.production_areas area on area.code = file.production_area_code and area.is_active and area.leader_id is not null
    join public.profiles person on person.role = area.producer_role
    where (order_row).status in ('in_Production', 'in_Termination', 'in_Completed', 'in_Delivered')
  )
  select coalesce(array_agg(distinct candidate.recipient_id)$s$);
create trigger trg_broadcast_production_file_work_change after update of print_type, printer_id on public.order_production_files
  for each row execute function public.broadcast_production_file_realtime_change();

-- 4. The work: start, distribute, correct the type ---------------------------------------------------------------------------

-- The file, locked, if whoever asks may work on it: its person, the room, or its leader and Administración when p_as_leader.
create function private.lock_production_file(p_file_id uuid, p_as_leader boolean) returns public.order_production_files
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_file public.order_production_files; v_status text; v_leads boolean; v_works boolean;
begin
  if v_uid is null then raise exception 'No tienes una sesión activa.'; end if;
  select * into v_file from public.order_production_files where id = p_file_id for update;
  v_leads := public.current_profile_is_admin() or exists (
    select 1 from public.production_areas area where area.code = v_file.production_area_code and area.leader_id = v_uid
      and area.code = public.my_production_room());
  v_works := v_leads or coalesce(v_file.production_area_code = public.my_production_room(), false)
    or (coalesce(v_file.assigned_to = v_uid, false) and exists (
      select 1 from public.profiles person join public.production_areas area on area.producer_role = person.role and area.is_active
      where person.id = v_uid and area.code = v_file.production_area_code and person.deleted_at is null and coalesce(person.employment_status, true)));
  if v_file.id is null or v_works is not true then raise exception 'No tienes acceso a este archivo de Producción.'; end if;
  if p_as_leader and v_leads is not true then raise exception 'Solo quien lidera el área reparte el trabajo.'; end if;
  select status into v_status from public.orders where id = v_file.order_id for update;
  if v_status is null or v_status not in ('in_Production', 'in_Termination') then raise exception 'La orden ya no está disponible para Producción.'; end if;
  return v_file;
end $$;

-- Empezar: the file enters the machine, in the name of whoever pressed. With p_started false it waits its turn again.
create function public.start_production_file(p_file_id uuid, p_started boolean default true) returns public.order_production_files
language plpgsql security definer set search_path = '' as $$
declare v_file public.order_production_files := private.lock_production_file(p_file_id, false); v_uid uuid := auth.uid();
begin
  if v_file.status not in ('pending', 'in_production') then raise exception 'Este archivo ya pasó por la máquina.'; end if;
  if p_started and v_file.machine_started_at is not null then
    if v_file.assigned_to = v_uid then return v_file; end if;
    raise exception 'Este archivo ya lo empezó %.', (select coalesce(nullif(btrim(name), ''), 'otra persona') from public.profiles where id = v_file.assigned_to);
  end if;
  if p_started and v_file.printer_id is null and v_file.production_area_code = public.my_production_room() then
    raise exception 'Este archivo todavía no tiene impresora.';
  end if;
  perform set_config('app.neonprint_order_command', 'on', true);
  update public.order_production_files set status = 'in_production', machine_started_at = case when p_started then now() end,
    assigned_to = case when p_started then v_uid else assigned_to end, updated_by = v_uid
  where id = p_file_id returning * into v_file;
  perform public.recalculate_order_production_status(v_file.order_id);
  return v_file;
end $$;

-- The leader sends a file to a printer, or takes it back (null). The printer says the type.
create function public.assign_production_printer(p_file_id uuid, p_printer_id uuid) returns public.order_production_files
language plpgsql security definer set search_path = '' as $$
declare v_file public.order_production_files := private.lock_production_file(p_file_id, true); v_uid uuid := auth.uid(); v_type text;
begin
  if v_file.status not in ('pending', 'in_production') or v_file.machine_started_at is not null then
    raise exception 'Este archivo ya está en máquina.';
  end if;
  if p_printer_id is not null then
    select print_type into v_type from public.production_printers where id = p_printer_id and is_active for share;
    if v_type is null or private.print_type_area(v_type) is distinct from v_file.production_area_code then
      raise exception 'Elige una impresora activa de esta área.';
    end if;
  end if;
  update public.order_production_files set printer_id = p_printer_id, print_type = coalesce(v_type, print_type), updated_by = v_uid
  where id = p_file_id returning * into v_file;
  if p_printer_id is not null then
    -- It is new for the rest of the room, until each one opens it.
    insert into public.order_assignment_receipts(order_id, user_id, assignment_module, assignment_source, source_assignment_id)
    select v_file.order_id, person.id, 'production', 'production_printer', v_file.id
    from public.profiles person join public.production_areas area on area.producer_role = person.role and area.code = v_file.production_area_code
    where person.id not in (v_uid, area.leader_id) and person.deleted_at is null and coalesce(person.employment_status, true)
      and not exists (select 1 from public.order_assignment_receipts seen where seen.order_id = v_file.order_id
        and seen.user_id = person.id and seen.assignment_module = 'production' and seen.seen_at is null);
  end if;
  return v_file;
end $$;

-- The type of a file that came without it, or with the wrong one.
create function public.set_production_file_type(p_file_id uuid, p_print_type text) returns public.order_production_files
language plpgsql security definer set search_path = '' as $$
declare v_file public.order_production_files := private.lock_production_file(p_file_id, false);
begin
  if private.print_type_area(p_print_type) is distinct from v_file.production_area_code then raise exception 'Elige un tipo de esta área.'; end if;
  if v_file.status not in ('pending', 'in_production') or (v_file.printer_id is not null and v_file.machine_started_at is not null) then
    raise exception 'Este archivo ya está en máquina.';
  end if;
  update public.order_production_files set print_type = p_print_type, updated_by = auth.uid() where id = p_file_id returning * into v_file;
  return v_file;
end $$;

-- 5. Administración ----------------------------------------------------------------------------------------------------------

create function public.set_production_area_leader(p_area_code text, p_leader_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.current_profile_is_admin() then raise exception 'Solo Administración elige quién lidera un área.'; end if;
  if not exists (select 1 from public.production_printers p where private.print_type_area(p.print_type) = p_area_code) then
    raise exception 'Esta área no reparte su trabajo entre impresoras.';
  end if;
  if p_leader_id is not null and not exists (
    select 1 from public.profiles person join public.production_areas area on area.producer_role = person.role and area.code = p_area_code
    where person.id = p_leader_id and person.deleted_at is null and coalesce(person.employment_status, true)
  ) then raise exception 'Elige una persona activa de esta área.'; end if;
  update public.production_areas set leader_id = p_leader_id where code = p_area_code;
end $$;

-- A new printer (p_id null) or a change. What waited for a printer that stops, or makes something else now, goes back to the leader.
create function public.save_production_printer(p_id uuid, p_name text, p_print_type text, p_is_active boolean default true)
returns public.production_printers language plpgsql security definer set search_path = '' as $$
declare v_printer public.production_printers; v_name text := btrim(coalesce(p_name, ''));
begin
  if not public.current_profile_is_admin() then raise exception 'Solo Administración cambia las impresoras.'; end if;
  if char_length(v_name) not between 1 and 40 then raise exception 'Escribe el nombre de la impresora (hasta 40 letras).'; end if;
  if private.print_type_area(p_print_type) is distinct from 'ploteo' then raise exception 'Elige el tipo de la impresora.'; end if;
  if p_is_active and exists (select 1 from public.production_printers p where p.is_active and lower(btrim(p.name)) = lower(v_name) and p.id is distinct from p_id) then
    raise exception 'Ya hay una impresora con ese nombre.';
  end if;
  if p_id is null then
    insert into public.production_printers(name, print_type, is_active) values (v_name, p_print_type, p_is_active) returning * into v_printer;
    return v_printer;
  end if;
  update public.production_printers set name = v_name, print_type = p_print_type, is_active = p_is_active where id = p_id returning * into v_printer;
  if v_printer.id is null then raise exception 'La impresora no existe.'; end if;
  update public.order_production_files set printer_id = null, updated_by = auth.uid()
  where printer_id = p_id and status in ('pending', 'in_production') and machine_started_at is null
    and (not p_is_active or print_type is distinct from p_print_type);
  return v_printer;
end $$;

-- 6. Diseño chooses the type beside the area ----------------------------------------------------------------------------------

do $$
declare
  v_old constant text := 'public.designer_configure_order_file(uuid,uuid,text,text,text,uuid)';
  v_def text := replace(pg_get_functiondef(v_old::regprocedure), chr(13), '');
  v_new text;
begin
  v_new := replace(v_def, 'p_assigned_to uuid)', 'p_assigned_to uuid, p_print_type text DEFAULT NULL::text)');
  v_new := replace(v_new, 'assigned_to=v_owner, updated_by=v_actor',
    -- Diseño can name a file that Producción already has: it stays with whoever works on it.
    'assigned_to=case when v_file.status<>''pending'' and v_file.production_area_code is not distinct from nullif(trim(coalesce(p_area_code,'''')),'''')' || chr(10)
    || '      then coalesce(v_file.assigned_to,v_owner) else v_owner end,' || chr(10) || '    -- Without a type, the one it had; the table forgets it if it is of another area.' || chr(10)
    || '    print_type=coalesce(nullif(trim(coalesce(p_print_type,'''')),''''),print_type), updated_by=v_actor');
  if v_new not like '%p_print_type text DEFAULT%' or v_new not like '%print_type=coalesce%' then raise exception 'Could not patch %', v_old; end if;
  execute 'drop function ' || v_old;
  execute v_new;
end $$;

-- 7. What the page of an order reads of all its files -------------------------------------------------------------------------

drop function public.get_production_order_files_overview(uuid);
create function public.get_production_order_files_overview(p_order_id uuid)
returns table(id uuid, production_area_code text, production_area_label text, public_label text, filename text, status text,
  assigned_to uuid, assigned_name text, is_mine boolean, updated_at timestamptz, print_type text, printer_name text, machine_started_at timestamptz)
language plpgsql stable security definer set search_path = 'public' as $$
begin
  if auth.uid() is null then raise exception 'No tienes una sesión activa.'; end if;
  if not (public.current_profile_is_admin() or public.producer_can_access_order(p_order_id)) then
    raise exception 'No tienes acceso a esta orden.';
  end if;
  return query
  select opf.id, opf.production_area_code::text, coalesce(pa.label, opf.production_area_code)::text, opf.public_label::text,
    opf.filename::text, coalesce(opf.status, 'pending')::text, opf.assigned_to,
    case when opf.assigned_to is null then null else coalesce(nullif(profile.name, ''), 'Usuario de producción') end::text,
    opf.assigned_to is not distinct from (select auth.uid()) or coalesce(opf.production_area_code = public.my_production_room(), false),
    opf.updated_at, opf.print_type, printer.name, opf.machine_started_at
  from public.order_production_files opf
  left join public.production_areas pa on pa.code = opf.production_area_code
  left join public.profiles profile on profile.id = opf.assigned_to
  left join public.production_printers printer on printer.id = opf.printer_id
  where opf.order_id = p_order_id and coalesce(opf.design_asset_role, '') <> 'reference'
  order by opf.production_area_code nulls last, opf.created_at, opf.id;
end $$;

-- 8. Who may call what --------------------------------------------------------------------------------------------------------

revoke all on function private.print_type_area(text), private.settle_production_file_work(), private.lock_production_file(uuid, boolean)
  from public, anon, authenticated;
revoke all on function public.my_production_room(), public.start_production_file(uuid, boolean), public.assign_production_printer(uuid, uuid),
  public.set_production_file_type(uuid, text), public.set_production_area_leader(text, uuid),
  public.save_production_printer(uuid, text, text, boolean), public.get_production_order_files_overview(uuid),
  public.designer_configure_order_file(uuid, uuid, text, text, text, uuid, text) from public, anon;
grant execute on function public.my_production_room(), public.start_production_file(uuid, boolean), public.assign_production_printer(uuid, uuid),
  public.set_production_file_type(uuid, text), public.set_production_area_leader(text, uuid),
  public.save_production_printer(uuid, text, text, boolean), public.get_production_order_files_overview(uuid),
  public.designer_configure_order_file(uuid, uuid, text, text, text, uuid, text) to authenticated, service_role;

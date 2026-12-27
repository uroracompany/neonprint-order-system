-- DTF has its own printers too (ADR 0010): one for DTF Textil, one for DTF UV and one for Stickers, which is a new type of work.
-- Digital has none: its people work without a printer of their own.
-- DTF keeps working as always, each file with its person, until Administración chooses who leads it.
-- Run it before publishing the code: Diseño could not save the new type without it.

alter table public.production_printers drop constraint production_printers_print_type_check,
  add constraint production_printers_print_type_check check (print_type in ('textil', 'uv', 'sticker', 'estandar', 'roland'));
alter table public.order_production_files drop constraint order_production_files_print_type_check,
  add constraint order_production_files_print_type_check check (print_type in ('textil', 'uv', 'sticker', 'estandar', 'roland'));

create or replace function private.print_type_area(p_print_type text) returns text language sql immutable set search_path = '' as $$
  select case when p_print_type in ('textil', 'uv', 'sticker') then 'dtf' when p_print_type in ('estandar', 'roland') then 'ploteo' end
$$;

insert into public.production_printers(name, print_type)
select name, print_type from (values ('DTF Textil', 'textil'), ('DTF UV', 'uv'), ('Stickers', 'sticker')) as dtf(name, print_type)
where not exists (select 1 from public.production_printers p where p.is_active and lower(btrim(p.name)) = lower(dtf.name));

-- A new printer (p_id null) or a change, in any area that has them. A printer stays in its area. What waited for one that stops,
-- or makes something else now, goes back to the leader.
create or replace function public.save_production_printer(p_id uuid, p_name text, p_print_type text, p_is_active boolean default true)
returns public.production_printers language plpgsql security definer set search_path = '' as $$
declare v_printer public.production_printers; v_name text := btrim(coalesce(p_name, '')); v_area text := private.print_type_area(p_print_type);
begin
  if not public.current_profile_is_admin() then raise exception 'Solo Administración cambia las impresoras.'; end if;
  if char_length(v_name) not between 1 and 40 then raise exception 'Escribe el nombre de la impresora (hasta 40 letras).'; end if;
  if v_area is null then raise exception 'Elige el tipo de la impresora.'; end if;
  if p_is_active and exists (select 1 from public.production_printers p where p.is_active and lower(btrim(p.name)) = lower(v_name) and p.id is distinct from p_id) then
    raise exception 'Ya hay una impresora con ese nombre.';
  end if;
  if p_id is null then
    insert into public.production_printers(name, print_type, is_active) values (v_name, p_print_type, p_is_active) returning * into v_printer;
    return v_printer;
  end if;
  select * into v_printer from public.production_printers where id = p_id for update;
  if v_printer.id is null then raise exception 'La impresora no existe.'; end if;
  if private.print_type_area(v_printer.print_type) is distinct from v_area then raise exception 'La impresora es de otro departamento.'; end if;
  update public.production_printers set name = v_name, print_type = p_print_type, is_active = p_is_active where id = p_id returning * into v_printer;
  update public.order_production_files set printer_id = null, updated_by = auth.uid()
  where printer_id = p_id and status in ('pending', 'in_production') and machine_started_at is null
    and (not p_is_active or print_type is distinct from p_print_type);
  return v_printer;
end $$;

-- Reverse of supabase/migrations/20261226190000_dtf_printers.sql. Publish first the code from before it.
-- It removes the printers of DTF, takes its leader off and forgets which files were stickers; the files and their states stay.
begin;

update public.production_areas set leader_id = null where code = 'dtf';
update public.order_production_files set printer_id = null, print_type = nullif(print_type, 'sticker')
where print_type = 'sticker' or printer_id in (select id from public.production_printers where print_type in ('textil', 'uv', 'sticker'));
delete from public.production_printers where print_type in ('textil', 'uv', 'sticker');

alter table public.production_printers drop constraint production_printers_print_type_check,
  add constraint production_printers_print_type_check check (print_type in ('estandar', 'roland'));
alter table public.order_production_files drop constraint order_production_files_print_type_check,
  add constraint order_production_files_print_type_check check (print_type in ('textil', 'uv', 'estandar', 'roland'));

create or replace function private.print_type_area(p_print_type text) returns text language sql immutable set search_path = '' as $$
  select case when p_print_type in ('textil', 'uv') then 'dtf' when p_print_type in ('estandar', 'roland') then 'ploteo' end
$$;

create or replace function public.save_production_printer(p_id uuid, p_name text, p_print_type text, p_is_active boolean default true)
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

commit;

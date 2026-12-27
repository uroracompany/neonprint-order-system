-- Reverse of supabase/migrations/20261227150000_printer_names.sql. It can be used with any version of the code.
update public.production_printers printer set name = 'Estándar ' || right(printer.name, 1)
where printer.print_type = 'estandar' and printer.name in ('Impresora 1', 'Impresora 2', 'Impresora 3')
  and not exists (select 1 from public.production_printers other where lower(btrim(other.name)) = lower('Estándar ' || right(printer.name, 1)));

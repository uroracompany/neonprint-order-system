-- The machines of Ploteo are called "Impresora 1, 2 and 3": "Estándar" is the type of work, not the machine. One that
-- Administración already renamed keeps its name, and so does one whose new name is taken.
update public.production_printers printer set name = 'Impresora ' || right(printer.name, 1)
where printer.print_type = 'estandar' and printer.name in ('Estándar 1', 'Estándar 2', 'Estándar 3')
  and not exists (select 1 from public.production_printers other where lower(btrim(other.name)) = lower('Impresora ' || right(printer.name, 1)));

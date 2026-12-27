-- Behaviour of the types, the printers and the room of an area with a leader (ADR 0010) against a real database. It creates its
-- own people and orders and ends with a rollback: nothing is saved. Run it in staging or in a local copy, NEVER in production.
-- Ends with "production room: all checks passed"; the first check that fails stops it with its name.
begin;

create function pg_temp.be(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  perform set_config('app.neonprint_order_command', '', true);
end $$;
create function pg_temp.ok(p_name text, p_value boolean) returns void language plpgsql as $$
begin if p_value is not true then raise exception 'FAILED: %', p_name; end if; end $$;
create function pg_temp.refuses(p_name text, p_sql text, p_message text) returns void language plpgsql as $$
begin
  begin execute p_sql;
  exception when others then
    if position(p_message in sqlerrm) = 0 then raise exception 'FAILED: % (said: %)', p_name, sqlerrm; end if;
    return;
  end;
  raise exception 'FAILED: % (it was accepted)', p_name;
end $$;
create function pg_temp.person(p_role text) returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users(id, email) values (v_id, v_id || '@example.invalid');
  insert into public.profiles(id, name, role) values (v_id, p_role || ' de prueba', p_role)
    on conflict (id) do update set name = excluded.name, role = excluded.role;
  return v_id;
end $$;
-- How many files of the order this person can read, with the rules of the tables.
create function pg_temp.reads(p_user uuid, p_order uuid) returns bigint language plpgsql as $$
declare n bigint;
begin
  perform pg_temp.be(p_user);
  set local role authenticated;
  select count(*) into n from public.order_production_files f join public.orders o on o.id = f.order_id where o.id = p_order;
  reset role;
  return n;
end $$;
create function pg_temp.file(p_order uuid, p_name text, p_area text, p_owner uuid) returns uuid language plpgsql as $$
declare v_id uuid;
begin
  insert into public.order_files(order_id, provider, bucket, object_key, original_filename, content_type, size_bytes, category, status, uploaded_by)
  select p_order, 'supabase', 'order-docs', 'orders/' || p_order || '/' || p_name, p_name, 'image/png', 1000, 'design', 'uploaded', o.designer_id
  from public.orders o where o.id = p_order;
  insert into public.order_production_files(order_id, url, filename, public_label, production_area_code, assigned_to, design_asset_role, status)
  values (p_order, 'supabase://order-docs/orders/' || p_order || '/' || p_name, p_name, p_name, p_area, p_owner, 'internal_deliverable', 'pending') returning id into v_id;
  return v_id;
end $$;
create function pg_temp.is_new(p_user uuid, p_order uuid) returns boolean language sql as $$
  select exists (select 1 from public.order_assignment_receipts r where r.user_id = p_user and r.order_id = p_order
    and r.assignment_module = 'production' and r.seen_at is null) $$;

do $$
declare
  admin uuid := pg_temp.person('admin'); designer uuid := pg_temp.person('designer'); delivery uuid := pg_temp.person('delivery');
  leader uuid := pg_temp.person('ploteo_producer'); one uuid := pg_temp.person('ploteo_producer'); two uuid := pg_temp.person('ploteo_producer');
  dtf uuid := pg_temp.person('dtf_producer'); dtf2 uuid := pg_temp.person('dtf_producer');
  o uuid; banner uuid; vinyl uuid; shirt uuid; f public.order_production_files; printer uuid; roland uuid; other uuid; v_updated timestamptz;
begin
  update public.production_areas set leader_id = null;
  insert into public.orders(client_id, client_name, material, status, payment_status, order_type, order_design_type, invoice_assignment_mode,
    created_by, designer_id, delivery_id, description, preview_image, invoice_number)
  select c.id, c.name, '', 'in_Quote', 'parcial', 'orden normal', 'INTERNAL_DESING', 'cashier', designer, designer, delivery, 'Prueba', 'https://example.invalid/v.png', 'PRUEBA-' || left(gen_random_uuid()::text, 8)
  from public.clients c where c.deleted_at is null limit 1 returning id into o;
  banner := pg_temp.file(o, 'banner.pdf', 'ploteo', leader); vinyl := pg_temp.file(o, 'vinil.pdf', 'ploteo', leader);
  shirt := pg_temp.file(o, 'camisa.png', 'dtf', dtf);
  insert into public.order_production_assignments(order_id, production_area_code, assigned_to) values (o, 'ploteo', leader), (o, 'dtf', dtf);

  -- Administración: leader and printers
  perform pg_temp.be(leader);
  perform pg_temp.refuses('only admin names a leader', format('select public.set_production_area_leader(%L, %L)', 'ploteo', leader), 'Solo Administración');
  perform pg_temp.refuses('only admin adds a printer', $q$select public.save_production_printer(null, 'Otra', 'roland')$q$, 'Solo Administración');
  perform pg_temp.be(admin);
  perform pg_temp.refuses('the leader is of the area', format('select public.set_production_area_leader(%L, %L)', 'ploteo', dtf), 'de esta área');
  perform pg_temp.refuses('Digital has no printers to share', format('select public.set_production_area_leader(%L, null)', 'digital'), 'no reparte');
  select id into roland from public.save_production_printer(null, 'Prueba S', 'sticker');
  perform pg_temp.refuses('a printer stays in its area', format('select public.save_production_printer(%L, %L, %L)', roland, 'Prueba S', 'roland'), 'otro departamento');
  select id into printer from public.save_production_printer(null, 'Prueba E', 'estandar');
  select id into other from public.save_production_printer(null, 'Prueba E2', 'estandar');
  select id into roland from public.save_production_printer(null, 'Prueba R', 'roland');
  perform pg_temp.refuses('no two printers with one name', $q$select public.save_production_printer(null, ' prueba e ', 'roland')$q$, 'Ya hay una impresora');

  -- The room is only for what Caja already authorized
  perform public.set_production_area_leader('ploteo', leader);
  perform pg_temp.ok('before Producción the room sees nothing', pg_temp.reads(one, o) = 0);
  perform pg_temp.be(admin); perform public.set_production_area_leader('ploteo', null);

  -- Without a leader each file is of its person, as always
  perform set_config('app.neonprint_order_command', 'on', true);
  update public.orders set status = 'in_Production' where id = o;
  update public.order_production_files set status = 'in_production' where order_id = o;
  perform pg_temp.ok('no leader: only its person', pg_temp.reads(leader, o) = 2 and pg_temp.reads(one, o) = 0);
  perform pg_temp.be(one);
  perform pg_temp.refuses('no leader: not another', format('select public.start_production_file(%L)', banner), 'No tienes acceso');

  -- With a leader the area is a room
  perform pg_temp.be(admin); perform public.set_production_area_leader('ploteo', leader);
  perform pg_temp.ok('the room sees its area', pg_temp.reads(one, o) = 2 and pg_temp.reads(leader, o) = 2);
  perform pg_temp.ok('DTF sees its own', pg_temp.reads(dtf, o) = 1 and pg_temp.reads(dtf2, o) = 0);
  perform pg_temp.ok('changes reach the room', (select one = any(public.order_realtime_recipient_ids(ord, ord)) and not dtf2 = any(public.order_realtime_recipient_ids(ord, ord))
    from public.orders ord where ord.id = o));

  -- Distribute
  perform pg_temp.be(one);
  perform pg_temp.refuses('waits for a printer', format('select public.start_production_file(%L)', banner), 'no tiene impresora');
  perform pg_temp.refuses('only the leader distributes', format('select public.assign_production_printer(%L, %L)', banner, printer), 'Solo quien lidera');
  perform pg_temp.ok('not new before', not pg_temp.is_new(one, o));
  perform pg_temp.be(leader);
  f := public.assign_production_printer(banner, printer);
  perform pg_temp.ok('the printer says the type', f.printer_id = printer and f.print_type = 'estandar');
  perform pg_temp.ok('new for the room', pg_temp.is_new(one, o) and pg_temp.is_new(two, o));
  f := public.set_production_file_type(banner, 'roland');
  perform pg_temp.ok('another type leaves the printer', f.printer_id is null and f.print_type = 'roland');
  perform pg_temp.refuses('a type of another area', format('select public.set_production_file_type(%L, %L)', banner, 'uv'), 'Elige un tipo');
  perform public.assign_production_printer(banner, printer);

  -- A printer that stops gives back what waited
  perform pg_temp.be(admin); perform public.save_production_printer(printer, 'Prueba E', 'estandar', false);
  select * into f from public.order_production_files where id = banner;
  perform pg_temp.ok('back to the leader', f.printer_id is null and f.print_type = 'estandar');
  perform pg_temp.be(leader);
  perform pg_temp.refuses('not to a stopped one', format('select public.assign_production_printer(%L, %L)', banner, printer), 'impresora activa');
  perform public.assign_production_printer(banner, other); perform public.assign_production_printer(vinyl, roland);

  -- Start
  perform pg_temp.be(one); f := public.start_production_file(banner);
  perform pg_temp.ok('starts in the name of whoever pressed', f.assigned_to = one and f.machine_started_at is not null and f.status = 'in_production');
  perform pg_temp.ok('starting twice is the same', (public.start_production_file(banner)).assigned_to = one);
  perform pg_temp.be(two);
  perform pg_temp.refuses('not started by two', format('select public.start_production_file(%L)', banner), 'ya lo empezó');
  perform pg_temp.be(leader);
  perform pg_temp.refuses('in the machine it stays', format('select public.assign_production_printer(%L, %L)', banner, roland), 'ya está en máquina');
  perform pg_temp.be(two); f := public.start_production_file(banner, false);
  perform pg_temp.ok('waits its turn again', f.machine_started_at is null and f.printer_id = other);
  f := public.start_production_file(banner);
  perform pg_temp.ok('another person takes it', f.assigned_to = two);

  -- Diseño names it and says its type: nobody loses it
  perform pg_temp.be(designer);
  perform public.designer_configure_order_file(o, banner, 'supabase://order-docs/orders/' || o || '/banner.pdf', 'Banner de la entrada', 'ploteo', null);
  select * into f from public.order_production_files where id = banner;
  perform pg_temp.ok('stays with whoever started it', f.public_label = 'Banner de la entrada' and f.assigned_to = two and f.machine_started_at is not null
    and f.printer_id = other and f.print_type = 'estandar');
  perform public.designer_configure_order_file(o, shirt, 'supabase://order-docs/orders/' || o || '/camisa.png', 'Camisa', 'dtf', null, 'uv');
  perform pg_temp.ok('Diseño says the type', (select print_type from public.order_production_files where id = shirt) = 'uv');
  perform public.designer_configure_order_file(o, shirt, 'supabase://order-docs/orders/' || o || '/camisa.png', 'Camisa', 'dtf', null, 'sticker');
  perform pg_temp.ok('stickers are of DTF', (select print_type from public.order_production_files where id = shirt) = 'sticker');

  -- Finish: anybody of the room, and the last file of the order asks for the delivery
  perform pg_temp.be(one);
  f := public.update_production_file_status(banner, 'in_termination');
  perform pg_temp.ok('the name stays', f.assigned_to = two and f.machine_started_at is not null);
  perform pg_temp.refuses('no going back to the queue', format('select public.start_production_file(%L, false)', banner), 'ya pasó por la máquina');
  perform public.update_production_file_status(banner, 'completed');
  perform pg_temp.be(dtf);
  f := public.set_production_file_type(shirt, 'textil');
  perform pg_temp.ok('DTF says its type', f.print_type = 'textil');
  perform pg_temp.refuses('DTF does not touch Ploteo', format('select public.start_production_file(%L)', vinyl), 'No tienes acceso');
  f := public.start_production_file(shirt);
  perform pg_temp.ok('DTF starts without a printer', f.machine_started_at is not null and f.assigned_to = dtf);

  -- A file given to a teammate has not been started by them
  perform public.transfer_production_files(o, jsonb_build_array(jsonb_build_object('id', shirt, 'expected_updated_at', f.updated_at)), dtf2);
  select * into f from public.order_production_files where id = shirt;
  perform pg_temp.ok('the teammate starts it', f.assigned_to = dtf2 and f.machine_started_at is null and f.print_type = 'textil');
  perform pg_temp.be(dtf2);
  perform public.start_production_file(shirt); perform public.update_production_file_status(shirt, 'in_termination');
  perform public.update_production_file_status(shirt, 'completed');
  perform pg_temp.be(one);
  perform public.start_production_file(vinyl); perform public.update_production_file_status(vinyl, 'in_termination');
  perform pg_temp.ok('it is the last one', public.will_complete_production_order(vinyl));
  perform public.update_production_file_status(vinyl, 'completed', delivery);
  select updated_at into v_updated from public.orders where id = o and status = 'in_Completed';
  perform pg_temp.ok('the order goes to Entrega', v_updated is not null);

  -- Entrega returns one: it waits again, in its printer, and the whole room knows why
  perform pg_temp.be(delivery);
  perform public.delivery_return_completed_files_to_production(o, jsonb_build_array(jsonb_build_object('file_id', banner, 'correction_note', 'Está cortado torcido')), v_updated);
  select * into f from public.order_production_files where id = banner;
  perform pg_temp.ok('returned: waits in its printer', f.status = 'in_production' and f.machine_started_at is null and f.printer_id = other and f.assigned_to = two);
  perform pg_temp.be(leader);
  perform pg_temp.ok('the room reads the reason', (select returned_files->0->>'reason' from public.get_active_delivery_rework_context(array[o])) = 'Está cortado torcido');
  perform pg_temp.ok('the page of the order', (select count(*) from public.get_production_order_files_overview(o) v where v.printer_name = 'Prueba E2' and v.is_mine) = 1);

  -- Another area forgets the type and the printer
  update public.order_production_files set production_area_code = 'dtf', assigned_to = dtf where id = banner returning * into f;
  perform pg_temp.ok('another area', f.print_type is null and f.printer_id is null);
end $$;
select 'production room: all checks passed' as result;
rollback;

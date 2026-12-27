-- Behaviour of who receives the files of an area with a leader (ADR 0010): the leader by default, or the person that Diseño chooses.
-- It creates its own people and orders and ends with a rollback: nothing is saved. Run it in staging or in a local copy, NEVER in
-- production. Ends with "leader by default: all checks passed"; the first check that fails stops it with its name.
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
create function pg_temp.has(p_file uuid) returns uuid language sql as $$ select assigned_to from public.order_production_files where id = p_file $$;

do $$
declare
  admin uuid := pg_temp.person('admin'); designer uuid := pg_temp.person('designer'); dtf uuid := pg_temp.person('dtf_producer');
  leader uuid := pg_temp.person('ploteo_producer'); one uuid := pg_temp.person('ploteo_producer'); two uuid := pg_temp.person('ploteo_producer');
  o uuid; banner uuid; vinyl uuid; sign uuid; shirt uuid; printer uuid; f public.order_production_files;
  url text;
begin
  update public.production_areas set leader_id = null;
  insert into public.orders(client_id, client_name, material, status, payment_status, order_type, order_design_type, invoice_assignment_mode,
    created_by, designer_id, description, preview_image, invoice_number)
  select c.id, c.name, '', 'in_Quote', 'parcial', 'orden normal', 'INTERNAL_DESING', 'cashier', designer, designer, 'Prueba', 'https://example.invalid/v.png', 'PRUEBA-' || left(gen_random_uuid()::text, 8)
  from public.clients c where c.deleted_at is null limit 1 returning id into o;
  url := 'supabase://order-docs/orders/' || o || '/';
  banner := pg_temp.file(o, 'banner.pdf', 'ploteo', one); vinyl := pg_temp.file(o, 'vinil.pdf', 'ploteo', one);
  sign := pg_temp.file(o, 'letrero.pdf', null, null); shirt := pg_temp.file(o, 'camisa.png', 'dtf', dtf);
  insert into public.order_production_assignments(order_id, production_area_code, assigned_to) values (o, 'ploteo', one), (o, 'dtf', dtf);
  perform pg_temp.be(admin);
  select id into printer from public.save_production_printer(null, 'Prueba L', 'estandar');

  -- The first leader receives what nobody started, only in that area
  perform public.set_production_area_leader('ploteo', leader);
  perform pg_temp.ok('the leader receives what waited', pg_temp.has(banner) = leader and pg_temp.has(vinyl) = leader and pg_temp.has(shirt) = dtf);
  perform pg_temp.ok('and the area of the order', (select assigned_to = leader from public.order_production_assignments where order_id = o and production_area_code = 'ploteo'));

  -- Diseño
  perform pg_temp.be(designer);
  perform public.designer_configure_order_file(o, sign, url || 'letrero.pdf', 'Letrero', 'ploteo', leader, 'estandar');
  perform pg_temp.ok('the leader by default', pg_temp.has(sign) = leader);
  perform public.designer_configure_order_file(o, sign, url || 'letrero.pdf', 'Letrero nuevo', 'ploteo', null, 'estandar');
  perform pg_temp.ok('without saying who, it stays', pg_temp.has(sign) = leader);
  perform pg_temp.refuses('somebody of the area', format('select public.designer_configure_order_file(%L, %L, %L, %L, %L, %L)', o, sign, url || 'letrero.pdf', 'Letrero', 'ploteo', dtf), 'responsable activo');
  perform public.designer_configure_order_file(o, sign, url || 'letrero.pdf', 'Letrero', 'ploteo', two, 'estandar');
  perform pg_temp.ok('another person, for all that waits in the area', pg_temp.has(sign) = two and pg_temp.has(banner) = two and pg_temp.has(vinyl) = two and pg_temp.has(shirt) = dtf);

  -- Another leader does not take what was given to somebody else
  perform pg_temp.be(admin); perform public.set_production_area_leader('ploteo', one);
  perform pg_temp.ok('what was given stays', pg_temp.has(sign) = two);
  perform public.set_production_area_leader('ploteo', leader);

  -- In Producción
  perform set_config('app.neonprint_order_command', 'on', true);
  update public.orders set status = 'in_Production' where id = o;
  update public.order_production_files set status = 'in_production' where order_id = o;
  perform pg_temp.be(two); f := public.start_production_file(sign);
  perform pg_temp.ok('they start it without a printer', f.machine_started_at is not null and f.assigned_to = two);
  perform pg_temp.be(designer);
  perform public.designer_configure_order_file(o, banner, url || 'banner.pdf', 'Banner', 'ploteo', leader, 'estandar');
  perform pg_temp.ok('what was started stays with them, the rest changes', pg_temp.has(sign) = two and pg_temp.has(banner) = leader and pg_temp.has(vinyl) = leader
    and (select machine_started_at is not null from public.order_production_files where id = sign));
  perform pg_temp.be(one);
  perform pg_temp.refuses('what is of the leader waits for a printer', format('select public.start_production_file(%L)', banner), 'no tiene impresora');
  perform pg_temp.be(admin);
  perform pg_temp.refuses('also for Administración', format('select public.start_production_file(%L)', banner), 'no tiene impresora');

  -- What loses its printer goes back to the leader, whoever had started it
  perform pg_temp.be(leader); perform public.assign_production_printer(banner, printer);
  perform pg_temp.be(one); perform public.start_production_file(banner); f := public.start_production_file(banner, false);
  perform pg_temp.ok('waits in its printer', f.printer_id = printer and f.assigned_to = one);
  perform pg_temp.be(leader); f := public.assign_production_printer(banner, null);
  perform pg_temp.ok('back to the leader', f.printer_id is null and f.assigned_to = leader);

  -- Without a leader nothing moves
  perform pg_temp.be(admin); perform public.set_production_area_leader('ploteo', null);
  perform pg_temp.ok('nobody loses their work', pg_temp.has(sign) = two and pg_temp.has(banner) = leader);
  perform pg_temp.ok('nobody calls the inner function', not has_function_privilege('authenticated', 'private.hand_area_to_leader(text, uuid)', 'execute'));
  raise notice 'leader by default: all checks passed';
end $$;
rollback;

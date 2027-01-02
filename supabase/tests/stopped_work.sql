-- "Parar" and "Seguir" of Producción (ADR 0019), against a real database. It creates its own people and orders and ends with a rollback:
-- nothing is saved. Run it in staging or in a local copy, NEVER in production. Ends with "stopped work: all checks passed"; the first
-- check that fails stops it with its name.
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
-- Did this person get this notice about the order? Every one of a transaction has the same hour: there is no last one.
create function pg_temp.heard(p_user uuid, p_order uuid, p_words text) returns boolean language sql as $$
  select exists (select 1 from public.notifications where user_id = p_user and order_id = p_order and title || ' | ' || message like p_words)
$$;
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

do $$
declare
  seller uuid := pg_temp.person('designer'); designer uuid := pg_temp.person('designer'); dtf uuid := pg_temp.person('dtf_producer'); stranger uuid := pg_temp.person('dtf_producer');
  o uuid; shirt uuid; cup uuid; hat uuid; n integer;
begin
  insert into public.orders(client_id, client_name, material, status, payment_status, order_type, order_design_type, invoice_assignment_mode,
    created_by, seller_id, designer_id, description, preview_image, invoice_number)
  select c.id, 'Cliente de prueba', '', 'in_Quote', 'parcial', 'orden normal', 'INTERNAL_DESING', 'cashier', seller, seller, designer, 'Prueba', 'https://example.invalid/v.png', 'PRUEBA-' || left(gen_random_uuid()::text, 8)
  from public.clients c where c.deleted_at is null limit 1 returning id into o;
  shirt := pg_temp.file(o, 'camisa.png', 'dtf', dtf); cup := pg_temp.file(o, 'termo.png', 'dtf', dtf); hat := pg_temp.file(o, 'gorra.png', 'dtf', dtf);
  insert into public.order_production_assignments(order_id, production_area_code, assigned_to) values (o, 'dtf', dtf);
  set local session_replication_role = replica;
  update public.orders set status = 'in_Production', client_name = 'Cliente de prueba' where id = o;
  -- They were made in this order, so that they are always named in it.
  update public.order_production_files set print_type = 'textil', created_at = created_at + case id when cup then interval '1 second' when hat then interval '2 seconds' else interval '0' end where order_id = o;
  set local session_replication_role = origin;

  perform pg_temp.be(stranger);
  perform pg_temp.refuses('only who makes it', format('select public.stop_production_files(array[%L]::uuid[], %L)', shirt, 'x'), 'No tienes acceso');
  perform pg_temp.be(dtf);
  perform pg_temp.refuses('something has to be chosen', 'select public.stop_production_files(''{}'', ''x'')', 'Elige los trabajos');
  perform public.start_production_file(shirt);

  -- The whole machine, with one notice for the order
  select count(*) into n from public.stop_production_files(array[shirt, cup], '  Máquina dañada ');
  perform pg_temp.ok('both stop where they are', n = 2 and (select stop_reason = 'Máquina dañada' and stopped_by = dtf and stopped_at is not null and machine_started_at is not null from public.order_production_files where id = shirt)
    and (select stop_reason = 'Máquina dañada' and machine_started_at is null from public.order_production_files where id = cup));
  perform pg_temp.ok('Ventas hears it once', pg_temp.heard(seller, o, 'Producción paró 2 trabajos | Orden de Cliente de prueba. camisa.png, termo.png: Máquina dañada.')
    and (select count(*) = 1 from public.notifications where user_id = seller and order_id = o and title like 'Producción paró%'));
  perform pg_temp.refuses('nobody starts it meanwhile', format('select public.start_production_file(%L)', cup), 'está parado');
  perform pg_temp.refuses('nor takes it forward', format('select public.update_production_file_status(%L, %L)', shirt, 'in_termination'), 'está parado');
  perform public.start_production_file(shirt, false);
  perform pg_temp.ok('it can go back a step', (select stop_reason is not null and machine_started_at is null from public.order_production_files where id = shirt));
  perform pg_temp.refuses('not stopped twice', format('select public.stop_production_files(array[%L]::uuid[], %L)', shirt, 'x'), 'ya cambió');

  -- What is already stopped keeps its reason when the rest of the machine stops
  select count(*) into n from public.stop_production_files(array[shirt, hat], 'Se fue la luz');
  perform pg_temp.ok('only the others', n = 1 and (select stop_reason = 'Máquina dañada' from public.order_production_files where id = shirt));

  select count(*) into n from public.stop_production_files(array[shirt, cup, hat], null);
  perform pg_temp.ok('all go on', n = 3 and not exists (select 1 from public.order_production_files where order_id = o and (stop_reason is not null or stopped_at is not null or stopped_by is not null))
    and pg_temp.heard(seller, o, 'Producción siguió con el trabajo |%'));
  perform pg_temp.ok('again does nothing', not exists (select 1 from public.stop_production_files(array[shirt], null)));
  perform pg_temp.ok('and can be started', (public.start_production_file(cup)).machine_started_at is not null);

  -- What changes it takes it out of there
  perform public.stop_production_files(array[shirt], 'Falta material');
  perform public.report_production_file_problem(shirt, 'La medida está mal');
  perform pg_temp.ok('a problem for Diseño replaces it', (select stop_reason is null and problem is not null from public.order_production_files where id = shirt));
  perform pg_temp.refuses('what waits for Diseño is not stopped', format('select public.stop_production_files(array[%L]::uuid[], %L)', shirt, 'x'), 'ya cambió');
  perform public.stop_production_files(array[hat], 'Máquina dañada');
  perform public.set_production_file_type(hat, 'uv');
  perform pg_temp.ok('so does another machine', (select stop_reason is null and print_type = 'uv' from public.order_production_files where id = hat));
  perform pg_temp.ok('the history says it', public.get_order_participation_timeline(o)::text like '%Producción paró un trabajo%' and public.get_order_participation_timeline(o)::text like '%Máquina dañada%');
end $$;

select 'stopped work: all checks passed' as result;
rollback;

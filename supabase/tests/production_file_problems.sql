-- «Tengo un problema» of Producción and the answer of Diseño (ADR 0018), against a real database. It creates its own people and
-- orders and ends with a rollback: nothing is saved. Run it in staging or in a local copy, NEVER in production. Ends with
-- "file problems: all checks passed"; the first check that fails stops it with its name.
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
  seller uuid := pg_temp.person('designer'); designer uuid := pg_temp.person('designer'); other uuid := pg_temp.person('designer');
  dtf uuid := pg_temp.person('dtf_producer'); digital uuid := pg_temp.person('digital_producer'); stranger uuid := pg_temp.person('dtf_producer');
  o uuid; shirt uuid; card uuid; n bigint; photo uuid; foreign_photo uuid; f public.order_production_files; v_url text;
begin
  insert into public.orders(client_id, client_name, material, status, payment_status, order_type, order_design_type, invoice_assignment_mode,
    created_by, seller_id, designer_id, description, preview_image, invoice_number)
  select c.id, 'Cliente de prueba', '', 'in_Quote', 'parcial', 'orden normal', 'INTERNAL_DESING', 'cashier', seller, seller, designer, 'Prueba', 'https://example.invalid/v.png', 'PRUEBA-' || left(gen_random_uuid()::text, 8)
  from public.clients c where c.deleted_at is null limit 1 returning id into o;
  shirt := pg_temp.file(o, 'camisa.png', 'dtf', dtf); card := pg_temp.file(o, 'tarjeta.png', 'digital', digital);
  insert into public.order_production_assignments(order_id, production_area_code, assigned_to) values (o, 'dtf', dtf), (o, 'digital', digital);
  set local session_replication_role = replica;
  update public.orders set status = 'in_Production', client_name = 'Cliente de prueba' where id = o;
  update public.order_production_files set print_type = case id when shirt then 'textil' end where order_id = o;
  set local session_replication_role = origin;

  perform pg_temp.be(stranger);
  perform pg_temp.refuses('only who makes it', format('select public.report_production_file_problem(%L, %L)', shirt, 'x'), '');
  perform pg_temp.be(dtf);
  f := public.report_production_file_problem(shirt, '  La medida no corresponde ');
  perform pg_temp.ok('it waits', f.problem = 'La medida no corresponde' and f.problem_by = dtf and f.problem_at is not null and f.status = 'pending');
  perform pg_temp.ok('Diseño hears it', pg_temp.heard(designer, o, 'Producción devolvió un archivo | Orden de Cliente de prueba. camisa.png: La medida no corresponde.'));
  perform pg_temp.ok('the order stays in Producción', (select status = 'in_Production' from public.orders where id = o));
  perform pg_temp.refuses('nobody starts it meanwhile', format('select public.start_production_file(%L)', shirt), 'espera la respuesta de Diseño');
  perform pg_temp.refuses('nor twice', format('select public.report_production_file_problem(%L, %L)', shirt, 'x'), 'ya espera');
  perform public.report_production_file_problem(shirt, null);
  perform pg_temp.ok('whoever said it takes it back', (select problem is null and problem_answer is null from public.order_production_files where id = shirt)
    and pg_temp.heard(designer, o, 'Producción retiró su aviso |%'));

  -- With photos: only the ones this person uploaded to this order
  insert into public.order_files(order_id, provider, bucket, object_key, original_filename, category, status, uploaded_by) values
    (o, 'supabase', 'order-docs', 'orders/' || o || '/ref-images/a.png', 'a.png', 'reference', 'uploaded', dtf) returning id into photo;
  insert into public.order_files(order_id, provider, bucket, object_key, original_filename, category, status, uploaded_by) values
    (o, 'supabase', 'order-docs', 'orders/' || o || '/ref-images/b.png', 'b.png', 'reference', 'uploaded', other) returning id into foreign_photo;
  perform pg_temp.refuses('not of another person', format('select public.report_production_file_problem(%L, %L, array[%L]::uuid[])', shirt, 'x', foreign_photo), 'no terminó de subir');
  f := public.report_production_file_problem(shirt, 'Mira la foto', array[photo]);
  perform pg_temp.ok('with its photo', f.problem = 'Mira la foto' and f.problem_file_ids = array[photo]);
  f := public.report_production_file_problem(shirt, null, null);
  perform pg_temp.ok('taken back with its photo', f.problem is null and f.problem_file_ids = '{}');

  -- An answer without changing anything
  perform public.report_production_file_problem(shirt, 'No sé si lleva blanco');
  perform pg_temp.be(other);
  perform pg_temp.refuses('only the designer of the order answers', format('select public.answer_production_file_problem(%L, %L)', shirt, 'x'), 'Solo quien lleva el diseño');
  perform pg_temp.be(designer);
  perform pg_temp.refuses('with words', format('select public.answer_production_file_problem(%L, %L)', shirt, ' '), 'Escribe la respuesta');
  f := public.answer_production_file_problem(shirt, 'Sí, con blanco');
  perform pg_temp.ok('it can be made', f.problem is null and f.problem_answer = 'Sí, con blanco' and pg_temp.heard(dtf, o, 'Diseño respondió | Orden de Cliente de prueba. camisa.png: Sí, con blanco.'));
  perform pg_temp.refuses('once', format('select public.answer_production_file_problem(%L, %L)', shirt, 'x'), 'ya no tiene');
  perform pg_temp.be(dtf);
  f := public.start_production_file(shirt);
  perform pg_temp.ok('and started', f.status = 'in_production');

  -- Another file is the answer
  perform public.report_production_file_problem(shirt, 'El arte está dañado');
  perform pg_temp.ok('it stops what was started', (select status = 'pending' and started_at is null from public.order_production_files where id = shirt));
  perform pg_temp.be(designer);
  v_url := 'supabase://order-docs/orders/' || o || '/nueva.png';
  update public.order_production_files set url = v_url, filename = 'nueva.png' where id = shirt;
  perform pg_temp.ok('replaced', (select problem is null and problem_answer = 'Cambió el archivo' from public.order_production_files where id = shirt)
    and pg_temp.heard(dtf, o, 'Diseño respondió | %Cambió el archivo.'));
  -- Or another area
  perform pg_temp.be(digital);
  perform public.report_production_file_problem(card, 'Esto es de DTF');
  perform pg_temp.be(designer);
  update public.order_production_files set production_area_code = 'dtf', assigned_to = dtf where id = card;
  perform pg_temp.ok('moved', (select problem is null and problem_answer = 'Cambió el departamento' from public.order_production_files where id = card)
    and pg_temp.heard(digital, o, 'Diseño respondió |%') and pg_temp.heard(dtf, o, '%tarjeta.png: Cambió el departamento.'));
  perform pg_temp.ok('the history says it', (select count(*) = 5 from public.order_events where order_id = o and event_type = 'production_file_problem')
    and (select count(*) = 5 from public.order_events where order_id = o and event_type = 'production_file_problem_solved')
    and public.get_order_participation_timeline(o)::text like '%El arte está dañado%');
end $$;

select 'file problems: all checks passed' as result;
rollback;

-- Administración works any order with the role of its stage (ADR 0015), against a real database. It creates its own people and
-- orders and ends with a rollback: nothing is saved. Run it in staging or in a local copy, NEVER in production. Ends with
-- "admin any order: all checks passed"; the first check that fails stops it with its name.
begin;

create function pg_temp.be(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  -- What another request would find: none of the marks of the previous command.
  perform set_config('app.neonprint_order_command', '', true);
  perform set_config('app.neonprint_invoice_command', '', true);
  perform set_config('app.admin_intervention_context', '', true);
  perform set_config('app.neonprint_skip_legacy_order_file_sync', '', true);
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
create function pg_temp.upload(p_order uuid, p_user uuid, p_category text, p_name text) returns uuid language sql as $$
  insert into public.order_files(order_id, provider, bucket, object_key, original_filename, content_type, size_bytes, category, status, uploaded_by)
  values (p_order, 'r2', 'files', 'orders/' || p_order || '/' || p_name, p_name, 'image/png', 1000, p_category, 'uploaded', p_user) returning id $$;
create function pg_temp.version(p_order uuid) returns timestamptz language sql as $$ select updated_at from public.orders where id = p_order $$;
create function pg_temp.edit(p_admin uuid, p_order uuid, p_changes jsonb) returns void language plpgsql as $$
begin
  perform pg_temp.be(p_admin);
  perform public.admin_edit_order_with_file_specifications(p_order, pg_temp.version(p_order), p_changes, '[]', '{}', gen_random_uuid()::text);
end $$;
create function pg_temp.run(p_admin uuid, p_order uuid, p_action text, p_payload jsonb default '{}') returns void language plpgsql as $$
begin
  perform pg_temp.be(p_admin);
  perform public.admin_execute_order_command(p_order, p_action, p_payload, 'workflow_correction', 'Prueba de la base de datos',
    pg_temp.version(p_order), gen_random_uuid()::text);
end $$;
create function pg_temp.invoice(p_price numeric) returns jsonb language sql as $$
  select jsonb_build_object('client_location', 'shop', 'items', jsonb_build_array(jsonb_build_object('description', 'Banner', 'quantity', 1, 'unit_price', p_price))) $$;
-- The value a person was told of a change, and how many reviews of the order wait for them.
create function pg_temp.told(p_user uuid, p_order uuid, p_field text) returns text language sql as $$
  select coalesce(change->>'old_value', '') || ' > ' || coalesce(change->>'new_value', '') from public.order_event_reviews r, jsonb_array_elements(r.changed_fields) change
  where r.user_id = p_user and r.order_id = p_order and r.event_key = 'admin_edited_order' and change->>'field' = p_field order by r.ctid desc limit 1 $$;
create function pg_temp.reviews(p_user uuid, p_order uuid) returns bigint language sql as $$
  select count(*) from public.order_event_reviews where user_id = p_user and order_id = p_order and event_key = 'admin_edited_order' $$;

do $$
declare
  admin uuid := pg_temp.person('admin'); seller uuid := pg_temp.person('seller'); designer uuid := pg_temp.person('designer'); other uuid := pg_temp.person('designer');
  caja uuid := pg_temp.person('quote'); dtf uuid := pg_temp.person('dtf_producer'); delivery uuid := pg_temp.person('delivery'); delivery2 uuid := pg_temp.person('delivery');
  client uuid; client2 uuid; k uuid := gen_random_uuid(); o public.orders; i public.order_invoices; f public.order_production_files; f2 public.order_production_files;
  data jsonb; today text := (now() at time zone 'America/Santo_Domingo')::date;
begin
  perform pg_temp.be(admin);
  perform public.set_invoice_flow(true);
  insert into public.clients(name, phone, created_by) values ('Cliente Uno', '8095559911', admin) returning id into client;
  insert into public.clients(name, phone, created_by) values ('Cliente Dos', '8095559922', admin) returning id into client2;
  data := jsonb_build_object('id', k, 'client_id', client, 'client_name', 'Cliente Uno', 'client_contact', '8095559911', 'invoice_number', '',
    'invoice_assignment_mode', 'cashier', 'order_type', 'orden normal', 'order_design_type', 'INTERNAL_DESING', 'material', '');

  -- A new order: where it starts and who carries it
  perform pg_temp.refuses('a designer cannot carry it in Ventas', format('select public.admin_create_order(%L, %L, %L, %L)', k, data, 'sales', designer), 'Elige quién');
  perform pg_temp.refuses('it does not start in Caja', format('select public.admin_create_order(%L, %L, %L, %L)', k, data, 'quote', caja), 'Elige dónde');
  perform pg_temp.be(seller);
  perform pg_temp.refuses('only Administración chooses', format('select public.admin_create_order(%L, %L, %L, %L)', k, data, 'sales', seller), 'administrador');
  perform pg_temp.be(admin);
  o := public.admin_create_order(k, data, 'sales', seller);
  perform pg_temp.ok('it starts in Ventas with the seller', o.status = 'Pending' and o.seller_id = seller and o.designer_id is null);
  perform pg_temp.ok('the seller sees it is new', exists (select 1 from public.order_assignment_receipts r where r.order_id = k and r.user_id = seller and r.assignment_module = 'sales' and r.seen_at is null));
  perform pg_temp.ok('and hears of it', exists (select 1 from public.notifications n where n.order_id = k and n.user_id = seller and n.deleted_at is null and n.title = 'Nueva orden para Ventas'));
  perform pg_temp.be(admin);
  o := public.admin_create_order(k, data, 'sales', seller);
  perform pg_temp.ok('a retry makes nothing else', o.id = k and (select count(*) from public.order_assignment_receipts r where r.order_id = k) = 1);
  k := gen_random_uuid();
  o := public.admin_create_order(k, data || jsonb_build_object('id', k), 'design', admin);
  perform pg_temp.ok('it can be the own order of an admin', o.status = 'in_Design' and o.designer_id = admin);
  perform pg_temp.ok('nobody is told of it', not exists (select 1 from public.order_event_reviews r where r.order_id = k));
  k := gen_random_uuid();
  o := public.admin_create_order(k, data || jsonb_build_object('id', k), 'design', designer);
  perform pg_temp.ok('Diseño receives it as new', o.status = 'in_Design' and exists (select 1 from public.order_assignment_receipts r where r.order_id = k and r.user_id = designer and r.assignment_module = 'design'));

  -- Ventas, of an order of somebody else
  select id into k from public.orders where seller_id = seller;
  perform pg_temp.edit(admin, k, jsonb_build_object('order_type', 'orden 911', 'delivery_date', today));
  perform pg_temp.ok('the seller sees what was there and what is now', pg_temp.told(seller, k, 'order_type') = 'Normal > 911' and pg_temp.told(seller, k, 'delivery_date') = ' > ' || today);
  perform pg_temp.ok('one review for each save', pg_temp.reviews(seller, k) = 1);
  perform pg_temp.refuses('a past date', format('select pg_temp.edit(%L, %L, %L)', admin, k, '{"delivery_date":"2020-01-01"}'), 'anterior a hoy');
  perform pg_temp.refuses('a priority that does not exist', format('select pg_temp.edit(%L, %L, %L)', admin, k, '{"order_type":"ya"}'), 'prioridad');
  perform pg_temp.refuses('no invoice in Ventas', format('select public.save_order_invoice(%L, %L, null, true)', k, pg_temp.invoice(100)), 'no está disponible');
  perform pg_temp.run(admin, k, 'route_design', jsonb_build_object('target_user_id', designer));
  perform pg_temp.ok('whoever receives it is not told that it changed', pg_temp.reviews(designer, k) = 0 and pg_temp.told(seller, k, 'status') = 'Pendiente > Diseño');

  -- Diseño: description, Voucher, files and the invoice
  perform pg_temp.upload(k, admin, 'preview', 'voucher.png');
  perform pg_temp.edit(admin, k, jsonb_build_object('description', 'Banner de la entrada', 'preview_image', 'r2://files/orders/' || k || '/voucher.png'));
  perform pg_temp.ok('the designer sees both', pg_temp.told(designer, k, 'description') = ' > Banner de la entrada' and pg_temp.told(designer, k, 'preview_image') = ' > Se agregó la imagen');
  perform pg_temp.ok('and the seller, of nothing that is not theirs', pg_temp.told(seller, k, 'description') is null);
  perform pg_temp.be(admin);
  perform public.designer_mutate_order_file(k, 'add', null, pg_temp.upload(k, admin, 'design', 'uno.png'), null, null, null, null);
  select * into f from public.order_production_files where order_id = k;
  perform pg_temp.ok('the designer sees the file', pg_temp.told(designer, k, 'order_file_url') = ' > uno.png');
  perform pg_temp.be(admin);
  perform public.designer_configure_order_file(k, f.id, f.url, 'Uno', 'dtf', dtf, 'uv');
  perform pg_temp.be(other);
  perform pg_temp.refuses('another designer cannot', format('select public.designer_mutate_order_file(%L, %L, %L, null, %L, null, null, null)', k, 'remove', f.id, f.url), 'no está disponible');
  perform pg_temp.be(admin);
  perform pg_temp.refuses('it does not go to Caja without its invoice', format('select public.admin_route_quote_to_actor_command(%L, %L, %L, %L, %L)',
    k, 'workflow_correction', 'Prueba de la base de datos', pg_temp.version(k), gen_random_uuid()), 'Haz primero su factura');
  perform pg_temp.ok('nor is it offered', (select jsonb_path_exists(public.admin_order_action_policy(k), '$.unavailable_actions[*] ? (@.key == "route_quote")')));
  i := public.save_order_invoice(k, pg_temp.invoice(1000), null, true);
  select * into o from public.orders where id = k;
  perform pg_temp.ok('the invoice is of the designer', o.status = 'in_Quote' and i.status = 'sent' and i.owner_id = designer and i.created_by = admin and i.sent_by = admin);
  perform pg_temp.ok('and they see that it went to Caja', pg_temp.told(designer, k, 'status') = 'Diseño > Caja');

  -- Correcting what is in Caja without returning it
  perform pg_temp.be(designer);
  perform pg_temp.refuses('the designer cannot any more', format('select public.save_order_invoice(%L, %L, %s, true)', k, pg_temp.invoice(500), i.version), 'no está disponible');
  perform pg_temp.be(admin);
  i := public.save_order_invoice(k, pg_temp.invoice(1200.5), i.version, true);
  perform pg_temp.ok('Administración can', i.status = 'sent' and i.total = 1200.5 and (select status from public.orders where id = k) = 'in_Quote');
  perform pg_temp.ok('the designer sees the two amounts', pg_temp.told(designer, k, 'invoice') = 'RD$ 1,000.00 > RD$ 1,200.50');
  perform pg_temp.ok('and Caja hears of it', exists (select 1 from public.notifications n where n.user_id = caja and n.order_id = k and n.title = 'Factura corregida'));
  perform pg_temp.edit(admin, k, jsonb_build_object('client_id', client2, 'client_name', 'Cliente Dos', 'client_contact', '8095559922'));
  perform pg_temp.be(caja);
  perform pg_temp.refuses('Caja reads it again before it collects', format('select public.collect_order_invoice(%L, %s, %L, null, %L, null, %L)', i.id, i.version, 'full', 'cash', 'B-1'), 'INVOICE_STALE');
  select * into i from public.order_invoices where id = i.id;
  perform pg_temp.ok('the invoice is for the new client', i.client_id = client2 and i.client_name = 'Cliente Dos');

  -- Caja: with the code, like anybody
  perform pg_temp.be(admin);
  perform pg_temp.refuses('no code, no payment', format('select public.collect_order_invoice(%L, %s, %L, null, %L, null, null)', i.id, i.version, 'full', 'cash'), 'código');
  i := public.collect_order_invoice(i.id, i.version, 'partial', 700, 'cash', null, 'B-0001');
  select * into o from public.orders where id = k;
  perform pg_temp.ok('it is collected by Administración', i.status = 'partial' and o.quote_id = admin and o.payment_status = 'parcial');
  perform pg_temp.ok('the designer already has the notice of Caja', pg_temp.told(designer, k, 'payment') is null);
  perform pg_temp.refuses('a collected invoice is not corrected', format('select public.save_order_invoice(%L, %L, %s, true)', k, pg_temp.invoice(5), i.version), 'pago registrado');
  perform pg_temp.refuses('nor its client', format('select pg_temp.edit(%L, %L, %L)', admin, k, jsonb_build_object('client_id', client, 'client_name', 'Cliente Uno', 'client_contact', '8095559911')), 'está cobrada');
  perform pg_temp.edit(admin, k, jsonb_build_object('delivery_date', today));

  -- Producción
  perform pg_temp.run(admin, k, 'route_production', jsonb_build_object('area_assignments', jsonb_build_object('dtf', dtf)));
  perform pg_temp.edit(admin, k, jsonb_build_object('description', 'Banner de la puerta', 'delivery_date', (today::date + 2)::text));
  perform pg_temp.ok('an order in Producción can be edited', (select description from public.orders where id = k) = 'Banner de la puerta');
  perform pg_temp.ok('whoever makes it sees all of it', pg_temp.told(dtf, k, 'description') = 'Banner de la entrada > Banner de la puerta' and pg_temp.told(dtf, k, 'delivery_date') is not null);
  perform pg_temp.ok('the designer, their description only', pg_temp.told(designer, k, 'description') like '%Banner de la puerta' and pg_temp.told(designer, k, 'delivery_date') is null);
  perform pg_temp.be(admin);
  perform public.start_production_file(f.id);
  select * into f from public.order_production_files where id = f.id;
  perform pg_temp.ok('it stays with whoever has it', f.assigned_to = dtf and f.machine_started_at is not null);
  -- A changed file has to be made again, and another one waits for its area without letting the order pass.
  perform public.designer_mutate_order_file(k, 'replace', f.id, pg_temp.upload(k, admin, 'design', 'dos.png'), f.url, null, null, null);
  select * into f from public.order_production_files where id = f.id;
  perform pg_temp.ok('the new file goes back to the start', f.status = 'pending' and f.machine_started_at is null and f.assigned_to = dtf);
  perform pg_temp.ok('and whoever was making it sees it', pg_temp.told(dtf, k, 'order_file_url') = 'uno.png > dos.png');
  perform pg_temp.be(admin);
  perform public.designer_mutate_order_file(k, 'add', null, pg_temp.upload(k, admin, 'design', 'tres.png'), null, null, null, null);
  select * into f2 from public.order_production_files where order_id = k and id <> f.id;
  perform public.start_production_file(f.id);
  perform public.update_production_file_status(f.id, 'in_termination');
  perform public.update_production_file_status(f.id, 'completed');
  perform pg_temp.ok('a file without area holds the order', (select status from public.orders where id = k) = 'in_Production' and not public.will_complete_production_order(f.id));
  perform public.designer_configure_order_file(k, f2.id, f2.url, 'Tres', 'dtf', null, 'uv');
  perform public.start_production_file(f2.id);
  perform public.update_production_file_status(f2.id, 'in_termination');
  perform pg_temp.refuses('the last one asks who delivers', format('select public.update_production_file_status(%L, %L)', f2.id, 'completed'), 'Delivery');
  perform public.update_production_file_status(f2.id, 'completed', delivery);
  perform pg_temp.ok('it is in Entrega', (select status = 'in_Completed' and delivery_id = delivery from public.orders where id = k));

  -- Entrega
  perform pg_temp.be(admin);
  perform pg_temp.refuses('no files are changed there', format('select public.designer_mutate_order_file(%L, %L, %L, null, %L, null, null, null)', k, 'remove', f.id, (select url from public.order_production_files where id = f.id)), 'regrésala');
  perform pg_temp.refuses('it is not delivered with money missing', format('select public.deliver_order(%L, %L)', k, pg_temp.version(k)), 'pagada por completo');
  select * into i from public.order_invoices where id = i.id;
  i := public.collect_order_invoice(i.id, i.version, 'full', null, 'cash');
  perform pg_temp.be(delivery2);
  perform pg_temp.refuses('another person of Entrega cannot', format('select public.deliver_order(%L, %L)', k, pg_temp.version(k)), 'no es tuya');
  perform pg_temp.be(admin);
  perform public.delivery_return_completed_files_to_production(k, jsonb_build_array(jsonb_build_object('file_id', f.id, 'correction_note', 'Salió manchado')), pg_temp.version(k));
  perform pg_temp.ok('it goes back to whoever made it', (select status from public.orders where id = k) = 'in_Production'
    and exists (select 1 from public.delivery_rework_handoffs h where h.order_id = k and h.returning_delivery_id = delivery));
  perform pg_temp.ok('Administración sees why', (select jsonb_array_length(returned_files) from public.get_active_delivery_rework_context(array[k])) = 1);
  perform public.update_production_file_status(f.id, 'in_termination');
  perform public.update_production_file_status(f.id, 'completed', delivery);
  perform pg_temp.be(admin);
  o := public.deliver_order(k, pg_temp.version(k));
  perform pg_temp.ok('Administración delivers it', o.status = 'in_Delivered' and o.delivery_id = delivery
    and exists (select 1 from public.delivery_confirmations c where c.order_id = k and c.executor_type = 'admin' and c.confirmed_by = admin and c.executor_name = 'admin de prueba'));
  perform pg_temp.refuses('a delivered order is not edited', format('select pg_temp.edit(%L, %L, %L)', admin, k, '{"description":"x"}'), 'no está disponible');
  perform pg_temp.be(admin);
  perform public.delivery_revert_order_to_completed(k, pg_temp.version(k));
  perform pg_temp.be(admin);
  o := public.deliver_order(k, pg_temp.version(k), null, null, 'Mensajero Prueba');
  perform pg_temp.ok('or says who took it', (select executor_type || executor_name from public.delivery_confirmations where order_id = k) = 'other_personMensajero Prueba');

  -- A cancelled order does not come back to Caja without its invoice
  select id into k from public.orders where designer_id = designer and id <> k;
  perform pg_temp.be(admin);
  i := public.save_order_invoice(k, pg_temp.invoice(300), null, true);
  perform pg_temp.run(admin, k, 'cancel_order');
  perform pg_temp.run(admin, k, 'reopen_cancelled');
  perform pg_temp.ok('it comes back to Diseño', (select status from public.orders where id = k) = 'in_Design');
  -- Whoever moves an order can keep it
  perform pg_temp.run(admin, k, 'route_sales', jsonb_build_object('target_user_id', admin));
  perform pg_temp.run(admin, k, 'route_design', jsonb_build_object('target_user_id', admin));
  perform pg_temp.ok('Administración keeps it', (select status = 'in_Design' and seller_id = admin and designer_id = admin from public.orders where id = k));
  perform pg_temp.be(admin);
  perform pg_temp.ok('the history says it once, in words', (select count(*) from jsonb_array_elements(public.get_order_participation_timeline(k)) step
    where step->'metadata'->>'admin_action' = 'route_design' and step->'metadata'->'fields' = '[]') = 1);
  -- Blocked is blocked for everybody
  perform pg_temp.run(admin, k, 'block_order', jsonb_build_object('owner_id', admin, 'expected_resolution_at', today::date + 3));
  perform pg_temp.be(admin);
  perform pg_temp.refuses('a blocked order gets no invoice', format('select public.save_order_invoice(%L, %L, null, true)', k, pg_temp.invoice(100)), 'no está disponible');
  perform pg_temp.refuses('nor files', format('select public.designer_mutate_order_file(%L, %L, null, %L, null, null, null, null)', k, 'add', gen_random_uuid()), 'no está disponible');
  perform pg_temp.refuses('nor edits', format('select pg_temp.edit(%L, %L, %L)', admin, k, '{"description":"x"}'), 'no está disponible');

  -- The rest of a partial payment in an order of before the invoices
  perform pg_temp.run(admin, k, 'resume_order');
  perform set_config('session_replication_role', 'replica', true);
  update public.orders set status = 'in_Production', payment_status = 'parcial', invoice_number = 'B-0009', production_authorized_at = now(), production_authorized_by = admin where id = k;
  perform set_config('session_replication_role', 'origin', true);
  perform pg_temp.be(admin);
  perform public.quote_resolve_production_partial_payment_cashier(k, 'pagado', pg_temp.version(k));
  perform pg_temp.ok('the rest is collected by Administración', (select payment_status from public.orders where id = k) = 'pagado');

  -- An admin that no longer works here
  update public.profiles set employment_status = false where id = admin;
  perform pg_temp.be(admin);
  perform pg_temp.refuses('without a job, without permission', format('select public.save_order_invoice(%L, %L, null, true)', k, pg_temp.invoice(100)), 'Solo Diseño o Ventas');
end $$;

select 'admin any order: all checks passed' as result;
rollback;

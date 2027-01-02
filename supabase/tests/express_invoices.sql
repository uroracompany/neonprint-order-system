-- Behaviour of the express invoice (ADR 0013) against a real database. It creates its own people and orders and ends with a
-- rollback: nothing is saved. Run it in staging or in a local copy, NEVER in production. Ends with "express: all checks passed";
-- the first check that fails stops it with its name.
begin;

create function pg_temp.be(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  -- What another request would find: none of the marks of the previous command.
  perform set_config('app.neonprint_order_command', '', true);
  perform set_config('app.neonprint_invoice_command', '', true);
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
  insert into public.profiles(id, name, role) values (v_id, 'Prueba ' || p_role, p_role)
    on conflict (id) do update set name = excluded.name, role = excluded.role;
  return v_id;
end $$;
create function pg_temp.product(p_area text, p_type text, p_person uuid default null, p_price numeric default 350, p_quantity numeric default 1) returns jsonb language sql as $$
  select jsonb_build_object('description', 'Prueba de ' || p_area, 'quantity', p_quantity, 'unit_price', p_price, 'area', p_area, 'type', p_type, 'person', p_person) $$;
create function pg_temp.upload(p_order uuid, p_user uuid, p_category text) returns uuid language sql as $$
  insert into public.order_files(order_id, provider, bucket, object_key, original_filename, content_type, size_bytes, category, status, uploaded_by, payment_image_verified_at)
  select p_order, 'r2', case p_category when 'payment' then 'payment-invoice' else 'order-docs' end, 'orders/' || p_order || '/' || gen_random_uuid() || '.png', 'prueba.png', 'image/png', 1000, p_category, 'uploaded', p_user,
    case p_category when 'payment' then now() end
  returning id $$;
create function pg_temp.collect(p_caja uuid, i public.order_invoices, p_mode text default 'full', p_amount numeric default null) returns public.order_invoices language plpgsql as $$
begin
  perform pg_temp.be(p_caja);
  return public.collect_order_invoice(i.id, i.version, p_mode, p_amount, 'cash', null, 'B-' || left(i.id::text, 6));
end $$;

do $$
declare
  admin uuid := (select id from public.profiles where role = 'admin' and coalesce(employment_status, true) and deleted_at is null limit 1);
  designer uuid := pg_temp.person('designer'); other uuid := pg_temp.person('designer'); caja uuid := pg_temp.person('quote');
  ana uuid := pg_temp.person('digital_producer'); pedro uuid := pg_temp.person('dtf_producer'); rafa uuid := pg_temp.person('ploteo_producer');
  milka uuid := pg_temp.person('ploteo_producer');
  client uuid := (select id from public.clients where deleted_at is null and nullif(btrim(phone), '') is not null limit 1);
  k uuid := gen_random_uuid(); i public.order_invoices; again public.order_invoices; o public.orders; f uuid; f2 uuid; products jsonb; three jsonb;
begin
  perform pg_temp.be(admin);
  update public.production_areas set leader_id = case code when 'ploteo' then rafa end;

  -- Who and what
  perform pg_temp.be(caja);
  perform pg_temp.refuses('Control de caja does not make them', format('select public.create_express_order(%L, %L, %L, %L)', k, client, jsonb_build_array(pg_temp.product('digital', null, ana)), 'shop'), 'diseñador');
  perform pg_temp.be(designer);
  perform pg_temp.refuses('not three products', format('select public.create_express_order(%L, %L, %L, %L)', k, client,
    jsonb_build_array(pg_temp.product('digital', null, ana), pg_temp.product('dtf', 'uv', pedro), pg_temp.product('ploteo', 'roland')), 'shop'), 'uno o dos');
  perform pg_temp.refuses('type of another area', format('select public.create_express_order(%L, %L, %L, %L)', k, client, jsonb_build_array(pg_temp.product('dtf', 'roland', pedro)), 'shop'), 'El tipo');
    perform pg_temp.refuses('somebody of another area', format('select public.create_express_order(%L, %L, %L, %L)', k, client, jsonb_build_array(pg_temp.product('dtf', 'uv', ana)), 'shop'), 'Elige quién');
  perform pg_temp.ok('nothing is left of what was refused', not exists (select 1 from public.orders where id = k));

  -- Two products of two departments, in the shop
  i := public.create_express_order(k, client, jsonb_build_array(pg_temp.product('dtf', 'uv', pedro, 200, 5), pg_temp.product('ploteo', 'roland')), 'shop');
  again := public.create_express_order(k, client, jsonb_build_array(pg_temp.product('dtf', 'uv', pedro, 200, 5), pg_temp.product('ploteo', 'roland')), 'shop');
  select * into o from public.orders where id = k;
  perform pg_temp.ok('a retry makes nothing else', again.id = i.id and again.version = i.version);
  perform pg_temp.ok('it waits in Diseño for its files', i.status = 'draft' and i.total = 1350 and o.status = 'in_Design' and o.designer_id = designer);
  perform pg_temp.ok('it is for today', o.delivery_date::date = (now() at time zone 'America/Santo_Domingo')::date);
  perform pg_temp.ok('it says the work', o.description = E'5 x Prueba de dtf\nPrueba de ploteo');
  perform pg_temp.ok('the leader receives it', o.express->1->>'person' = rafa::text and o.express->0->>'person' = pedro::text);
  perform pg_temp.ok('no prices in the order', o.express::text not like '%price%');

  -- It leaves Diseño with all of its files
  products := jsonb_build_object('items', jsonb_build_array(pg_temp.product('dtf', 'uv', pedro, 200, 5), pg_temp.product('ploteo', 'roland')));
  perform pg_temp.refuses('not without them', format('select public.save_order_invoice(%L, %L, %s, true)', k, products, i.version), 'falta el archivo final');
  f := pg_temp.upload(k, designer, 'design'); f2 := pg_temp.upload(k, designer, 'design');
  perform pg_temp.be(other);
  perform pg_temp.refuses('not another designer', format('select public.attach_express_file(%L, 0, %L)', k, f), 'no está disponible');
  perform pg_temp.be(designer);
  perform pg_temp.ok('one is not enough', not public.attach_express_file(k, 0, f));
  perform pg_temp.ok('a retry of the file', not public.attach_express_file(k, 0, f));
  perform pg_temp.refuses('it already has one', format('select public.attach_express_file(%L, 0, %L)', k, f2), 'ya tiene su archivo');
  perform pg_temp.be(designer);
  perform pg_temp.refuses('one of two is not enough', format('select public.save_order_invoice(%L, %L, %s, true)', k, products, i.version), 'falta el archivo final');
  perform pg_temp.ok('the second one', not public.attach_express_file(k, 1, f2));
  i := public.save_order_invoice(k, products, i.version, true);
  perform pg_temp.ok('without a work order it goes', i.status = 'sent' and (select status = 'in_Quote' and express is not null from public.orders where id = k));
  i := pg_temp.collect(caja, i);
  select * into o from public.orders where id = k;
  perform pg_temp.ok('confirmed, it is in Producción', o.status = 'in_Production');
  perform pg_temp.ok('each one with its area, type and person', (select count(*) from public.order_production_files x where x.order_id = k and x.status = 'in_production'
    and (x.production_area_code, x.print_type, x.assigned_to) in (('dtf', 'uv', pedro), ('ploteo', 'roland', rafa))) = 2);
  perform pg_temp.ok('they are told', (select count(*) from public.notifications where order_id = k and user_id in (pedro, rafa) and metadata->>'event_kind' = 'production_assigned') = 2);

  -- By WhatsApp, with its photo
  k := gen_random_uuid();
  perform pg_temp.be(designer);
  i := public.create_express_order(k, client, jsonb_build_array(pg_temp.product('digital', null, ana)), 'whatsapp');
  perform pg_temp.ok('by WhatsApp it waits for the photo', i.status = 'draft' and i.client_location = 'whatsapp');
  f := pg_temp.upload(k, designer, 'design'); f2 := pg_temp.upload(k, designer, 'payment');
  perform pg_temp.ok('the file can go first', not public.attach_express_file(k, 0, f));
  i := public.save_order_invoice(k, jsonb_build_object('items', jsonb_build_array(pg_temp.product('digital', null, ana)), 'client_location', 'whatsapp', 'receipt_file_id', f2), i.version, true);
  i := pg_temp.collect(caja, i);
  select * into o from public.orders where id = k;
  perform pg_temp.ok('it goes by itself', i.status = 'paid' and o.status = 'in_Production');
  perform pg_temp.ok('and Diseño is told', exists (select 1 from public.notifications where user_id = designer and order_id = k and title = 'Pago confirmado: ya está en Producción'));

  -- Whoever had to make it left: the payment is saved and the order waits
  k := gen_random_uuid();
  perform pg_temp.be(designer);
  i := public.create_express_order(k, client, jsonb_build_array(pg_temp.product('digital', null, ana), pg_temp.product('digital', null, null)), 'shop');
  perform pg_temp.ok('one person in the whole area', (select express->1->>'person' = ana::text from public.orders where id = k));
  perform public.attach_express_file(k, 0, pg_temp.upload(k, designer, 'design'));
  perform public.attach_express_file(k, 1, pg_temp.upload(k, designer, 'design'));
  i := public.save_order_invoice(k, jsonb_build_object('items', jsonb_build_array(pg_temp.product('digital', null, ana), pg_temp.product('digital', null))), i.version, true);
  update public.profiles set employment_status = false where id = ana;
  i := pg_temp.collect(caja, i, 'partial', 100);
  perform pg_temp.ok('the payment never fails for that', i.status = 'partial' and (select status = 'in_Quote' and production_authorized_at is not null from public.orders where id = k));
  update public.profiles set employment_status = true where id = ana;
  perform pg_temp.be(designer);
  o := public.pass_confirmed_order(k, (select updated_at from public.orders where id = k));
  perform pg_temp.ok('whoever designed it finishes passing it', o.status = 'in_Production');

  -- Returned, and it grows
  k := gen_random_uuid();
  perform pg_temp.be(designer);
  i := public.create_express_order(k, client, jsonb_build_array(pg_temp.product('digital', null, ana)), 'shop');
  perform public.attach_express_file(k, 0, pg_temp.upload(k, designer, 'design'));
  i := public.save_order_invoice(k, jsonb_build_object('items', jsonb_build_array(pg_temp.product('digital', null, ana))), i.version, true);
  perform pg_temp.be(caja);
  i := public.return_order_invoice(i.id, i.version, 'El precio no es correcto');
  perform pg_temp.ok('returned, it is still express', (select status = 'in_Design' and express is not null from public.orders where id = k));
  perform pg_temp.be(designer);
  three := jsonb_build_object('items', jsonb_build_array(pg_temp.product('digital', null), pg_temp.product('digital', null), pg_temp.product('digital', null)));
  perform pg_temp.refuses('with three it needs its work order', format('select public.save_order_invoice(%L, %L, %s, true)', k, three, i.version), 'falta la orden de trabajo');
  perform set_config('app.neonprint_order_command', 'on', true);
  update public.orders set preview_image = 'https://example.invalid/v.png' where id = k;
  i := public.save_order_invoice(k, three, i.version, true);
  perform pg_temp.ok('with three it is a normal one', (select express is null from public.orders where id = k));

  raise notice 'express: all checks passed';
end $$;
rollback;

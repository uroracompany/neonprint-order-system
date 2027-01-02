-- The count of the day and the correction of an invoice already collected (ADR 0018), against a real database. It creates its own
-- people and orders and ends with a rollback: nothing is saved. Run it in staging or in a local copy, NEVER in production. Ends with
-- "cash count: all checks passed"; the first check that fails stops it with its name.
begin;

create function pg_temp.be(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  perform set_config('app.neonprint_order_command', '', true);
  perform set_config('app.neonprint_invoice_command', '', true);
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
create function pg_temp.lines(p_price numeric) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('description', 'Banner', 'quantity', 1, 'unit_price', p_price)) $$;
-- What an order needs to leave Diseño: its work order, and a final file with who makes it.
create function pg_temp.make_ready(p_order uuid, p_person uuid) returns void language plpgsql as $$
begin
  set local session_replication_role = replica;
  update public.orders set preview_image = 'https://example.invalid/v.png', description = coalesce(nullif(btrim(description), ''), 'Prueba') where id = p_order;
  insert into public.order_production_files(order_id, url, filename, public_label, production_area_code, print_type, design_asset_role, status)
  select p_order, 'r2://x/' || gen_random_uuid() || '.pdf', 'a.pdf', 'Prueba', a.code, case a.code when 'dtf' then 'uv' when 'ploteo' then 'roland' end,
    case o.order_design_type when 'EXTERNAL_DESING' then 'client_source' else 'internal_deliverable' end, 'pending'
  from public.production_areas a join public.profiles p on p.id = p_person and p.role = a.producer_role join public.orders o on o.id = p_order;
  insert into public.order_production_assignments(order_id, production_area_code, assigned_to, assigned_by)
  select p_order, a.code, p_person, p_person from public.production_areas a join public.profiles p on p.id = p_person and p.role = a.producer_role;
  set local session_replication_role = origin;
end $$;
-- An order of Diseño with its invoice of 1,000 collected.
create function pg_temp.collected(p_designer uuid, p_cashier uuid, p_client uuid, p_mode text, p_amount numeric, p_method text) returns public.order_invoices language plpgsql as $$
declare k uuid := gen_random_uuid(); i public.order_invoices;
begin
  set local session_replication_role = replica;
  insert into public.orders(id, client_id, client_name, client_contact, material, order_type, order_design_type, description, status, payment_status, invoice_assignment_mode, created_by, designer_id, tracking_token)
  values (k, p_client, 'Cliente de prueba', '8095550100', '', 'orden normal', 'INTERNAL_DESING', 'Prueba', 'in_Design', 'Pending_Payment', 'cashier', p_designer, p_designer, gen_random_uuid());
  set local session_replication_role = origin;
  perform pg_temp.make_ready(k, pg_temp.person('digital_producer'));
  perform pg_temp.be(p_designer);
  i := public.save_order_invoice(k, jsonb_build_object('items', pg_temp.lines(1000), 'payment_plan', 'full'), null, true);
  perform pg_temp.be(p_cashier);
  return public.collect_order_invoice(i.id, i.version, p_mode, p_amount, p_method, null, 'B-' || left(k::text, 8));
end $$;
create function pg_temp.stage(p_order uuid, p_status text) returns void language plpgsql as $$
begin
  set local session_replication_role = replica;
  -- As if it had been another day: a payment asks for a newer version of the order.
  update public.orders set status = p_status, updated_at = now() - interval '1 day' where id = p_order;
  set local session_replication_role = origin;
end $$;

do $$
declare
  admin uuid := pg_temp.person('admin'); designer uuid := pg_temp.person('designer'); producer uuid := pg_temp.person('dtf_producer');
  cashier uuid := pg_temp.person('quote'); other uuid := pg_temp.person('quote');
  v_client uuid; full_one public.order_invoices; part public.order_invoices; credit public.order_invoices; i public.order_invoices; day jsonb; v_day date;
begin
  perform pg_temp.be(admin);
  set local session_replication_role = replica;
  insert into public.clients(id, name, phone) values (gen_random_uuid(), 'Cliente de prueba', '8095550100') returning id into v_client;
  set local session_replication_role = origin;
  full_one := pg_temp.collected(designer, cashier, v_client, 'full', null, 'cash');
  part := pg_temp.collected(designer, other, v_client, 'partial', 400, 'transfer');
  credit := pg_temp.collected(designer, cashier, v_client, 'credit', 300, 'card');

  -- Who can
  perform pg_temp.be(cashier);
  perform pg_temp.refuses('Caja does not correct what it collected', format('select public.correct_collected_invoice(%L, %s, %L, 0, %L, %L)', full_one.id, full_one.version, pg_temp.lines(900), 'x', 'cash'), 'Solo Administración');
  perform pg_temp.be(admin);
  perform pg_temp.refuses('a reason', format('select public.correct_collected_invoice(%L, %s, %L, 0, %L, %L)', full_one.id, full_one.version, pg_temp.lines(900), ' ', 'cash'), 'Escribe por qué');
  perform pg_temp.refuses('how the money goes back', format('select public.correct_collected_invoice(%L, %s, %L, 0, %L)', full_one.id, full_one.version, pg_temp.lines(900), 'x'), 'cómo se le devuelve');
  perform pg_temp.refuses('the version that was read', format('select public.correct_collected_invoice(%L, %s, %L, 0, %L, %L)', full_one.id, full_one.version - 1, pg_temp.lines(900), 'x', 'cash'), 'INVOICE_STALE');
  perform pg_temp.refuses('a total', format('select public.correct_collected_invoice(%L, %s, %L, 900, %L, %L)', full_one.id, full_one.version, pg_temp.lines(900), 'x', 'cash'), 'al menos un producto');

  -- Paid, and it was less: the rest goes back
  i := public.correct_collected_invoice(full_one.id, full_one.version, pg_temp.lines(900), 0, 'Precio equivocado', 'cash');
  perform pg_temp.ok('paid, with a refund', i.status = 'paid' and i.total = 900 and i.paid = 900 and i.balance = 0
    and (select sum(amount) = 900 and count(*) = 2 and min(amount) = -100 from public.order_invoice_payments where invoice_id = i.id));
  perform pg_temp.ok('Caja and Diseño hear it', pg_temp.heard(cashier, i.order_id, 'Factura corregida | %RD$ 1,000.00 → RD$ 900.00. Se devolvieron RD$ 100.00. Precio equivocado')
    and pg_temp.heard(designer, i.order_id, 'Factura corregida | %'));
  perform pg_temp.ok('the history says it', public.get_order_invoice_timeline(i.order_id)::text like '%Precio equivocado (RD$ 1,000.00 → RD$ 900.00, se devolvieron RD$ 100.00)%');

  -- Paid, already in Producción, and it was more: it owes, and Caja collects only the rest
  perform pg_temp.stage(i.order_id, 'in_Production');
  i := public.correct_collected_invoice(i.id, i.version, pg_temp.lines(1500), 100, 'Faltaba un producto');
  perform pg_temp.ok('it owes the rest', i.status = 'partial' and i.total = 1400 and i.balance = 500 and (select payment_status = 'parcial' and status = 'in_Production' from public.orders where id = i.order_id));
  perform pg_temp.be(cashier);
  i := public.collect_order_invoice(i.id, i.version, 'full', null, 'card');
  perform pg_temp.ok('collected once', i.status = 'paid' and (select payment_status = 'pagado' from public.orders where id = i.order_id));
  perform pg_temp.stage(i.order_id, 'in_Delivered');
  perform pg_temp.be(admin);
  perform pg_temp.refuses('a delivered order does not owe again', format('select public.correct_collected_invoice(%L, %s, %L, 0, %L)', i.id, i.version, pg_temp.lines(2000), 'x'), 'ya se entregó');
  i := public.correct_collected_invoice(i.id, i.version, pg_temp.lines(1400), 0, 'Sin descuento');
  perform pg_temp.ok('the same total changes no money', i.status = 'paid' and i.paid = 1400);

  -- A part: what was paid is now all of it
  i := public.correct_collected_invoice(part.id, part.version, pg_temp.lines(400), 0, 'Era menos');
  perform pg_temp.ok('a part is now all', i.status = 'paid' and i.paid = 400 and (select payment_status = 'pagado' from public.orders where id = i.order_id));

  -- A credit, still owing and then closed
  perform pg_temp.stage(credit.order_id, 'in_Delivered');
  i := public.correct_collected_invoice(credit.id, credit.version, pg_temp.lines(1200), 0, 'Otro producto');
  perform pg_temp.ok('the credit grows', i.status = 'credit' and i.balance = 900 and exists (select 1 from public.accounts_receivable where order_id = i.order_id and status = 'open'));
  i := public.correct_collected_invoice(i.id, i.version, pg_temp.lines(200), 0, 'Se canceló casi todo', 'transfer');
  perform pg_temp.ok('and closes', i.status = 'paid' and i.paid = 200 and (select payment_status = 'pagado' from public.orders where id = i.order_id)
    and exists (select 1 from public.accounts_receivable where order_id = i.order_id and status = 'resolved'));

  -- The day
  v_day := (now() at time zone 'America/Santo_Domingo')::date;
  perform pg_temp.be(cashier);
  select jsonb_agg(row) into day from jsonb_array_elements(public.get_cash_count(v_day)) row where row ->> 'client_name' = 'Cliente de prueba';
  perform pg_temp.ok('every payment with its person', jsonb_array_length(day) = 6
    and (select sum((row ->> 'amount')::numeric) = 2000 from jsonb_array_elements(day) row)
    and (select sum((row ->> 'amount')::numeric) = 400 from jsonb_array_elements(day) row where row ->> 'received_by' = other::text)
    and (select sum((row ->> 'amount')::numeric) = -200 from jsonb_array_elements(day) row where row ->> 'received_by' = admin::text));
  perform pg_temp.ok('not of another day', not exists (select 1 from jsonb_array_elements(public.get_cash_count(v_day - 1)) row where row ->> 'client_name' = 'Cliente de prueba'));
  perform pg_temp.be(producer);
  perform pg_temp.refuses('nobody else counts', format('select public.get_cash_count(%L)', v_day), 'Solo Control de caja');
end $$;

select 'cash count: all checks passed' as result;
rollback;

-- The notices of an invoice and what an order still owes (migration 20261227040000), against a real database. It creates its own people
-- and orders and ends with a rollback: nothing is saved. Run it in staging or in a local copy, NEVER in production. Ends with
-- "invoice notices: all checks passed"; the first check that fails stops it with its name.
begin;

create function pg_temp.ok(p_name text, p_value boolean) returns void language plpgsql as $$
begin if p_value is not true then raise exception 'FAILED: %', p_name; end if; end $$;
create function pg_temp.person(p_role text) returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users(id, email) values (v_id, v_id || '@example.invalid');
  insert into public.profiles(id, name, role) values (v_id, p_role || ' de prueba', p_role)
    on conflict (id) do update set name = excluded.name, role = excluded.role;
  return v_id;
end $$;
-- The last notice of somebody about an order, or null.
create function pg_temp.said(p_user uuid, p_order uuid) returns text language sql as $$
  select title || ' | ' || message from public.notifications where user_id = p_user and order_id = p_order order by created_at desc, id desc limit 1
$$;

create function pg_temp.be(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  perform set_config('app.neonprint_order_command', '', true);
  perform set_config('app.neonprint_invoice_command', '', true);
end $$;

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

do $$
declare
  admin uuid := pg_temp.person('admin'); seller uuid := pg_temp.person('designer'); designer uuid := pg_temp.person('designer');
  cashier uuid := pg_temp.person('quote'); delivery uuid := pg_temp.person('delivery'); other uuid := pg_temp.person('delivery');
  k uuid := gen_random_uuid(); v_client uuid; i public.order_invoices; v_debt record;
  lines jsonb := '{"items":[{"description":"Banner","quantity":1,"unit_price":1000}],"payment_plan":"full"}';
begin
  perform pg_temp.be(admin);
  set local session_replication_role = replica;
  insert into public.clients(id, name, phone) values (gen_random_uuid(), 'Cliente de prueba', '8095550100') returning id into v_client;
  insert into public.orders(id, client_id, client_name, client_contact, material, order_type, order_design_type, status, payment_status, invoice_assignment_mode, created_by, seller_id, designer_id, tracking_token)
  values (k, v_client, 'Cliente de prueba', '8095550100', '', 'orden normal', 'INTERNAL_DESING', 'in_Design', 'Pending_Payment', 'cashier', seller, seller, designer, gen_random_uuid());
  set local session_replication_role = origin;
  perform pg_temp.make_ready(k, pg_temp.person('digital_producer'));

  -- Sent, returned and sent again: Control de caja hears each time, also when it is the same day and the same words.
  perform pg_temp.be(designer);
  i := public.save_order_invoice(k, lines, null, true);
  perform pg_temp.ok('Control de caja hears of a new one', pg_temp.said(cashier, k) = 'Nueva orden por confirmar | Factura ' || i.code || ' de Cliente de prueba.');
  for n in 1..2 loop
    perform pg_temp.be(cashier);
    i := public.return_order_invoice(i.id, i.version, 'El precio está mal');
    perform pg_temp.be(designer);
    i := public.save_order_invoice(k, lines, i.version, true);
  end loop;
  perform pg_temp.ok('and each time it is corrected', (select count(*) = 2 from public.notifications where user_id = cashier and order_id = k
    and title = 'Orden corregida' and message = 'Factura ' || i.code || ' de Cliente de prueba: ya corrigieron lo que devolviste.'));

  -- What Administración changes, from what to what.
  perform pg_temp.be(admin);
  i := public.save_order_invoice(k, jsonb_set(lines, '{items,0,unit_price}', '1200'), i.version, true);
  perform pg_temp.ok('the total before and after', exists (select 1 from public.notifications where user_id = designer and order_id = k
    and title = 'Cambió Administración' and message = 'Orden de Cliente de prueba. Factura: RD$ 1,000.00 → RD$ 1,200.00.'));
  perform pg_temp.ok('a day', private.describe_change('{"field":"delivery_date","label":"Fecha","old_value":"2026-12-30","new_value":"2027-01-02"}') = 'Fecha: 30 dic → 2 ene');
  perform pg_temp.ok('a long text only by its name', private.describe_change('{"field":"description","label":"Trabajo","old_value":"a","new_value":"b"}') = 'Trabajo');
  perform pg_temp.ok('a value taken away', private.describe_change('{"field":"material","label":"Material","old_value":"Lona","new_value":null}') = 'Material: Lona → sin definir');

  -- What it still owes, for Entrega only.
  perform pg_temp.be(cashier);
  i := public.collect_order_invoice(i.id, i.version, 'partial', 500, 'cash', null, 'B-PRUEBA-1');
  set local session_replication_role = replica;
  update public.orders set delivery_id = delivery, status = 'in_Completed' where id = k;
  set local session_replication_role = origin;
  perform pg_temp.be(delivery);
  select * into v_debt from public.get_delivery_debts(array[k]);
  perform pg_temp.ok('Entrega knows how much and of which invoice', v_debt.order_id = k and v_debt.code = i.code and v_debt.balance = 700);
  perform pg_temp.be(other);
  perform pg_temp.ok('not of the orders of somebody else', not exists (select 1 from public.get_delivery_debts(array[k])));
  perform pg_temp.be(seller);
  perform pg_temp.ok('nor for another role', not exists (select 1 from public.get_delivery_debts(array[k])));
  set local session_replication_role = replica;
  update public.orders set payment_status = 'credito' where id = k;
  set local session_replication_role = origin;
  perform pg_temp.be(delivery);
  perform pg_temp.ok('on credit nothing is owed today', not exists (select 1 from public.get_delivery_debts(array[k])));
end $$;

select 'invoice notices: all checks passed' as result;
rollback;

-- Behaviour of Productividad (ADR 0020) against a real database. It creates its own people, orders and invoices and ends with a rollback:
-- nothing is saved. Run it in staging or in a local copy, NEVER in production. Ends with "team productivity: all checks passed";
-- the first check that fails stops it with its name.
begin;

create function pg_temp.be(p_user uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true); end $$;
create function pg_temp.ok(p_name text, p_value boolean) returns void language plpgsql as $$
begin if p_value is not true then raise exception 'FAILED: %', p_name; end if; end $$;
create function pg_temp.person(p_role text, p_name text) returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users(id, email) values (v_id, v_id || '@example.invalid');
  insert into public.profiles(id, name, role) values (v_id, p_name, p_role) on conflict (id) do update set name = excluded.name, role = excluded.role;
  return v_id;
end $$;
create function pg_temp.refused(p_sql text) returns boolean language plpgsql as $$
begin
  execute p_sql;
  return false;
exception when others then return true; end $$;
-- A moment of the shop in the week from Monday, March 3, 2025. n: which order.
create function pg_temp.at(p_day integer, p_time time) returns timestamptz language sql as $$ select (date '2025-03-02' + p_day + p_time) at time zone 'America/Santo_Domingo' $$;
create function pg_temp.id(n integer) returns uuid language sql as $$ select ('00000000-0000-4000-9000-' || lpad(n::text, 12, '0'))::uuid $$;
-- What a person did in a department: key is "now" or "before".
create function pg_temp.did(r jsonb, p_person uuid, p_department text, p_key text default 'now') returns jsonb language sql as $$
  select x -> p_key from jsonb_array_elements(r -> 'people') x where x ->> 'id' = p_person::text and x ->> 'department' = p_department $$;

do $$
declare
  v_admin uuid := pg_temp.person('admin', 'Prueba Dueño');
  v_seller uuid := pg_temp.person('designer', 'Prueba Ventas');
  v_designer uuid := pg_temp.person('designer', 'Prueba Diseño');
  v_cashier uuid := pg_temp.person('quote', 'Prueba Caja');
  v_producer uuid := pg_temp.person('ploteo_producer', 'Prueba Taller');
  v_delivery uuid := pg_temp.person('delivery', 'Prueba Entrega');
  v_printer uuid;
  v_client uuid;
  v_order uuid;
  v_file uuid;
  v_who uuid;
  v_this date := date_trunc('month', now() at time zone 'America/Santo_Domingo')::date;
  r jsonb;
  p jsonb;
begin
  insert into public.clients(name, phone) values ('Prueba Equipo', '9' || lpad((random() * 1e12)::bigint::text, 13, '0')) returning id into v_client;
  insert into public.production_printers(name, print_type) values ('Prueba Máquina', 'roland') returning id into v_printer;

  -- The time of work
  perform pg_temp.ok('a night does not count', private.work_hours('2025-03-03 17:00', '2025-03-04 09:30') = 2.5);
  perform pg_temp.ok('nor a Sunday', private.work_hours('2025-03-08 17:00', '2025-03-10 08:00') = 1);
  perform pg_temp.ok('a week has six days of ten hours', private.work_hours('2025-03-03 00:00', '2025-03-10 00:00') = 60);
  perform pg_temp.ok('never less than nothing', private.work_hours('2025-03-04 10:00', '2025-03-03 10:00') = 0);

  -- What stays of an order, as it goes on. Only its history is looked at, so the other rules of the tables are off.
  alter table public.orders disable trigger user; alter table public.orders enable trigger trg_z_keep_order_history;
  alter table public.order_production_files disable trigger user; alter table public.order_production_files enable trigger trg_z_keep_work_history;
  alter table public.order_invoices disable trigger user; alter table public.order_invoice_payments disable trigger user; alter table public.delivery_confirmations disable trigger user;
  insert into public.orders(client_id, client_name, material, status, payment_status, order_type, order_design_type, invoice_assignment_mode, invoice_number, created_by, seller_id)
  select c.id, c.name, '', 'in_Quote', 'Pending_Payment', 'orden normal', 'INTERNAL_DESING', 'cashier', '', v_designer, v_seller from public.clients c where c.id = v_client returning id into v_order;
  perform pg_temp.ok('who sold it', (select seller_id = v_seller and charged_by is null from private.order_history where order_id = v_order));
  update public.orders set production_authorized_by = v_cashier, production_authorized_at = now() where id = v_order;
  perform pg_temp.ok('who collected it', (select charged_by = v_cashier and charged_at = now() from private.order_history where order_id = v_order));
  insert into public.order_production_files(order_id, url, filename, production_area_code, print_type, printer_id, assigned_to, design_asset_role, status)
  values (v_order, 'r2://x/prueba.pdf', 'prueba.pdf', 'ploteo', 'roland', v_printer, v_producer, 'internal_deliverable', 'pending') returning id into v_file;
  update public.order_production_files set problem = 'Está mal', problem_at = now() where id = v_file;
  update public.order_production_files set problem = null, problem_at = null where id = v_file;
  update public.order_production_files set status = 'in_production', machine_started_at = now() - interval '1 hour' where id = v_file;
  update public.order_production_files set stop_reason = 'Falta material', stopped_at = now() - interval '30 minutes' where id = v_file;
  perform pg_temp.ok('when it had to stop', (select printer_id = v_printer and reason = 'Falta material' and resumed_at is null from private.order_history_stops where file_id = v_file));
  update public.order_production_files set stop_reason = null, stopped_at = null where id = v_file;
  update public.order_production_files set status = 'completed', completed_at = now() where id = v_file;
  update public.order_production_files set status = 'in_production', machine_started_at = null where id = v_file;
  perform pg_temp.ok('and when it went on', (select resumed_at = now() from private.order_history_stops where file_id = v_file));
  perform pg_temp.ok('what came back, and its first time in the machine', (select problems = 1 and repeats = 1 and machine_at = now() - interval '1 hour' from private.order_history_works where file_id = v_file));
  update public.order_production_files set status = 'completed' where id = v_file;
  perform pg_temp.ok('finishing it again is not another time', (select repeats = 1 from private.order_history_works where file_id = v_file));
  insert into public.delivery_confirmations(order_id, executor_type, executor_name, confirmed_by, confirmed_at) values (v_order, 'other_person', 'Otra persona', v_delivery, now());
  update public.orders set status = 'in_Delivered' where id = v_order;
  perform pg_temp.ok('who delivered it', (select delivered_by = v_delivery from private.order_history where order_id = v_order));
  insert into public.order_invoices(number, status, order_id, client_id, client_name, total, paid, sent_at) values (900001, 'paid', v_order, v_client, 'Prueba Equipo', 900, 900, now()), (900002, 'void', v_order, v_client, 'Prueba Equipo', 5000, 0, now());

  -- The cleanup deletes the order
  alter table public.orders enable trigger user; alter table public.orders disable trigger trg_block_unmanaged_order_delete;
  perform set_config('app.order_purge_authorized', 'on', true);
  delete from public.orders where id = v_order;
  perform pg_temp.ok('it outlives its order, with what it was billed', (select seller_id = v_seller and charged_by = v_cashier and delivered_by = v_delivery and billed = 900 from private.order_history where order_id = v_order)
    and (select count(*) = 1 from private.order_history_stops where file_id = v_file));

  -- Only Administración
  foreach v_who in array array[v_seller, v_designer, v_cashier, v_producer, v_delivery] loop
    perform pg_temp.be(v_who);
    perform pg_temp.ok('nobody else reads it', pg_temp.refused(format('select public.admin_team_productivity(%L, %L, %L)', v_this, v_this + 10, v_this - 30)));
  end loop;
  perform pg_temp.be(v_admin);
  set local role authenticated;
  perform pg_temp.ok('nor directly', pg_temp.refused('select * from private.order_history_stops'));
  reset role;
  perform pg_temp.ok('a period that is not one', pg_temp.refused($q$select public.admin_team_productivity('2025-03-10', '2025-03-03', '2025-02-24')$q$));

  -- An invented history, with nothing else around: one order of the week before, two of the week and one that was cancelled
  delete from private.order_history; delete from private.order_history_stages; delete from private.order_history_works; delete from private.order_history_stops;
  update public.order_invoices set status = 'void';
  insert into private.order_history(order_id, client_id, client_name, seller_id, designer_id, charged_by, delivered_by, created_at, charged_at, due_on, delivered_at, cancelled_at, billed) values
    (pg_temp.id(1), v_client, 'Prueba Equipo', v_seller, v_designer, v_cashier, v_delivery, pg_temp.at(-6, '09:00'), pg_temp.at(-6, '12:00'), '2025-02-26', pg_temp.at(-4, '12:00'), null, null),
    (pg_temp.id(2), v_client, 'Prueba Equipo', v_seller, v_designer, v_cashier, v_delivery, pg_temp.at(1, '09:00'), pg_temp.at(2, '09:30'), '2025-03-05', pg_temp.at(3, '15:00'), null, 1200),
    (pg_temp.id(3), null, 'Alguien nuevo', v_seller, v_designer, v_cashier, null, pg_temp.at(2, '10:00'), pg_temp.at(4, '11:00'), '2025-03-05', null, null, null),
    (pg_temp.id(4), null, 'Nadie', v_seller, v_designer, null, null, pg_temp.at(2, '10:00'), null, null, null, pg_temp.at(2, '11:00'), null);
  insert into private.order_history_stages(order_id, stage, entered_at, left_at) values
    (pg_temp.id(2), 'in_Design', pg_temp.at(1, '09:00'), pg_temp.at(1, '11:00')), (pg_temp.id(2), 'in_Quote', pg_temp.at(1, '11:00'), pg_temp.at(1, '12:00')),
    -- Caja returned it, and it was the next day until it was ready
    (pg_temp.id(2), 'in_Design', pg_temp.at(1, '17:00'), pg_temp.at(2, '09:00')), (pg_temp.id(2), 'in_Quote', pg_temp.at(2, '09:00'), pg_temp.at(2, '10:00')),
    (pg_temp.id(2), 'in_Completed', pg_temp.at(3, '10:00'), pg_temp.at(3, '15:00')), (pg_temp.id(3), 'in_Design', pg_temp.at(2, '10:00'), null);
  insert into private.order_history_works(file_id, order_id, area, print_type, printer_id, person_id, started_at, machine_at, finished_at, repeats) values
    (pg_temp.id(21), pg_temp.id(2), 'ploteo', 'roland', v_printer, v_producer, pg_temp.at(2, '10:00'), pg_temp.at(2, '11:00'), pg_temp.at(2, '16:00'), 0),
    (pg_temp.id(22), pg_temp.id(2), 'ploteo', 'roland', v_printer, v_producer, pg_temp.at(2, '10:00'), pg_temp.at(2, '15:00'), pg_temp.at(2, '17:00'), 1),
    (pg_temp.id(23), pg_temp.id(2), 'digital', null, null, v_producer, pg_temp.at(2, '10:00'), null, pg_temp.at(2, '11:00'), 0);
  insert into private.order_history_stops(file_id, printer_id, reason, stopped_at, resumed_at) values
    (pg_temp.id(21), v_printer, 'Falta material', pg_temp.at(2, '12:00'), pg_temp.at(2, '14:00')),
    -- The other file was waiting for its client: the machine could go on
    (pg_temp.id(22), v_printer, 'Espera respuesta del cliente', pg_temp.at(2, '08:00'), pg_temp.at(2, '09:00'));
  insert into public.order_invoices(number, status, client_id, client_name, sold_by, total, paid, sent_at) values (900003, 'partial', v_client, 'Prueba Equipo', v_seller, 1200, 500, pg_temp.at(1, '15:00'));
  insert into public.order_invoice_payments(invoice_id, amount, method, received_by, received_at) select id, 500, 'cash', v_cashier, pg_temp.at(2, '09:30') from public.order_invoices where number = 900003;

  r := public.admin_team_productivity('2025-03-03', '2025-03-10', '2025-02-24');
  perform pg_temp.ok('since', r->>'since' = '2025-02-24' and r->>'billed_since' = '2025-03-03');
  perform pg_temp.ok('Ventas', pg_temp.did(r, v_seller, 'sales') = '{"done": 2, "amount": 1200.00, "paid": 500.00, "bills": 1, "fresh": 1}' and pg_temp.did(r, v_seller, 'sales', 'before') = '{"done": 1, "fresh": 1}');
  perform pg_temp.ok('Diseño: once it leaves for good, with all its turns and without the night', pg_temp.did(r, v_designer, 'design') = '{"done": 1, "hours": 4.00, "timed": 1}');
  perform pg_temp.ok('Caja: since it came the last time', pg_temp.did(r, v_cashier, 'quote') = '{"done": 2, "hours": 0.50, "timed": 1, "amount": 500.00}');
  perform pg_temp.ok('Producción: without what it was stopped', pg_temp.did(r, v_producer, 'production') = '{"done": 3, "hours": 6.00, "timed": 3, "judged": 3, "good": 2}');
  perform pg_temp.ok('Entrega', pg_temp.did(r, v_delivery, 'delivery') = '{"done": 1, "hours": 5.00, "timed": 1, "judged": 1, "good": 1}');
  perform pg_temp.ok('nobody appears where they did nothing', (select count(*) = 1 from jsonb_array_elements(r->'people') x where x->>'id' = v_producer::text) and not exists (select 1 from jsonb_array_elements(r->'people') x where x->>'id' = v_admin::text));
  perform pg_temp.ok('month by month', r->'months' @> jsonb_build_array(jsonb_build_array('sales', v_seller, '2025-02-01', 1), jsonb_build_array('sales', v_seller, '2025-03-01', 2)));
  perform pg_temp.ok('week by week', r->'weeks' @> jsonb_build_array(jsonb_build_array('sales', v_seller, '2025-02-24', 1), jsonb_build_array('sales', v_seller, '2025-03-03', 2)));
  perform pg_temp.ok('and day by day, only of the last week', r->'days' @> jsonb_build_array(jsonb_build_array('sales', v_seller, '2025-03-03', 1), jsonb_build_array('sales', v_seller, '2025-03-04', 1), jsonb_build_array('production', v_producer, '2025-03-04', 3))
    and (select count(*) = 2 from jsonb_array_elements(r->'days') x where x->>0 = 'sales'));
  select x->'now' into p from jsonb_array_elements(r->'printers') x where x->>'id' = v_printer::text;
  perform pg_temp.ok('its printer: files, its part of the invoice and its hours', p->>'files' = '2' and (p->>'sold')::numeric = 800 and (p->>'hours')::numeric = 4);
  perform pg_temp.ok('when it could not print', (p->>'stopped')::numeric = 2 and p->>'reason' = 'Falta material');
  perform pg_temp.ok('what has no printer', r->'loose' = '[{"area": "digital", "files": 1, "sold": 400.00}]');

  -- What is there to do now, and who has nothing done yet
  alter table public.orders disable trigger user;
  update public.orders set status = 'cancelled';
  update public.orders set status = 'in_Design', designer_id = v_designer where id = (select id from public.orders limit 1);
  r := public.admin_team_productivity(v_this, (v_this + interval '1 month')::date, (v_this - interval '1 month')::date);
  if exists (select 1 from public.orders) then
    perform pg_temp.ok('what waits', r->'waiting' = '{"design": 1}' and (select x->>'waiting' = '1' from jsonb_array_elements(r->'people') x where x->>'id' = v_designer::text));
  end if;
  -- Caja authorized it: it waits for whoever prepared it, not for nobody
  update public.orders set status = 'in_Quote', production_authorized_at = null, production_authorized_by = null where status = 'in_Design';
  r := public.admin_team_productivity(v_this, (v_this + interval '1 month')::date, (v_this - interval '1 month')::date);
  perform pg_temp.ok('what Caja has to collect', r->'waiting' = '{"quote": 1}');
  update public.orders set production_authorized_at = now(), production_authorized_by = v_designer, order_design_type = null where status = 'in_Quote';
  r := public.admin_team_productivity(v_this, (v_this + interval '1 month')::date, (v_this - interval '1 month')::date);
  perform pg_temp.ok('the designer still has to send it', r->'waiting' = '{"design": 1}' and (select x->>'waiting' = '1' from jsonb_array_elements(r->'people') x where x->>'id' = v_designer::text and x->>'department' = 'design'));
  update public.orders set order_design_type = 'EXTERNAL_DESING', designer_id = null, seller_id = v_seller where status = 'in_Quote';
  r := public.admin_team_productivity(v_this, (v_this + interval '1 month')::date, (v_this - interval '1 month')::date);
  perform pg_temp.ok('or Ventas, when the client brought the design', r->'waiting' = '{"sales": 1}');
  perform pg_temp.ok('everybody who works is there', pg_temp.did(r, v_seller, 'design') = '{}');
  raise notice 'team productivity: all checks passed';
end $$;
rollback;

-- Behaviour of Analítica (ADR 0014) against a real database. It creates its own people, orders and invoices and ends with a rollback:
-- nothing is saved. Run it in staging or in a local copy, NEVER in production. Ends with "business analytics: all checks passed";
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

do $$
declare
  v_admin uuid := pg_temp.person('admin', 'Prueba Dueño');
  v_seller uuid := pg_temp.person('designer', 'Prueba Ventas');
  v_designer uuid := pg_temp.person('designer', 'Prueba Diseño');
  v_producer uuid := pg_temp.person('digital_producer', 'Prueba Taller');
  v_client uuid;
  v_order uuid;
  v_file uuid;
  v_this date := date_trunc('month', now() at time zone 'America/Santo_Domingo')::date;
  v_line private.order_history;
  r jsonb;
begin
  insert into public.clients(name, phone) values ('Prueba Analítica', '9' || lpad((random() * 1e12)::bigint::text, 13, '0')) returning id into v_client;

  -- What stays of an order, as it goes on
  perform set_config('app.neonprint_order_command', 'on', true);
  insert into public.orders(client_id, client_name, material, status, payment_status, order_type, order_design_type, invoice_assignment_mode, invoice_number, created_by, seller_id, delivery_date, created_at)
  select c.id, c.name, '', 'Pending', 'Pending_Payment', 'orden normal', 'INTERNAL_DESING', 'cashier', '', v_seller, v_seller, v_this::text, now() - interval '2 hours' from public.clients c where c.id = v_client
  returning id into v_order;
  perform pg_temp.ok('a line for each order', (select client_id = v_client and due_on = v_this and delivered_at is null from private.order_history where order_id = v_order));
  perform pg_temp.ok('in its first stage since it was created', (select stage = 'Pending' and left_at is null and entered_at = now() - interval '2 hours' from private.order_history_stages where order_id = v_order));
  update public.orders set status = 'in_Design', designer_id = v_designer where id = v_order;
  perform pg_temp.ok('out of one stage and into the next', (select string_agg(stage || coalesce(' ' || extract(epoch from left_at - entered_at)::int, ''), ', ' order by entered_at) = 'Pending 7200, in_Design'
    from private.order_history_stages where order_id = v_order));
  perform pg_temp.ok('who designs it', (select designer_id = v_designer from private.order_history where order_id = v_order));

  insert into public.order_production_files(order_id, url, filename, production_area_code, assigned_to, design_asset_role)
  values (v_order, 'r2://x/prueba.pdf', 'prueba.pdf', 'digital', v_producer, 'internal_deliverable') returning id into v_file;
  perform pg_temp.ok('a line for each file', (select area = 'digital' and person_id = v_producer and finished_at is null from private.order_history_works where file_id = v_file));
  insert into public.order_production_files(order_id, url, filename, production_area_code, design_asset_role) values (v_order, 'r2://x/otro.pdf', 'otro.pdf', 'digital', 'internal_deliverable');
  delete from public.order_production_files where url = 'r2://x/otro.pdf' and order_id = v_order;
  perform pg_temp.ok('not of one that was taken away', (select count(*) = 1 from private.order_history_works where order_id = v_order));

  -- The cleanup deletes the order and its line stays
  alter table public.orders disable trigger trg_block_unmanaged_order_delete;
  perform set_config('app.order_purge_authorized', 'on', true);
  alter table public.order_production_files disable trigger trg_admin_prevent_last_file_delete;
  delete from public.orders where id = v_order;
  perform pg_temp.ok('it outlives its order', (select count(*) = 1 from private.order_history where order_id = v_order) and (select count(*) = 2 from private.order_history_stages where order_id = v_order)
    and (select count(*) = 1 from private.order_history_works where order_id = v_order));

  -- Only Administración
  foreach v_line.designer_id in array array[v_seller, v_designer, v_producer] loop
    perform pg_temp.be(v_line.designer_id);
    perform pg_temp.ok('nobody else reads it', pg_temp.refused(format('select public.admin_business_analytics(%L, %L, %L)', v_this, v_this + 10, v_this - 30)));
    perform pg_temp.ok('nobody else writes the costs', pg_temp.refused('select public.admin_set_business_costs(1, 1, 1, 1, 0.3)'));
  end loop;
  perform pg_temp.be(v_admin);
  set local role authenticated;
  perform pg_temp.ok('nor directly', pg_temp.refused('select * from private.order_history') and pg_temp.refused('select * from public.business_costs'));
  reset role;

  -- An invented history, with nothing else around: two orders that were delivered and one that is late
  delete from private.order_history; delete from private.order_history_stages; delete from private.order_history_works; delete from public.business_costs;
  alter table public.order_invoice_payments disable trigger user; alter table public.order_invoices disable trigger user;
  update public.order_invoices set status = 'void';
  insert into private.order_history(order_id, client_id, client_name, designer_id, created_at, due_on, delivered_at, cancelled_at)
  select ('00000000-0000-4000-9000-00000000000' || n)::uuid, case when n = 4 then null else v_client end, case when n = 4 then ' Otro cliente ' else 'Prueba Analítica' end, v_designer,
    (timestamp '2025-03-03 10:00' + at) at time zone 'America/Santo_Domingo', date '2025-03-03' + due, (timestamp '2025-03-03 10:00' + gone) at time zone 'America/Santo_Domingo',
    case when n = 5 then timestamptz '2025-03-05' end
  from (values (1, interval '-40 days', 0, interval '-38 days'), (2, interval '0', 1, interval '2 days'), (3, interval '1 day', 5, interval '2 days 12 hours'), (4, interval '2 days', 3, null), (5, interval '2 days', 3, null)) x(n, at, due, gone);
  insert into private.order_history_stages(order_id, stage, entered_at, left_at)
  select ('00000000-0000-4000-9000-00000000000' || n)::uuid, stage, (timestamp '2025-03-03 10:00' + a) at time zone 'America/Santo_Domingo', (timestamp '2025-03-03 10:00' + b) at time zone 'America/Santo_Domingo'
  from (values (2, 'in_Design', interval '0', interval '6 hours'), (2, 'in_Production', interval '6 hours', interval '18 hours'), (2, 'in_Termination', interval '18 hours', interval '20 hours'),
    (2, 'in_Production', interval '20 hours', interval '32 hours'), (3, 'in_Design', interval '24 hours', interval '42 hours'), (4, 'in_Design', interval '48 hours', null)) x(n, stage, a, b);
  insert into private.order_history_works(file_id, order_id, area, person_id, started_at, finished_at)
  values (gen_random_uuid(), '00000000-0000-4000-9000-000000000002', 'digital', v_producer, timestamptz '2025-03-03 16:00-04', timestamptz '2025-03-04 04:00-04');
  insert into public.order_invoices(number, status, client_id, client_name, total, paid, sent_at)
  values (900001, 'partial', v_client, 'Prueba Analítica', 1000, 400, timestamptz '2025-03-03 23:30-04'), (900002, 'void', v_client, 'Prueba Analítica', 5000, 0, timestamptz '2025-03-03 12:00-04');
  insert into public.order_invoice_payments(invoice_id, amount, method, received_at) select id, 400, 'cash', timestamptz '2025-03-04 09:00-04' from public.order_invoices where number = 900001;

  r := public.admin_business_analytics('2025-03-03', '2025-03-10', '2025-02-24');
  perform pg_temp.ok('every day, on the one of the shop', r->'days' = '[["2025-01-22",1,0,0,0],["2025-03-03",1,1,1000.00,0],["2025-03-04",1,0,0,400.00],["2025-03-05",1,0,0,0]]'::jsonb);
  perform pg_temp.ok('the days to compare today with', (select count(*) between 3 and 4 and max(x->>0) = ((now() at time zone 'America/Santo_Domingo')::date - 7)::text from jsonb_array_elements(r->'same_hour') x));
  perform pg_temp.ok('since', r->>'since' = '2025-01-22' and r->>'billed_since' = '2025-03-03');
  perform pg_temp.ok('how it was paid', r->'methods' = '[{"method":"cash","amount":400.00}]'::jsonb);
  perform pg_temp.ok('how long it took and on time', (r#>>'{work,now,lead}')::numeric = 1.75 and r#>>'{work,now,dated}' = '2' and r#>>'{work,now,on_time}' = '1' and r#>>'{work,before,delivered}' = '0');
  perform pg_temp.ok('what came back to Producción', r#>>'{work,now,finished}' = '1' and r#>>'{work,now,repeated}' = '1');
  perform pg_temp.ok('what is still open, without the cancelled one', r->>'open' = '1' and r->>'late' = '1');
  perform pg_temp.ok('the time of each stage, with all its turns', (select (x->>'time')::numeric = 1 from jsonb_array_elements(r->'stages') x where x->>'stage' = 'in_Production')
    and (select (x->>'time')::numeric = 0.5 and x->>'waiting' = '1' from jsonb_array_elements(r->'stages') x where x->>'stage' = 'in_Design'));
  perform pg_temp.ok('who comes', r#>>'{buyers,now,total}' = '2' and r#>>'{buyers,now,fresh}' = '1');
  perform pg_temp.ok('the team', (select count(*) = 2 from jsonb_array_elements(r->'people')) and r#>>'{people,0,name}' = 'Prueba Diseño' and r#>>'{people,0,done}' = '2' and (r#>>'{people,1,time}')::numeric = 0.5);
  perform pg_temp.ok('the hours', r->'busy' = '[[1, 10, 1], [2, 10, 1], [3, 10, 2]]'::jsonb);
  perform pg_temp.ok('the year of each client', r#>>'{year,clients}' = '2' and r#>>'{year,top,0,name}' = 'Prueba Analítica' and r#>>'{year,top,0,orders}' = '3' and (r#>>'{year,amount}')::numeric = 1000);
  perform pg_temp.ok('their groups', (select string_agg(x->>'key', ',' order by x->>'key') = 'fresh,often' from jsonb_array_elements(r->'groups') x));
  perform pg_temp.ok('one that has not been long enough is not counted', (select x->'back_60' = 'null'::jsonb and x->>'clients' = '1' from jsonb_array_elements(r->'cohorts') x where x->>'month' = '2025-01-01'));
  perform pg_temp.ok('a period that is not one', pg_temp.refused($q$select public.admin_business_analytics('2025-03-10', '2025-03-03', '2025-02-24')$q$) and pg_temp.refused($q$select public.admin_business_analytics('2999-01-01', '2999-02-01', '2998-12-01')$q$));

  -- The costs
  perform public.admin_set_business_costs(100000, 40000, 15000, 5000, 0.35);
  perform public.admin_set_business_costs(120000, 40000, 15000, 5000, 0.4);
  r := public.admin_business_analytics(v_this, (v_this + interval '1 month')::date, (v_this - interval '1 month')::date);
  perform pg_temp.ok('one line for each month, the last one written', jsonb_array_length(r->'costs') = 1 and r#>>'{costs,0,month}' = v_this::text and (r#>>'{costs,0,payroll}')::numeric = 120000);
  perform pg_temp.ok('costs that are not', pg_temp.refused('select public.admin_set_business_costs(0, 0, 0, 0, 0.3)') and pg_temp.refused('select public.admin_set_business_costs(1, -1, 0, 0, 0.3)')
    and pg_temp.refused('select public.admin_set_business_costs(1, 1, 1, 1, 0.99)') and pg_temp.refused('select public.admin_set_business_costs(1, 1, null, 1, 0.3)'));
  raise notice 'business analytics: all checks passed';
end $$;
rollback;

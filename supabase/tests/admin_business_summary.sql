-- Behaviour of the numbers of Administración (ADR 0012) against a real database. It creates its own people, orders and invoices
-- and ends with a rollback: nothing is saved. Run it in staging or in a local copy, NEVER in production. It compares before and
-- after, so the invoices that are already there do not matter. Ends with "admin business summary: all checks passed"; the first
-- check that fails stops it with its name.
begin;

create function pg_temp.be(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end $$;
create function pg_temp.ok(p_name text, p_value boolean) returns void language plpgsql as $$
begin if p_value is not true then raise exception 'FAILED: %', p_name; end if; end $$;
create function pg_temp.person(p_role text, p_name text) returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users(id, email) values (v_id, v_id || '@example.invalid');
  insert into public.profiles(id, name, role) values (v_id, p_name, p_role)
    on conflict (id) do update set name = excluded.name, role = excluded.role;
  return v_id;
end $$;
create function pg_temp.client(p_name text, p_created timestamptz default now()) returns uuid language plpgsql as $$
declare v_id uuid;
begin
  insert into public.clients(name, phone, created_at) values (p_name, '9' || lpad((random() * 1e12)::bigint::text, 13, '0'), p_created) returning id into v_id;
  return v_id;
end $$;
create function pg_temp.new_order(p_by uuid, p_client uuid, p_at timestamptz default now()) returns uuid language plpgsql as $$
declare v_id uuid;
begin
  insert into public.orders(client_id, client_name, material, status, payment_status, order_type, order_design_type, invoice_assignment_mode,
    invoice_number, created_by, seller_id, created_at)
  select c.id, c.name, '', 'Pending', 'Pending_Payment', 'orden normal', 'INTERNAL_DESING', 'cashier', '', p_by, p_by, p_at from public.clients c where c.id = p_client
  returning id into v_id;
  return v_id;
end $$;
create function pg_temp.bill(p_order uuid, p_client uuid, p_total numeric, p_paid numeric, p_at timestamptz, p_status text default 'partial') returns uuid language plpgsql as $$
declare v_id uuid;
begin
  insert into public.order_invoices(order_id, number, status, client_id, client_name, total, paid, sent_at, created_at)
  select p_order, (select coalesce(max(number), 0) + 1 from public.order_invoices), p_status, c.id, c.name, p_total, p_paid, p_at, p_at from public.clients c where c.id = p_client
  returning id into v_id;
  if p_paid > 0 then insert into public.order_invoice_payments(invoice_id, amount, method, received_at) values (v_id, p_paid, 'cash', p_at); end if;
  return v_id;
end $$;
create function pg_temp.refused(p_sql text) returns boolean language plpgsql as $$
begin
  execute p_sql;
  return false;
exception when others then return true; end $$;
-- One value of the months of a summary.
create function pg_temp.of_month(p_summary jsonb, p_month date, p_key text) returns numeric language sql as $$
  select coalesce((select (m->>p_key)::numeric from jsonb_array_elements(p_summary->'months') m where (m->>'month')::date = p_month), 0) $$;
create function pg_temp.of_list(p_list jsonb, p_key text, p_field text default 'amount') returns numeric language sql as $$
  select coalesce((select (x->>p_field)::numeric from jsonb_array_elements(p_list) x where x->>'key' is not distinct from p_key), 0) $$;

do $$
declare
  v_admin uuid := pg_temp.person('admin', 'Prueba Dueño');
  v_seller uuid := pg_temp.person('designer', 'Prueba Ventas');
  v_semi uuid := pg_temp.person('semi_admin', 'Prueba Semi');
  v_designer uuid := pg_temp.person('designer', 'Prueba Diseño');
  v_old uuid := pg_temp.client('Cliente viejo de prueba', now() - interval '200 days');
  v_new uuid := pg_temp.client('Cliente nuevo de prueba');
  v_gone uuid := pg_temp.client('Cliente que se fue de prueba', now() - interval '200 days');
  v_this date := date_trunc('month', now() at time zone 'America/Santo_Domingo')::date;
  v_last date := (date_trunc('month', now() at time zone 'America/Santo_Domingo') - interval '1 month')::date;
  -- The first day of last month at noon, so it is always "to date".
  v_before timestamptz := (v_last + time '12:00') at time zone 'America/Santo_Domingo';
  a jsonb; b jsonb; v_client uuid; v_late uuid; v_order uuid; v_order2 uuid; v_other uuid; v_invoice uuid; v_row record; v_role uuid;
begin
  -- Only Administración.
  foreach v_role in array array[v_seller, v_semi] loop
    perform pg_temp.be(v_role);
    perform pg_temp.ok('only the admin reads the summary', pg_temp.refused('select public.admin_business_summary()'));
    perform pg_temp.ok('only the admin reads the accounts', pg_temp.refused('select public.admin_list_client_accounts()'));
    perform pg_temp.ok('only the admin reads the team', pg_temp.refused('select public.admin_list_team_work()'));
    perform pg_temp.ok('only the admin reads the workshop', pg_temp.refused('select public.admin_list_workshop_use()'));
    perform pg_temp.ok('only the admin writes the goal', pg_temp.refused('select public.admin_set_business_goal(current_date, 1000)'));
  end loop;
  perform pg_temp.be(v_admin);

  -- The goal belongs to the month, whatever day it is written with.
  perform public.admin_set_business_goal(v_this + 14, 700000);
  perform pg_temp.ok('goal saved', (select amount = 700000 and updated_by = v_admin from public.business_goals where month = v_this));
  perform public.admin_set_business_goal(v_this, 650000);
  perform pg_temp.ok('goal changed', (select amount = 650000 from public.business_goals where month = v_this));
  perform pg_temp.ok('a goal of zero is refused', pg_temp.refused('select public.admin_set_business_goal(current_date, 0)'));

  -- An invoice of the first day of last month makes that month exist.
  v_order := pg_temp.new_order(v_seller, v_old);
  insert into public.order_production_files(order_id, url, production_area_code, print_type, material_names, termination_name, assigned_to)
  values (v_order, 'https://example.invalid/a', 'dtf', 'textil', array['Película de prueba'], 'Corte de prueba', null),
         (v_order, 'https://example.invalid/b', 'ploteo', 'roland', array['Película de prueba', 'Vinil de prueba'], null, null);
  v_invoice := pg_temp.bill(v_order, v_old, 1000, 400, v_before);
  a := public.admin_business_summary(v_last);
  perform pg_temp.ok('goal in the summary', pg_temp.of_month(a, v_this, 'goal') = 650000);

  v_other := pg_temp.new_order(v_semi, v_new);
  perform pg_temp.bill(v_other, v_new, 3000, 1000, now());
  b := public.admin_business_summary(v_last);
  perform pg_temp.ok('billed on its month', pg_temp.of_month(b, v_this, 'billed') - pg_temp.of_month(a, v_this, 'billed') = 3000);
  perform pg_temp.ok('collected on its month', pg_temp.of_month(b, v_this, 'collected') - pg_temp.of_month(a, v_this, 'collected') = 1000);
  perform pg_temp.ok('the other month does not change', pg_temp.of_month(b, v_last, 'billed') = pg_temp.of_month(a, v_last, 'billed'));
  perform pg_temp.ok('a new client', pg_temp.of_month(b, v_this, 'new_clients') - pg_temp.of_month(a, v_this, 'new_clients') = 1);
  perform pg_temp.ok('an old client is not new', pg_temp.of_month(b, v_last, 'new_clients') = pg_temp.of_month(a, v_last, 'new_clients'));
  perform pg_temp.ok('owed today', (select (b->'ages'->0->>'amount')::numeric - (a->'ages'->0->>'amount')::numeric) = 2000);
  perform pg_temp.ok('twelve weeks', jsonb_array_length(b->'weeks') = 12);

  -- Somebody written down long ago who buys now for the first time is new, and stays new when they buy again.
  a := b;
  v_client := pg_temp.client('Cliente apuntado hace tiempo', now() - interval '200 days');
  perform pg_temp.bill(null, v_client, 100, 100, now(), 'paid');
  perform pg_temp.bill(null, v_client, 100, 100, now(), 'paid');
  b := public.admin_business_summary(v_last);
  perform pg_temp.ok('new when they buy, not when they are written down', pg_temp.of_month(b, v_this, 'new_clients') - pg_temp.of_month(a, v_this, 'new_clients') = 1);

  -- A cancelled order is not a new one of the week, the same as in Analítica.
  a := b;
  v_order2 := pg_temp.new_order(v_seller, v_client);
  b := public.admin_business_summary(v_last);
  perform pg_temp.ok('an order of this week', (b->'weeks'->11->>'orders')::int - (a->'weeks'->11->>'orders')::int = 1);
  update private.order_history set cancelled_at = now() where order_id = v_order2;
  perform pg_temp.ok('a cancelled order does not count', public.admin_business_summary(v_last)->'weeks' = a->'weeks');

  -- Delivered on time or late, also when the cleanup has deleted the order.
  a := public.admin_business_summary(v_last);
  v_late := gen_random_uuid();
  insert into private.order_history(order_id, client_name, created_at, due_on, delivered_at)
  values (gen_random_uuid(), 'Prueba', v_before, v_last, v_before), (v_late, 'Prueba', v_before, v_last - 1, v_before), (gen_random_uuid(), 'Prueba', v_before, null, v_before);
  b := public.admin_business_summary(v_last);
  perform pg_temp.ok('delivered with a date', pg_temp.of_month(b, v_last, 'delivered') - pg_temp.of_month(a, v_last, 'delivered') = 2);
  perform pg_temp.ok('and on time', pg_temp.of_month(b, v_last, 'on_time') - pg_temp.of_month(a, v_last, 'on_time') = 1);
  -- One of the last minute of last month is not compared until this month gets there.
  a := b;
  insert into private.order_history(order_id, client_name, created_at, due_on, delivered_at)
  values (gen_random_uuid(), 'Prueba', v_before, v_this, (v_this - interval '1 minute') at time zone 'America/Santo_Domingo');
  b := public.admin_business_summary(v_last);
  perform pg_temp.ok('until this same moment', pg_temp.of_month(b, v_last, 'on_time') - pg_temp.of_month(a, v_last, 'on_time') = 1
    and pg_temp.of_month(b, v_last, 'on_time_to_date') - pg_temp.of_month(a, v_last, 'on_time_to_date')
      = (v_this - interval '1 minute' < v_last + ((now() at time zone 'America/Santo_Domingo') - v_this))::int
    and pg_temp.of_month(b, v_last, 'sales_to_date') between 1 and pg_temp.of_month(b, v_last, 'sales'));
  perform pg_temp.ok('since the first order', (b->>'orders_since')::date <= v_last and (b->>'credits')::int >= 0);

  -- A draft, a returned and a void one do not count.
  a := b;
  perform pg_temp.bill(null, v_new, 500, 0, now(), 'returned');
  perform pg_temp.bill(null, v_new, 500, 100, now(), 'void');
  b := public.admin_business_summary(v_last);
  perform pg_temp.ok('only the ones that count', pg_temp.of_month(b, v_this, 'billed') = pg_temp.of_month(a, v_this, 'billed')
    and pg_temp.of_month(b, v_this, 'collected') = pg_temp.of_month(a, v_this, 'collected'));

  -- Shared among its files, and with its seller.
  perform pg_temp.ok('half for each area', pg_temp.of_list(a->'by_work', 'dtf_textil') >= 500 and pg_temp.of_list(a->'by_work', 'ploteo') >= 500);
  perform pg_temp.ok('its seller', pg_temp.of_list(a->'by_seller', v_seller::text) = 1000);

  -- When the cleanup deletes the order, the invoice still knows it.
  -- Today the guard of the last file also stops the cleanup, because it no longer finds the order; it is off only for this check.
  perform set_config('app.order_purge_authorized', 'on', true);
  execute (select format('alter table public.order_production_files disable trigger %I', tgname) from pg_trigger
    where tgrelid = 'public.order_production_files'::regclass and tgfoid = 'public._admin_prevent_last_file_delete'::regproc);
  delete from public.orders where id = v_order;
  perform pg_temp.ok('kept in the invoice', (select order_id is null and sold_by = v_seller and works @> array['dtf_textil', 'ploteo'] and cardinality(works) = 2
    from public.order_invoices where id = v_invoice));
  b := public.admin_business_summary(v_last);
  perform pg_temp.ok('the same numbers without the order', b->'by_work' = a->'by_work' and b->'by_seller' = a->'by_seller' and b->'months' = a->'months');

  -- Clientes: what they bought and owe, with and without their orders.
  select * into v_row from public.admin_list_client_accounts() where id = v_old;
  perform pg_temp.ok('account of a client', v_row.bought = 1000 and v_row.owed = 600 and v_row.orders = 1 and v_row.credits = 0 and v_row.last_order_at = v_before);
  select * into v_row from public.admin_list_client_accounts() where id = v_gone;
  perform pg_temp.ok('a client without orders', v_row.bought = 0 and v_row.owed = 0 and v_row.orders = 0 and v_row.last_order_at is null);

  -- The ones who stopped ordering: three orders and more than 45 days.
  perform pg_temp.new_order(v_seller, v_gone, now() - make_interval(days => d)) from unnest(array[80, 70]) d;
  perform pg_temp.ok('two orders are not enough', not (public.admin_business_summary()->'gone') @> jsonb_build_array(jsonb_build_object('id', v_gone)));
  perform pg_temp.new_order(v_seller, v_gone, now() - interval '50 days');
  perform pg_temp.ok('stopped ordering', (public.admin_business_summary()->'gone') @> jsonb_build_array(jsonb_build_object('id', v_gone, 'orders', 3, 'days', 50)));
  perform pg_temp.new_order(v_seller, v_gone);
  perform pg_temp.ok('came back', not (public.admin_business_summary()->'gone') @> jsonb_build_array(jsonb_build_object('id', v_gone)));

  -- Equipo and Taller.
  perform pg_temp.ok('what a seller sold', (select value = 1000 from public.admin_list_team_work() where person_id = v_seller and kind = 'sold' and month = v_last));
  insert into public.order_production_files(order_id, url, production_area_code, material_names, termination_name)
  values (v_other, 'https://example.invalid/c', 'digital', array['Papel de prueba'], 'Laminado de prueba');
  perform pg_temp.ok('use of a material', (select orders = 1 from public.admin_list_workshop_use() where kind = 'material' and name = 'Papel de prueba'));
  -- An order is designed when it leaves Diseño for good, not when it has a file.
  v_order2 := pg_temp.new_order(v_seller, v_new);
  update private.order_history set designer_id = v_designer where order_id = v_order2;
  delete from private.order_history_stages where order_id = v_order2;
  insert into private.order_history_stages(order_id, stage, entered_at) values (v_order2, 'in_Design', now() - interval '1 hour');
  perform pg_temp.ok('still in Diseño', not exists (select 1 from public.admin_list_team_work() where person_id = v_designer));
  update private.order_history_stages set left_at = now() where order_id = v_order2;
  perform pg_temp.ok('designed', (select value = 1 from public.admin_list_team_work() where person_id = v_designer and kind = 'designed' and month = v_this));

  insert into public.order_production_files(order_id, url, production_area_code, material_names)
  values (v_order2, 'https://example.invalid/d', 'digital', array['PAPEL de prueba ']);
  perform pg_temp.ok('the same material with other capitals', (select count(*) = 1 and sum(orders) = 2 from public.admin_list_workshop_use() where kind = 'material' and lower(name) = 'papel de prueba'));
  perform pg_temp.ok('use of a finish', (select orders = 1 from public.admin_list_workshop_use() where kind = 'termination' and name = 'Laminado de prueba'));

  perform public.admin_set_business_goal(v_this, null);
  perform pg_temp.ok('goal removed', pg_temp.of_month(public.admin_business_summary(), v_this, 'goal') = 0);
  set local role authenticated;
  perform pg_temp.ok('nobody reads the table of goals', pg_temp.refused('select 1 from public.business_goals'));
  reset role;
  raise notice 'admin business summary: all checks passed';
end $$;
rollback;

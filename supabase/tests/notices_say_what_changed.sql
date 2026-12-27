-- The notices and the history say what changed (migration 20261227030000), against a real database. It creates its own people and
-- orders and ends with a rollback: nothing is saved. Run it in staging or in a local copy, NEVER in production. Ends with
-- "notices: all checks passed"; the first check that fails stops it with its name.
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

do $$
declare
  seller uuid := pg_temp.person('seller'); designer uuid := pg_temp.person('designer'); cashier uuid := pg_temp.person('quote');
  k uuid := gen_random_uuid(); v_client uuid; v_line jsonb;
begin
  -- What it says
  perform pg_temp.ok('a day, before and after', private.describe_order_changes('{"delivery_date":"2026-12-30"}', '{"delivery_date":"2026-12-29"}') = 'Entrega: 30 dic → 29 dic');
  perform pg_temp.ok('a first value', private.describe_order_changes('{"delivery_date":null}', '{"delivery_date":"2026-01-05"}') = 'Entrega: 5 ene');
  perform pg_temp.ok('a value taken away', private.describe_order_changes('{"material":"Lona"}', '{"material":" "}') = 'Material: Lona → sin definir');
  perform pg_temp.ok('the priority', private.describe_order_changes('{"order_type":"orden normal"}', '{"order_type":"orden 911"}') = 'Prioridad: Normal → 911');
  perform pg_temp.ok('long texts only by their name', private.describe_order_changes('{"description":"a","preview_image":"x"}', '{"description":"b","preview_image":"y"}') = 'Descripción del trabajo. Voucher');
  perform pg_temp.ok('nothing of what was written', private.describe_order_changes('{"status":"in_Design","material":""}', '{"status":"in_Quote","material":null}') is null);

  set local session_replication_role = replica;
  insert into public.clients(id, name, phone) values (gen_random_uuid(), 'Cliente de prueba', '8095550100') returning id into v_client;
  insert into public.orders(id, client_id, client_name, client_contact, material, order_type, status, payment_status, created_by, seller_id, designer_id, delivery_date, description, tracking_token)
  values (k, v_client, 'Cliente de prueba', '8095550100', '', 'orden normal', 'in_Quote', 'Pending_Payment', seller, seller, designer, '2026-12-30', 'Banner', gen_random_uuid());
  set local session_replication_role = origin;
  perform set_config('app.neonprint_order_command', 'on', true);

  -- Caja takes the order while collecting: nobody is told about their own step.
  perform set_config('request.jwt.claims', json_build_object('sub', cashier, 'role', 'authenticated')::text, true);
  update public.orders set quote_id = cashier where id = k;
  perform pg_temp.ok('who takes an order is not told that it arrived', pg_temp.said(cashier, k) is null);

  -- Ventas changes the day.
  perform set_config('request.jwt.claims', json_build_object('sub', seller, 'role', 'authenticated')::text, true);
  update public.orders set delivery_date = '2026-12-29' where id = k;
  perform pg_temp.ok('Diseño reads what changed', pg_temp.said(designer, k) = 'Ventas cambió la orden | Orden de Cliente de prueba. Entrega: 30 dic → 29 dic.');
  perform pg_temp.ok('and so does Caja', pg_temp.said(cashier, k) = 'Ventas cambió la orden | Orden de Cliente de prueba. Entrega: 30 dic → 29 dic.');

  -- The history
  update public.orders set status = 'cancelled', cancellation_reason = 'El cliente cambió de idea' where id = k;
  -- Both were written in the same instant here.
  select jsonb_agg(line order by line->>'action') into v_line from jsonb_array_elements(public.get_order_participation_timeline(k)) line where line->>'role' = 'edit';
  perform pg_temp.ok('the history tells the change', v_line->0->>'action' = 'Cambió la orden' and v_line->0->'metadata'->>'reason' = 'Entrega: 30 dic → 29 dic' and v_line->0->>'user_id' = seller::text);
  perform pg_temp.ok('and the cancellation with its reason', v_line->1->>'action' = 'Orden cancelada' and v_line->1->'metadata'->>'reason' = 'El cliente cambió de idea');
  perform pg_temp.ok('and nothing else', jsonb_array_length(v_line) = 2);
end $$;

select 'notices: all checks passed' as result;
rollback;

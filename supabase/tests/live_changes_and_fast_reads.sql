-- Who is told that an order changed, and what Producción can see (ADR 0016), against a real database. It creates its own people and
-- orders and ends with a rollback: nothing is saved. Run it in staging or in a local copy, NEVER in production. Ends with
-- "live changes: all checks passed"; the first check that fails stops it with its name.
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
-- How many messages have been sent to somebody since the last time it was asked.
create temp table heard(topic text primary key, times bigint);
create function pg_temp.news(p_user uuid) returns bigint language plpgsql as $$
declare v_now bigint := (select count(*) from realtime.messages where topic = 'orders:user:' || p_user); v_before bigint;
begin
  select times into v_before from heard where topic = p_user::text;
  insert into heard values (p_user::text, v_now) on conflict (topic) do update set times = v_now;
  return v_now - coalesce(v_before, 0);
end $$;
create function pg_temp.sees(p_user uuid, p_order uuid) returns text language plpgsql as $$
declare v_result text;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select concat_ws(' ', (select count(*) from public.orders where id = p_order), (select count(*) from public.order_files where order_id = p_order),
    (select count(*) from public.order_production_files where order_id = p_order), public.producer_can_access_order(p_order)) into v_result;
  reset role;
  return v_result;
end $$;

do $$
declare
  semi uuid := pg_temp.person('semi_admin'); seller uuid := pg_temp.person('designer'); other uuid := pg_temp.person('designer');
  dtf uuid := pg_temp.person('dtf_producer'); dtf2 uuid := pg_temp.person('dtf_producer');
  k uuid := gen_random_uuid(); v_file uuid; v_made uuid;
begin
  set local session_replication_role = replica;
  insert into public.orders(id, client_name, material, order_type, status, payment_status, created_by, seller_id, tracking_token)
  values (k, 'Cliente de prueba', '', 'orden normal', 'in_Production', 'pagado', seller, seller, gen_random_uuid());
  set local session_replication_role = origin;

  insert into public.order_files(order_id, provider, bucket, object_key, original_filename, content_type, size_bytes, category, status, uploaded_by)
  values (k, 'r2', 'files', 'orders/' || k || '/uno.png', 'uno.png', 'image/png', 1000, 'design', 'uploaded', seller) returning id into v_file;
  perform pg_temp.ok('a new file reaches the seller', pg_temp.news(seller) > 0);
  perform pg_temp.ok('and Semi-administración', pg_temp.news(semi) > 0);
  perform pg_temp.ok('and nobody else', pg_temp.news(other) = 0 and pg_temp.news(dtf) = 0);

  set local session_replication_role = replica;
  insert into public.order_production_files(order_id, url, filename, production_area_code, assigned_to, order_file_id)
  select k, 'r2://files/orders/' || k || '/uno.png', 'uno.png', area.code, dtf, v_file from public.production_areas area where area.producer_role = 'dtf_producer' returning id into v_made;
  set local session_replication_role = origin;
  perform pg_temp.ok('whoever has a file sees its order', pg_temp.sees(dtf, k) = '1 1 1 t');
  perform pg_temp.ok('and a colleague does not', pg_temp.sees(dtf2, k) = '0 0 0 f');
  perform pg_temp.ok('an order that does not exist', public.producer_can_access_order(null) is false);

  perform pg_temp.news(dtf); perform pg_temp.news(dtf2);
  set local session_replication_role = replica;
  alter table public.order_production_files enable always trigger trg_broadcast_production_file_realtime_change;
  update public.order_production_files set assigned_to = dtf2 where id = v_made;
  set local session_replication_role = origin;
  perform pg_temp.ok('a file that is handed over reaches both', pg_temp.news(dtf) > 0 and pg_temp.news(dtf2) > 0);
  perform pg_temp.ok('and changes who sees it', pg_temp.sees(dtf, k) = '0 0 0 f' and pg_temp.sees(dtf2, k) = '1 1 1 t');

  -- What is only of one person (20261227020000): it is told to them, and to nobody else.
  perform pg_temp.news(seller); perform pg_temp.news(other); perform pg_temp.news(semi);
  insert into public.notifications(user_id, type, title, message) values (seller, 'info', 'Prueba', 'Prueba');
  perform pg_temp.ok('a notification reaches its owner once', pg_temp.news(seller) = 1);
  perform pg_temp.ok('and nobody else', pg_temp.news(other) = 0 and pg_temp.news(semi) = 0);
  insert into public.order_return_handoffs(order_id, cashier_id, recipient_id, recipient_role, return_reason) values (k, other, seller, 'seller', 'Prueba');
  perform pg_temp.ok('a return reaches both sides', pg_temp.news(seller) = 1 and pg_temp.news(other) = 1);
  update public.profiles set name = name where id = other;
  perform pg_temp.ok('a profile that does not change says nothing', pg_temp.news(other) = 0);

  update public.profiles set employment_status = false where id = dtf2;
  perform pg_temp.ok('a profile that changes reaches its owner', pg_temp.news(dtf2) > 0);
  perform pg_temp.ok('who no longer works here sees nothing', pg_temp.sees(dtf2, k) = '0 0 0 f');
end $$;

select 'live changes: all checks passed' as result;
rollback;

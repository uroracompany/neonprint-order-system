-- What the client asked for and the priority of an order that already exists (ADR 0018), against a real database. It creates its own
-- people and orders and ends with a rollback: nothing is saved. Run it in staging or in a local copy, NEVER in production. Ends with
-- "client request: all checks passed"; the first check that fails stops it with its name.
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
create function pg_temp.photo(p_order uuid, p_category text, p_by uuid) returns uuid language sql as $$
  insert into public.order_files(order_id, provider, bucket, object_key, original_filename, content_type, size_bytes, category, status, uploaded_by, payment_image_verified_at)
  values (p_order, 'supabase', 'payment-invoice', 'orders/' || p_order || '/payment-' || gen_random_uuid() || '.jpg', 'whatsapp.jpg', 'image/jpeg', 1000, p_category, 'uploaded', p_by, now())
  returning id
$$;

do $$
declare
  admin uuid := pg_temp.person('admin'); seller uuid := pg_temp.person('designer'); stranger uuid := pg_temp.person('designer');
  designer uuid := pg_temp.person('designer'); producer uuid := pg_temp.person('dtf_producer'); cashier uuid := pg_temp.person('quote');
  o uuid := gen_random_uuid(); foreign_order uuid := gen_random_uuid(); photo uuid; wrong uuid; first uuid; second uuid; k uuid; n bigint; list jsonb;
begin
  set local session_replication_role = replica;
  foreach k in array array[o, foreign_order] loop
    insert into public.orders(id, client_name, material, order_type, order_design_type, status, payment_status, invoice_assignment_mode, created_by, seller_id, designer_id, tracking_token)
    values (k, 'Cliente de prueba', '', 'orden normal', 'INTERNAL_DESING', 'Pending', 'Pending_Payment', 'cashier', seller, seller, designer, gen_random_uuid());
  end loop;
  photo := pg_temp.photo(o, 'payment', seller); wrong := pg_temp.photo(foreign_order, 'payment', seller);
  set local session_replication_role = origin;

  perform pg_temp.be(seller);
  first := public.add_order_request(o, '  Banner de 3 x 5 pies  ', array[photo]);
  perform pg_temp.ok('nobody hears before Diseño has it', not pg_temp.heard(designer, o, '%'));
  set local session_replication_role = replica;
  update public.orders set status = 'in_Design' where id = o;
  set local session_replication_role = origin;
  second := public.add_order_request(o, 'Ahora de 4 x 6 pies');
  perform pg_temp.ok('Diseño hears of the change', pg_temp.heard(designer, o, 'Nuevo pedido del cliente | Orden de Cliente de prueba. Ahora de 4 x 6 pies'));
  perform pg_temp.refuses('something has to be written', format('select public.add_order_request(%L, %L)', o, '  '), 'Escribe lo que pidió');
  perform pg_temp.refuses('a photo of another order', format('select public.add_order_request(%L, %L, array[%L]::uuid[])', o, 'x', wrong), 'no pertenece a esta orden');

  list := public.list_order_requests(o);
  perform pg_temp.ok('the last one first, with its author', jsonb_array_length(list) = 2 and list -> 0 ->> 'body' = 'Ahora de 4 x 6 pies'
    and list -> 1 ->> 'body' = 'Banner de 3 x 5 pies' and list -> 1 ->> 'author_name' = 'designer de prueba');
  perform pg_temp.ok('and its photo', list -> 1 -> 'files' -> 0 ->> 'name' = 'whatsapp.jpg' and list -> 1 -> 'files' -> 0 ->> 'reference' like 'supabase://payment-invoice/orders/%');
  perform pg_temp.ok('its author can take it away', (list -> 0 ->> 'can_remove')::boolean);
  foreach k in array array[designer, admin] loop
    perform pg_temp.be(k);
    perform pg_temp.ok('Diseño and Administración read it', jsonb_array_length(public.list_order_requests(o)) = 2
      and (public.list_order_requests(o) -> 0 ->> 'can_remove')::boolean = (k = admin));
  end loop;
  foreach k in array array[stranger, producer, cashier] loop
    perform pg_temp.be(k);
    perform pg_temp.ok('nobody else does', public.list_order_requests(o) = '[]'::jsonb);
    perform pg_temp.refuses('nor writes', format('select public.add_order_request(%L, %L)', o, 'x'), 'Solo quien atiende');
    perform pg_temp.refuses('nor takes away', format('select public.remove_order_request(%L)', first), 'Solo quien lo escribió');
    perform pg_temp.refuses('nor marks it 911', format('select public.set_order_priority(%L, true)', o), 'Solo quien atiende');
  end loop;
  perform pg_temp.be(designer);
  -- The designer who has the order attends the client too (ADR 0022).
  k := public.add_order_request(o, 'Lo quiere mate');
  perform public.remove_order_request(k);
  set local role authenticated;
  begin select count(*) into n from public.order_requests; n := -1; exception when insufficient_privilege then n := 0; end;
  reset role;
  perform pg_temp.ok('the table cannot be read directly', n = 0);
  perform pg_temp.be(seller);
  perform public.remove_order_request(second);
  perform pg_temp.ok('taken away, not erased', jsonb_array_length(public.list_order_requests(o)) = 1 and exists (select 1 from public.order_requests where id = second and removed_at is not null));

  -- 911
  perform pg_temp.ok('911', (public.set_order_priority(o, true)).order_type = 'orden 911');
  perform pg_temp.ok('Diseño hears it', pg_temp.heard(designer, o, 'Ahora es 911 | La orden de Cliente de prueba es urgente: va primero.'));
  select count(*) into n from public.notifications where order_id = o;
  perform public.set_order_priority(o, true);
  perform pg_temp.ok('twice is once', (select count(*) = n from public.notifications where order_id = o));
  perform pg_temp.ok('and back', (public.set_order_priority(o, false)).order_type = 'orden normal');
  perform pg_temp.ok('it stays in the history', exists (select 1 from public.order_events where order_id = o and actor_id = seller and changes::text like '%911%'));
  set local session_replication_role = replica;
  update public.orders set status = 'in_Delivered' where id = o;
  set local session_replication_role = origin;
  perform pg_temp.refuses('a delivered one stays', format('select public.set_order_priority(%L, true)', o), 'ya está cerrada');
  perform pg_temp.refuses('and takes no more words', format('select public.add_order_request(%L, %L)', o, 'x'), 'ya está cerrada');
end $$;

select 'client request: all checks passed' as result;
rollback;

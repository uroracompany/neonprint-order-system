-- Behaviour of who hands an order over, the notice to Entrega and the work of a Semi-Administrador (ADR 0011) against a real
-- database. It creates its own people and orders and ends with a rollback: nothing is saved. Run it in staging or in a local
-- copy, NEVER in production. Ends with "order handover: all checks passed"; the first check that fails stops it with its name.
begin;

create function pg_temp.be(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  perform set_config('app.neonprint_order_command', '', true);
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
-- An order that is already in Entrega, unless another status is asked for.
create function pg_temp.new_order(p_by uuid, p_designer uuid, p_delivery uuid, p_payment text default 'credito', p_status text default 'in_Completed')
returns uuid language plpgsql as $$
declare v_id uuid;
begin
  -- Only Administración and Caja can start an order on credit.
  perform pg_temp.be((select id from public.profiles where role = 'admin' and coalesce(employment_status, true) and deleted_at is null limit 1));
  insert into public.orders(client_id, client_name, material, status, payment_status, order_type, order_design_type, invoice_assignment_mode,
    created_by, designer_id, delivery_id, description, preview_image, invoice_number)
  select c.id, c.name, '', p_status, p_payment, 'orden normal', 'INTERNAL_DESING', 'cashier', p_by, p_designer, p_delivery, 'Prueba',
    'https://example.invalid/v.png', case when p_payment = 'Pending_Payment' then '' else 'PRUEBA-' || left(gen_random_uuid()::text, 8) end
  from public.clients c where c.deleted_at is null limit 1 returning id into v_id;
  return v_id;
end $$;
-- Tries to hand the order over; 'ok' or the message it was refused with.
create function pg_temp.deliver(p_user uuid, p_order uuid, p_receiver text default null, p_comment text default null, p_other text default null, p_version timestamptz default null)
returns text language plpgsql as $$
declare v_version timestamptz;
begin
  select coalesce(p_version, updated_at) into v_version from public.orders where id = p_order;
  perform pg_temp.be(p_user);
  begin
    perform public.deliver_order(p_order, v_version, p_receiver, p_comment, p_other);
  exception when others then return sqlerrm; end;
  return 'ok';
end $$;
create function pg_temp.notices(p_user uuid, p_order uuid, p_kind text) returns bigint language sql as $$
  select count(*) from public.notifications n where n.user_id = p_user and n.order_id = p_order and n.metadata->>'event_kind' = p_kind and n.deleted_at is null $$;
create function pg_temp.reads(p_user uuid, p_order uuid) returns bigint language plpgsql as $$
declare n bigint;
begin
  perform pg_temp.be(p_user);
  set local role authenticated;
  select count(*) into n from public.delivery_confirmations where order_id = p_order;
  reset role;
  return n;
end $$;

do $$
declare
  admin uuid := pg_temp.person('admin', 'Admin'); seller uuid := pg_temp.person('designer', 'Venta'); designer uuid := pg_temp.person('designer', 'Mónica Prueba'); other_designer uuid := pg_temp.person('designer', 'Otra');
  semi uuid := pg_temp.person('semi_admin', 'Semi'); semi2 uuid := pg_temp.person('semi_admin', 'Semi dos'); quote uuid := pg_temp.person('quote', 'Caja');
  delivery uuid := pg_temp.person('delivery', 'Entrega Prueba'); delivery2 uuid := pg_temp.person('delivery', 'Entrega dos');
  o uuid; c public.delivery_confirmations; v_version timestamptz; v_text text;
begin
  -- The designer hands over their own order
  o := pg_temp.new_order(seller, designer, delivery);
  perform pg_temp.ok('Control de caja does not deliver', pg_temp.deliver(quote, o) like '%No puedes entregar%');
  perform pg_temp.ok('nor another designer', pg_temp.deliver(other_designer, o) like '%no es tuya%');
  perform pg_temp.ok('nor another Entrega', pg_temp.deliver(delivery2, o) like '%no es tuya%');
  perform pg_temp.ok('nor a Semi-Administrador that has nothing to do with it', pg_temp.deliver(semi, o) like '%no es tuya%');
  perform pg_temp.ok('an old copy is refused', pg_temp.deliver(designer, o, p_version => now() - interval '1 day') like '%ORDER_STALE%');
  perform pg_temp.ok('a designer does not sign for another', pg_temp.deliver(designer, o, p_other => 'Pedro') like '%a nombre de quien%');
  perform pg_temp.ok('a very long comment is refused', pg_temp.deliver(designer, o, null, repeat('a', 501)) like '%demasiado largo%');
  v_text := pg_temp.deliver(designer, o, '  Su hermano Luis ', ' Todo bien ');
  perform pg_temp.ok('the designer delivers: ' || v_text, v_text = 'ok');
  select * into c from public.delivery_confirmations where order_id = o;
  perform pg_temp.ok('with their name and who received it', c.executor_type = 'designer' and c.executor_name = 'Mónica Prueba' and c.confirmed_by = designer
    and c.assigned_delivery_id = delivery and c.receiver_type = 'other_person' and c.receiver_name = 'Su hermano Luis' and c.delivery_comment = 'Todo bien');
  perform pg_temp.ok('the order is delivered', (select status = 'in_Delivered' and delivered_at is not null from public.orders where id = o));
  perform pg_temp.ok('Entrega gets the notice', pg_temp.notices(delivery, o, 'order_delivered_by_other') = 1);
  perform pg_temp.ok('nobody delivers it twice', pg_temp.deliver(delivery, o) like '%ya fue entregada%');
  perform pg_temp.ok('the people of the order read it', pg_temp.reads(seller, o) = 1 and pg_temp.reads(designer, o) = 1 and pg_temp.reads(delivery, o) = 1 and pg_temp.reads(semi, o) = 1);
  perform pg_temp.ok('nobody else does', pg_temp.reads(other_designer, o) = 0 and pg_temp.reads(delivery2, o) = 0 and pg_temp.reads(quote, o) = 0);
  perform pg_temp.be(designer); perform pg_temp.ok('Enterado is of Entrega', not public.acknowledge_order_handover(o));
  perform pg_temp.be(delivery); perform pg_temp.ok('Entrega says Enterado', public.acknowledge_order_handover(o));
  perform pg_temp.ok('only once', not public.acknowledge_order_handover(o));

  -- Undone and handed over again, by Entrega
  select updated_at into v_version from public.orders where id = o;
  perform public.delivery_revert_order_to_completed(o, v_version);
  perform pg_temp.ok('Entrega delivers for another person', pg_temp.deliver(delivery, o, p_other => 'Chofer Juan') = 'ok');
  select * into c from public.delivery_confirmations where order_id = o;
  perform pg_temp.ok('with the name they wrote', c.executor_type = 'other_person' and c.executor_name = 'Chofer Juan' and c.receiver_type = 'client' and c.receiver_name is null
    and c.delivery_comment is null and c.acknowledged_at is null);
  perform pg_temp.ok('without a notice to themselves', pg_temp.notices(delivery, o, 'order_delivered_by_other') = 1);
  perform pg_temp.ok('and the designer, who attends the client', pg_temp.notices(designer, o, 'order_delivered_to_seller') = 1);

  -- When it can be handed over
  o := pg_temp.new_order(semi, designer, delivery, 'parcial');
  perform pg_temp.ok('not with a partial payment', pg_temp.deliver(delivery, o) like '%pagada por completo%');
  o := pg_temp.new_order(semi, designer, delivery, 'Pending_Payment', 'in_Quote');
  perform pg_temp.ok('not before Entrega', pg_temp.deliver(designer, o) like '%no llega a Entrega%');
  o := pg_temp.new_order(semi, designer, delivery);
  perform pg_temp.ok('the Semi-Administrador delivers the one they created', pg_temp.deliver(semi, o) = 'ok');
  perform pg_temp.ok('as Semi-Administrador', (select executor_type = 'semi_admin' and executor_name = 'Semi' from public.delivery_confirmations where order_id = o));
  o := pg_temp.new_order(seller, designer, delivery);
  perform pg_temp.be(semi2); select updated_at into v_version from public.orders where id = o;
  perform public.semi_admin_assign_stage_responsibility(o, 'delivery', semi2, v_version, null, 'Entrega está fuera hoy');
  perform pg_temp.ok('or the one whose Entrega they took', pg_temp.deliver(semi2, o) = 'ok');

  -- The Diseño of a Semi-Administrador
  o := pg_temp.new_order(semi, semi, delivery, 'Pending_Payment', 'in_Design');
  perform set_config('app.neonprint_order_command', 'on', true);
  update public.orders set preview_image = null where id = o;
  perform pg_temp.be(semi); select updated_at into v_version from public.orders where id = o;
  perform public.designer_update_full_order(o, v_version, (select jsonb_build_object('client_id', client_id, 'description', 'Banner') from public.orders where id = o), '[]', '[]');
  perform pg_temp.ok('writes the work of the order they design', (select description = 'Banner' from public.orders where id = o));
  perform pg_temp.be(semi2); select updated_at into v_version from public.orders where id = o;
  begin
    perform public.designer_update_full_order(o, v_version, '{"description":"X"}', '[]', '[]');
    v_text := 'ok';
  exception when others then v_text := sqlerrm; end;
  perform pg_temp.ok('and nobody else', v_text like '%no está disponible%');
  -- And nothing of Control de caja, whoever asks for it
  perform pg_temp.be(admin); perform set_config('app.neonprint_order_command', 'on', true);
  update public.orders set status = 'in_Quote' where id = o;
  perform pg_temp.be(semi); select updated_at into v_version from public.orders where id = o;
  foreach v_text in array array['route_production', 'register_payment', 'mark_credit', 'send_to_quote', 'return_to_quote', 'approve', null] loop
    begin
      perform public.semi_admin_execute_order_command(o, v_text, '{}', v_version);
      raise exception 'FAILED: a Semi-Administrador did %', v_text;
    exception when others then
      if sqlerrm not like 'Un Semi-Administrador no puede hacer esto.' then raise; end if;
    end;
  end loop;
  begin
    perform public.semi_admin_execute_order_command(o, 'stage_responsibility', jsonb_build_object('stage', 'quote', 'target_user_id', semi), v_version);
    v_text := 'ok';
  exception when others then v_text := sqlerrm; end;
  perform pg_temp.ok('they do not take it', v_text = 'Un Semi-Administrador no puede hacer esto.');
  o := pg_temp.new_order(semi, null, null, 'Pending_Payment', 'Pending');
  perform set_config('app.neonprint_order_command', 'on', true);
  update public.orders set return_reason = 'Falta la medida' where id = o;
  perform pg_temp.be(semi); select updated_at into v_version from public.orders where id = o;
  perform public.semi_admin_execute_order_command(o, 'send_to_designer', jsonb_build_object('target_user_id', designer), v_version);
  perform pg_temp.ok('one that came back is sent again without its reason', (select status = 'in_Design' and designer_id = designer and return_reason is null from public.orders where id = o));
  raise notice 'order handover: all checks passed';
end $$;
rollback;

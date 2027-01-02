-- What Administración does with one order, against a real database: each command has to work in a connection that was already used
-- and nobody can change an order without one. It creates its own people and order and ends with a rollback: nothing is saved. Run it
-- in staging or in a local copy, NEVER in production. Ends with "admin order commands: all checks passed".
begin;

create function pg_temp.person(p_role text, p_name text) returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users(id, email) values (v_id, v_id || '@example.invalid');
  insert into public.profiles(id, name, role) values (v_id, p_name, p_role) on conflict (id) do update set name = excluded.name, role = excluded.role;
  return v_id;
end $$;
-- A connection that was already used keeps the settings of the commands empty.
create function pg_temp.forget_command() returns void language sql as $$
  select set_config('app.neonprint_order_command', '', true), set_config('app.admin_intervention_context', '', true);
$$;
create function pg_temp.run(p_order uuid, p_action text, p_payload jsonb, p_column text, p_expected text) returns void language plpgsql as $$
declare v_value text;
begin
  perform pg_temp.forget_command();
  perform public.admin_execute_order_command(p_order, p_action, p_payload, 'workflow_correction', 'Prueba de la base de datos',
    (select updated_at from public.orders where id = p_order), gen_random_uuid()::text);
  execute format('select %I::text from public.orders where id = $1', p_column) into v_value using p_order;
  if v_value is distinct from p_expected then raise exception 'FAILED: % left % in %', p_action, v_value, p_column; end if;
end $$;

do $$
declare
  v_admin uuid := pg_temp.person('admin', 'Rosa Prueba');
  v_seller uuid := pg_temp.person('designer', 'Carla Prueba');
  v_designer uuid := pg_temp.person('designer', 'Mónica Prueba');
  v_client uuid;
  v_order uuid;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  insert into public.clients(name, phone, created_by) values ('Cliente Prueba', '8095559917', v_admin) returning id into v_client;
  insert into public.orders(client_id, client_name, material, status, payment_status, created_by, seller_id, order_design_type, order_type, invoice_assignment_mode)
  values (v_client, 'Cliente Prueba', '', 'Pending', 'Pending_Payment', v_seller, v_seller, 'INTERNAL_DESING', 'orden normal', 'cashier') returning id into v_order;

  perform pg_temp.run(v_order, 'block_order', jsonb_build_object('owner_id', v_admin, 'expected_resolution_at', '2026-12-29'), 'operational_status', 'blocked');
  perform pg_temp.run(v_order, 'resume_order', '{}', 'operational_status', 'active');
  perform pg_temp.run(v_order, 'set_priority', '{"order_type":"orden 911"}', 'order_type', 'orden 911');
  perform pg_temp.run(v_order, 'route_design', jsonb_build_object('target_user_id', v_designer), 'status', 'in_Design');
  perform pg_temp.run(v_order, 'set_designer_assignee', jsonb_build_object('target_user_id', v_admin), 'designer_id', v_admin::text);
  perform pg_temp.run(v_order, 'cancel_order', '{}', 'status', 'cancelled');
  perform pg_temp.run(v_order, 'reopen_cancelled', '{}', 'status', 'in_Design');

  perform pg_temp.forget_command();
  begin
    update public.orders set status = 'in_Quote' where id = v_order;
    raise exception 'FAILED: an order was changed without a command';
  exception when others then
    if sqlerrm not like 'ORDER_PROTECTED_UPDATE%' then raise; end if;
  end;
end $$;

-- In a connection where nobody has used a command the setting is null, and it protects the same.
create function pg_temp.guard_source() returns text language sql as $$ select prosrc from pg_proc where oid = 'public.guard_orders_direct_update'::regproc $$;
do $$ begin if pg_temp.guard_source() not like '%coalesce(v_command in%' then raise exception 'FAILED: a new connection lets everything pass'; end if; end $$;

select 'admin order commands: all checks passed' as result;
rollback;

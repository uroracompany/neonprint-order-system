-- Behaviour of a file that was uploaded but never joined its order (20261228010000): its designer removes it at any stage.
-- It creates its own people and orders and ends with a rollback: nothing is saved. Run it in staging or in a local copy, NEVER in
-- production. Ends with "order file leftovers: all checks passed"; the first check that fails stops it with its name.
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
create function pg_temp.upload(p_order uuid, p_name text) returns uuid language sql as $$
  insert into public.order_files(order_id, provider, bucket, object_key, original_filename, content_type, size_bytes, category, status, uploaded_by)
  select p_order, 'r2', 'order-docs', 'orders/' || p_order || '/' || p_name, p_name, 'image/png', 1000, 'design', 'uploaded', o.designer_id
  from public.orders o where o.id = p_order returning id;
$$;
create function pg_temp.is_removed(p_file uuid) returns boolean language sql as $$ select deleted_at is not null from public.order_files where id = p_file $$;

do $$
declare
  designer uuid := pg_temp.person('designer'); other uuid := pg_temp.person('designer'); dtf uuid := pg_temp.person('dtf_producer');
  o uuid; used uuid; leftover uuid; late uuid;
begin
  perform set_config('app.neonprint_order_command', 'on', true);
  insert into public.orders(client_id, client_name, material, status, payment_status, order_type, order_design_type, created_by, designer_id, description, preview_image, invoice_number)
  select c.id, c.name, '', 'in_Production', 'parcial', 'orden normal', 'INTERNAL_DESING', designer, designer, 'Prueba', 'https://example.invalid/v.png', 'PRUEBA-' || left(gen_random_uuid()::text, 8)
  from public.clients c where c.deleted_at is null limit 1 returning id into o;
  used := pg_temp.upload(o, 'usado.png'); leftover := pg_temp.upload(o, 'sobra.png'); late := pg_temp.upload(o, 'tarde.png');
  insert into public.order_production_files(order_id, order_file_id, url, filename, public_label, production_area_code, assigned_to, design_asset_role, status)
  values (o, used, 'r2://order-docs/orders/' || o || '/usado.png', 'usado.png', 'Camisa', 'dtf', dtf, 'internal_deliverable', 'pending');

  perform pg_temp.be(other);
  perform pg_temp.refuses('only its designer', format('select public.designer_remove_unattached_order_file(%L, %L)', o, leftover), 'no está disponible');
  perform pg_temp.be(designer);
  perform pg_temp.refuses('not a file that the order uses', format('select public.designer_remove_unattached_order_file(%L, %L)', o, used), 'ya está asociado');
  perform public.designer_remove_unattached_order_file(o, leftover);
  perform pg_temp.ok('removed in Producción', pg_temp.is_removed(leftover) and not pg_temp.is_removed(used) and not pg_temp.is_removed(late));

  perform set_config('app.neonprint_order_command', 'on', true);
  update public.orders set is_archived_designer = true where id = o;
  perform pg_temp.be(designer);
  perform pg_temp.refuses('not in an archived order', format('select public.designer_remove_unattached_order_file(%L, %L)', o, late), 'no está disponible');
  raise notice 'order file leftovers: all checks passed';
end $$;
rollback;

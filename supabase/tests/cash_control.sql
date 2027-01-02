-- Behaviour of Control de caja (ADR 0023) against a real database: an order leaves Diseño complete, one post registers and confirms it, and
-- it goes by itself to Producción. It makes its own people and orders and ends with a rollback: nothing is saved. Run it in staging or in
-- a local copy, NEVER in production. Ends with "cash control: all checks passed"; the first check that fails stops it with its name.
begin;

create function pg_temp.be(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  perform set_config('app.neonprint_order_command', '', true);
  perform set_config('app.neonprint_invoice_command', '', true);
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
  insert into public.profiles(id, name, role) values (v_id, 'Prueba ' || p_role, p_role)
    on conflict (id) do update set name = excluded.name, role = excluded.role;
  return v_id;
end $$;
-- An order that is being designed. Complete, it has its work order, a final file for each area and who makes it.
create function pg_temp.new_order(p_designer uuid, p_work jsonb default '{}') returns uuid language plpgsql as $$
declare v_id uuid; v_area record;
begin
  insert into public.orders(client_id, client_name, client_contact, material, status, payment_status, order_type, order_design_type,
    invoice_assignment_mode, created_by, designer_id, description, preview_image)
  select c.id, c.name, c.phone, '', 'in_Design', 'Pending_Payment', 'orden normal', 'INTERNAL_DESING', 'cashier', p_designer, p_designer,
    'Un banner de 3 x 5', case when p_work <> '{}' then 'https://example.invalid/v.png' end
  from public.clients c where c.deleted_at is null and nullif(btrim(c.phone), '') is not null limit 1 returning id into v_id;
  for v_area in select * from jsonb_each_text(p_work) loop perform pg_temp.add_file(v_id, v_area.key, v_area.value::uuid, p_designer); end loop;
  return v_id;
end $$;
create function pg_temp.add_file(p_order uuid, p_area text, p_person uuid, p_by uuid) returns uuid language plpgsql as $$
declare v_id uuid; v_upload public.order_files;
begin
  insert into public.order_files(order_id, provider, bucket, object_key, original_filename, category, status, uploaded_by)
  values (p_order, 'r2', 'order-docs', 'orders/' || p_order || '/' || gen_random_uuid() || '.pdf', 'a.pdf', 'design', 'uploaded', p_by) returning * into v_upload;
  insert into public.order_production_files(order_id, order_file_id, url, filename, public_label, production_area_code, print_type, design_asset_role)
  values (p_order, v_upload.id, 'r2://' || v_upload.bucket || '/' || v_upload.object_key, 'a.pdf', 'Banner', p_area, case p_area when 'dtf' then 'uv' when 'ploteo' then 'roland' end, 'internal_deliverable')
  returning id into v_id;
  perform set_config('app.neonprint_order_command', 'on', true);
  update public.orders set order_file_url = (coalesce(nullif(order_file_url, ''), '[]')::jsonb || to_jsonb('r2://' || v_upload.bucket || '/' || v_upload.object_key))::text
  where id = p_order and not coalesce(order_file_url, '') like '%' || v_upload.object_key || '%';
  perform set_config('app.neonprint_order_command', '', true);
  insert into public.order_production_assignments(order_id, production_area_code, assigned_to, assigned_by) values (p_order, p_area, p_person, p_by)
  on conflict (order_id, production_area_code) do update set assigned_to = excluded.assigned_to;
  return v_id;
end $$;
create function pg_temp.lines(p_price numeric, p_extra jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('items', jsonb_build_array(jsonb_build_object('description', 'Banner', 'quantity', 2, 'unit_price', p_price))) || p_extra $$;
create function pg_temp.told(p_user uuid, p_order uuid, p_title text) returns bigint language sql as $$
  select count(*) from public.notifications where user_id = p_user and order_id = p_order and title = p_title and deleted_at is null $$;
create function pg_temp.heard(p_user uuid, p_order uuid) returns bigint language sql as $$
  select count(*) from public.notifications where user_id = p_user and order_id = p_order and deleted_at is null $$;
create function pg_temp.stamp(p_order uuid) returns timestamptz language sql as $$ select updated_at from public.orders where id = p_order $$;
create function pg_temp.stage(p_order uuid) returns text language sql as $$ select status from public.orders where id = p_order $$;
create function pg_temp.describe(p_order uuid, p_description text) returns void language plpgsql as $$
begin
  perform set_config('app.neonprint_order_command', 'on', true);
  update public.orders set preview_image = 'https://example.invalid/v.png', description = p_description where id = p_order;
  perform set_config('app.neonprint_order_command', '', true);
end $$;
create function pg_temp.photo(p_order uuid, p_by uuid) returns uuid language sql as $$
  insert into public.order_files(order_id, provider, bucket, object_key, original_filename, category, status, uploaded_by, payment_image_verified_at)
  values (p_order, 'supabase', 'payment-invoice', 'orders/' || p_order || '/' || gen_random_uuid() || '.png', 'pago.png', 'payment', 'uploaded', p_by, now()) returning id $$;

do $$
declare
  admin uuid := (select id from public.profiles where role = 'admin' and coalesce(employment_status, true) and deleted_at is null limit 1);
  designer uuid := pg_temp.person('designer'); other uuid := pg_temp.person('designer');
  control uuid := pg_temp.person('quote'); second uuid := pg_temp.person('quote');
  ana uuid := pg_temp.person('digital_producer'); luis uuid := pg_temp.person('digital_producer'); pedro uuid := pg_temp.person('dtf_producer');
  rafa uuid := pg_temp.person('ploteo_producer'); semi uuid := pg_temp.person('semi_admin'); door uuid := pg_temp.person('delivery');
  o uuid; f uuid; i public.order_invoices; list jsonb; n bigint; r public.orders; person uuid;
begin
  -- Nobody else of the workshop: who replaces whom is decided here.
  update public.profiles set employment_status = false where role in ('digital_producer', 'dtf_producer', 'ploteo_producer') and id not in (ana, luis, pedro, rafa);
  update public.production_areas set leader_id = case code when 'ploteo' then rafa when 'digital' then ana end;

  -- It does not leave Diseño incomplete
  o := pg_temp.new_order(designer);
  perform pg_temp.be(designer);
  perform pg_temp.refuses('no work order and no file', format('select public.save_order_invoice(%L, %L, null, true)', o, pg_temp.lines(500)), 'Para enviar la orden falta el voucher, el archivo final.');
  i := public.save_order_invoice(o, pg_temp.lines(500));
  perform pg_temp.ok('a draft is saved with whatever there is', i.status = 'draft' and pg_temp.stage(o) = 'in_Design');
  perform pg_temp.describe(o, ' ');
  f := pg_temp.add_file(o, 'dtf', pedro, designer);
  update public.order_production_files set print_type = null where id = f;
  perform pg_temp.refuses('what was asked and the type of a file', format('select public.save_order_invoice(%L, %L, %s, true)', o, pg_temp.lines(500), i.version),
    'falta lo que pidió el cliente, el nombre, el área o el tipo de un archivo.');
  perform pg_temp.describe(o, 'Un banner');
  update public.order_production_files set print_type = 'uv' where id = f;
  delete from public.order_production_assignments where order_id = o;
  perform pg_temp.refuses('who makes it', format('select public.save_order_invoice(%L, %L, %s, true)', o, pg_temp.lines(500), i.version), 'falta quién lo produce.');
  insert into public.order_production_assignments(order_id, production_area_code, assigned_to, assigned_by) values (o, 'dtf', pedro, designer);
  perform pg_temp.refuses('a price', format('select public.save_order_invoice(%L, %L, %s, true)', o, pg_temp.lines(0), i.version), 'su precio');
  perform pg_temp.refuses('the photo of a payment by WhatsApp', format('select public.save_order_invoice(%L, %L, %s, true)', o, pg_temp.lines(500, '{"client_location":"whatsapp"}'), i.version), 'comprobante de pago');
  perform pg_temp.be(other);
  perform pg_temp.refuses('nor by another designer', format('select public.save_order_invoice(%L, %L, %s, true)', o, pg_temp.lines(500), i.version), 'no está disponible');
  perform pg_temp.be(designer);
  i := public.save_order_invoice(o, pg_temp.lines(500), i.version, true);
  perform pg_temp.ok('complete, everybody in Control hears it once', i.status = 'sent' and pg_temp.stage(o) = 'in_Quote'
    and pg_temp.told(control, o, 'Nueva orden por confirmar') = 1 and pg_temp.heard(control, o) = 1 and pg_temp.heard(second, o) = 1 and pg_temp.heard(semi, o) = 0);

  -- It has to stay complete, or be taken back
  perform pg_temp.refuses('the work of a sent order stays complete', format('select public.designer_mutate_order_file(%L, %L, %L, null, %L, null, null, null)', o, 'remove', f, (select url from public.order_production_files where id = f)), 'Tráela de vuelta');
  perform pg_temp.be(other);
  perform pg_temp.refuses('only its designer takes it back', format('select public.take_back_order_invoice(%L, %s)', i.id, i.version), 'Solo quien lleva');
  perform pg_temp.be(designer);
  i := public.take_back_order_invoice(i.id, i.version);
  perform pg_temp.ok('back in Diseño with its number', i.status = 'draft' and i.code is not null and pg_temp.stage(o) = 'in_Design');
  i := public.save_order_invoice(o, pg_temp.lines(500), i.version, true);

  -- Who confirms
  foreach person in array array[designer, semi, ana, door] loop
    perform pg_temp.be(person);
    perform pg_temp.refuses('does not register', format('select public.register_order_invoice(%L, %s, %L)', i.id, i.version, 'A-1'), 'Solo Control de caja');
    perform pg_temp.refuses('does not confirm', format('select public.collect_order_invoice(%L, %s, %L, null, %L, null, %L)', i.id, i.version, 'full', 'cash', 'A-1'), 'Solo Control de caja');
    perform pg_temp.refuses('does not open it', format('select public.take_invoice_review(%L, true)', i.id), 'Solo Control de caja');
    perform pg_temp.refuses('does not correct it', format('select public.correct_sent_invoice(%L, %s, %L, 0, %L)', i.id, i.version, pg_temp.lines(1)->'items', 'x'), 'Solo Control de caja');
    perform pg_temp.refuses('does not return it', format('select public.return_order_invoice(%L, %s, %L)', i.id, i.version, 'x'), 'Solo Control de caja');
    perform pg_temp.refuses('does not read the list', 'select public.list_order_invoices(null, null)', 'Solo Control de caja');
    perform pg_temp.refuses('does not read the count', 'select public.get_cash_count(current_date)', 'Solo Control de caja');
  end loop;

  -- It is opened by one, and the other one sees it
  perform pg_temp.be(control); perform public.take_invoice_review(i.id, true);
  perform pg_temp.be(second); perform public.take_invoice_review(i.id, true);
  list := public.list_order_invoices(null, i.id)->'invoices'->0;
  perform pg_temp.ok('the list says who has it, what was asked and its files', list->>'reviewing_by' = control::text and list->'order'->>'description' = 'Un banner'
    and list->'order'->'missing' = '[]' and list->'order'->'files'->0->>'area' = 'dtf' and list->'order'->'files'->0->>'person' is not null);

  -- First the code, then the payment
  perform pg_temp.be(control);
  perform pg_temp.refuses('no code', format('select public.register_order_invoice(%L, %s, %L)', i.id, i.version, ' '), 'Escribe el código');
  i := public.register_order_invoice(i.id, i.version, ' A-100 ');
  perform pg_temp.ok('registered, its payment is missing', i.status = 'sent' and i.billing_code = 'A-100' and i.reviewed_by = control and pg_temp.stage(o) = 'in_Quote');
  -- The price changes after that: nobody confirms it without seeing it
  i := public.correct_sent_invoice(i.id, i.version, pg_temp.lines(600)->'items', 0, 'El precio es de RD$ 600');
  perform pg_temp.ok('corrected, and its designer hears it', i.total = 1200 and i.reviewed_at is null and pg_temp.told(designer, o, 'Factura corregida') = 1);
  perform pg_temp.refuses('it changed after it was registered', format('select public.collect_order_invoice(%L, %s, %L, null, %L)', i.id, i.version, 'full', 'cash'), 'A-100');
  i := public.register_order_invoice(i.id, i.version, 'A-101');
  perform pg_temp.refuses('two at once', format('select public.collect_order_invoice(%L, %s, %L, null, %L)', i.id, i.version - 1, 'full', 'cash'), 'INVOICE_STALE');
  n := pg_temp.heard(designer, o);
  i := public.collect_order_invoice(i.id, i.version, 'full', null, 'cash');
  perform pg_temp.ok('confirmed, it goes by itself', i.status = 'paid' and i.billing_code = 'A-101' and pg_temp.stage(o) = 'in_Production'
    and (select status = 'in_production' and assigned_to = pedro from public.order_production_files where id = f));
  perform pg_temp.ok('its designer hears it once', pg_temp.told(designer, o, 'Pago confirmado: ya está en Producción') = 1 and pg_temp.heard(designer, o) = n + 1);
  perform pg_temp.ok('and who makes it', pg_temp.heard(pedro, o) = 1);
  perform pg_temp.refuses('a second click charges nothing', format('select public.collect_order_invoice(%L, %s, %L, null, %L)', i.id, i.version - 1, 'full', 'cash'), 'INVOICE_STALE');
  perform pg_temp.refuses('nor a second time', format('select public.collect_order_invoice(%L, %s, %L, null, %L)', i.id, i.version, 'full', 'cash'), 'ya');
  i := public.change_invoice_billing_code(i.id, i.version, 'A-102');
  perform pg_temp.ok('its code can still be corrected', i.billing_code = 'A-102');

  -- The invoice of the other system goes to its designer
  i := public.attach_official_invoice(i.id, pg_temp.photo(o, control));
  perform pg_temp.ok('the official invoice reaches the designer', i.official_file_id is not null and pg_temp.told(designer, o, 'Ya tienes la factura oficial') = 1);
  perform pg_temp.refuses('not the file of another order', format('select public.attach_official_invoice(%L, %L)', i.id, pg_temp.photo(pg_temp.new_order(designer), control)), 'no pertenece');

  -- Undone while nobody started
  perform pg_temp.refuses('it says why', format('select public.undo_invoice_confirmation(%L, %s, %L)', i.id, i.version, ' '), 'Escribe por qué');
  perform pg_temp.be(semi);
  perform pg_temp.refuses('a Semi-Administrador does not undo it', format('select public.undo_invoice_confirmation(%L, %s, %L)', i.id, i.version, 'x'), 'Solo Control de caja');
  perform pg_temp.be(control);
  i := public.undo_invoice_confirmation(i.id, i.version, 'La transferencia no entró');
  perform pg_temp.ok('back to be confirmed, with nothing received', i.status = 'sent' and i.paid = 0 and pg_temp.stage(o) = 'in_Quote'
    and (select payment_status = 'Pending_Payment' and production_authorized_at is null from public.orders where id = o)
    and (select sum(amount) = 0 and count(*) = 2 from public.order_invoice_payments where invoice_id = i.id)
    and (select status = 'pending' from public.order_production_files where id = f));
  perform pg_temp.ok('who was making it hears it', pg_temp.told(pedro, o, 'Se deshizo la confirmación de un pago') = 1);
  i := public.collect_order_invoice(i.id, i.version, 'full', null, 'transfer', 'REF-1');
  perform pg_temp.ok('and confirmed again', pg_temp.stage(o) = 'in_Production' and i.paid = i.total);
  perform pg_temp.be(pedro); perform public.start_production_file(f, true);
  perform pg_temp.be(control);
  perform pg_temp.refuses('once they started, only Administración', format('select public.undo_invoice_confirmation(%L, %s, %L)', i.id, i.version, 'x'), 'Ya empezaron');

  -- Two areas, a part of the payment, and its delivery waits for the rest
  o := pg_temp.new_order(designer, jsonb_build_object('digital', luis, 'dtf', pedro));
  perform pg_temp.be(designer);
  i := public.save_order_invoice(o, pg_temp.lines(500, jsonb_build_object('client_location', 'whatsapp', 'receipt_file_id', pg_temp.photo(o, designer))), null, true);
  perform pg_temp.be(second);
  i := public.collect_order_invoice(i.id, i.version, 'partial', 400, 'transfer', 'REF-2', 'A-200');
  perform pg_temp.ok('a part also goes, to both areas', i.status = 'partial' and pg_temp.stage(o) = 'in_Production' and pg_temp.heard(luis, o) = 1 and pg_temp.heard(pedro, o) = 1);
  perform pg_temp.be(control);
  i := public.collect_order_invoice(i.id, i.version, 'full', null, 'cash');
  perform pg_temp.ok('the rest is received by anybody of the post', i.status = 'paid' and (select payment_status = 'pagado' from public.orders where id = o));

  -- On credit
  o := pg_temp.new_order(designer, jsonb_build_object('digital', luis));
  perform pg_temp.be(designer);
  i := public.save_order_invoice(o, pg_temp.lines(500, '{"client_location":"whatsapp","payment_plan":"credit"}'), null, true);
  perform pg_temp.be(control);
  i := public.collect_order_invoice(i.id, i.version, 'credit', null, null, null, 'A-300');
  perform pg_temp.ok('on credit it goes too', i.status = 'credit' and pg_temp.stage(o) = 'in_Production' and exists (select 1 from public.accounts_receivable where order_id = o and status = 'open'));
  i := public.undo_invoice_confirmation(i.id, i.version, 'No tiene crédito');
  perform pg_temp.ok('undone, nobody owes it', not exists (select 1 from public.accounts_receivable where order_id = o and status = 'open'));

  -- Returned with its reason, and cancelled with its code already registered
  i := public.return_order_invoice(i.id, i.version, 'Falta la medida');
  perform pg_temp.ok('its designer reads why', i.status = 'returned' and pg_temp.stage(o) = 'in_Design'
    and exists (select 1 from public.notifications where user_id = designer and order_id = o and message like '%Falta la medida%'));
  perform pg_temp.be(designer); i := public.save_order_invoice(o, pg_temp.lines(700), i.version, true);
  perform pg_temp.ok('sent again, it says that it was registered', pg_temp.told(control, o, 'Cambió una orden ya registrada') = 1
    and exists (select 1 from public.notifications where user_id = control and order_id = o and message like '%A-300%'));
  perform pg_temp.refuses('cancelling says why', format('select public.designer_cancel_order(%L, %L, %L)', o, ' ', pg_temp.stamp(o)), 'Escribe por qué');
  perform public.designer_cancel_order(o, 'El cliente ya no lo quiere', pg_temp.stamp(o));
  perform pg_temp.ok('cancelled, and Control voids it in the other system', pg_temp.stage(o) = 'cancelled' and pg_temp.told(control, o, 'Factura anulada') = 1);

  -- Whoever had to make it left
  o := pg_temp.new_order(designer, jsonb_build_object('digital', luis));
  perform pg_temp.be(designer); i := public.save_order_invoice(o, pg_temp.lines(500), null, true);
  update public.profiles set employment_status = false where id = luis;
  perform pg_temp.be(control); i := public.collect_order_invoice(i.id, i.version, 'full', null, 'cash', null, 'A-400');
  perform pg_temp.ok('the leader of the area receives it', pg_temp.stage(o) = 'in_Production' and (select assigned_to = ana from public.order_production_files where order_id = o));
  update public.profiles set employment_status = true where id = luis;

  -- Nobody can make it: the payment is saved, and it goes when it can
  o := pg_temp.new_order(designer, jsonb_build_object('dtf', pedro));
  perform pg_temp.be(designer); i := public.save_order_invoice(o, pg_temp.lines(500), null, true);
  update public.profiles set employment_status = false where id = pedro;
  perform pg_temp.be(control); i := public.collect_order_invoice(i.id, i.version, 'full', null, 'cash', null, 'A-500');
  perform pg_temp.ok('paid, and it waits', i.status = 'paid' and pg_temp.stage(o) = 'in_Quote' and pg_temp.told(designer, o, 'Pago confirmado: falta algo') = 1
    and pg_temp.told(admin, o, 'Una orden pagada no tiene quién la produzca') = 1);
  perform pg_temp.refuses('it does not go without somebody', format('select public.pass_confirmed_order(%L, %L)', o, pg_temp.stamp(o)), 'falta quién lo produce');
  update public.profiles set employment_status = true where id = pedro;
  perform pg_temp.be(other);
  perform pg_temp.refuses('nor by any designer', format('select public.pass_confirmed_order(%L, %L)', o, pg_temp.stamp(o)), 'Solo Control de caja');
  perform pg_temp.be(control);
  r := public.pass_confirmed_order(o, pg_temp.stamp(o));
  perform pg_temp.ok('passed without charging again', r.status = 'in_Production' and (select count(*) = 1 from public.order_invoice_payments where invoice_id = i.id));

  -- Without cobro: Administración approves it
  o := pg_temp.new_order(designer, jsonb_build_object('digital', luis));
  perform pg_temp.be(designer); i := public.save_order_invoice(o, pg_temp.lines(500, '{"free_reason":"Garantía: salió mal"}'), null, true);
  perform pg_temp.ok('it charges nothing, and Administración hears it', i.total = 0 and i.status = 'sent' and pg_temp.told(admin, o, 'Sin cobro por aprobar') = 1 and pg_temp.heard(control, o) = 0);
  perform pg_temp.be(control);
  perform pg_temp.refuses('Control does not approve it', format('select public.collect_order_invoice(%L, %s, %L, null, %L, null, %L)', i.id, i.version, 'full', 'cash', 'A-600'), 'la aprueba Administración');
  perform pg_temp.be(admin); i := public.collect_order_invoice(i.id, i.version, 'full');
  perform pg_temp.ok('approved, it goes', i.status = 'paid' and i.billing_code is null and pg_temp.stage(o) = 'in_Production'
    and not exists (select 1 from public.order_invoice_payments where invoice_id = i.id));

  -- A Semi-Administrador makes what they designed, and nothing else
  perform pg_temp.be(semi);
  o := (public.semi_admin_create_order(gen_random_uuid(), jsonb_build_object('client_id', (select client_id from public.orders where id = o), 'client_name', 'Prueba', 'material', '',
    'description', 'Un banner', 'order_type', 'orden normal', 'order_design_type', 'INTERNAL_DESING'), semi)).id;
  perform pg_temp.ok('their order starts in Diseño', pg_temp.stage(o) = 'in_Design' and (select designer_id = semi from public.orders where id = o));
  perform pg_temp.describe(o, 'Un banner');
  f := pg_temp.add_file(o, 'ploteo', semi, semi);
  i := public.save_order_invoice(o, pg_temp.lines(500), null, true);
  perform pg_temp.refuses('not before its payment', format('select public.start_production_file(%L, true)', f), '');
  perform pg_temp.refuses('and never confirms their own', format('select public.collect_order_invoice(%L, %s, %L, null, %L, null, %L)', i.id, i.version, 'full', 'cash', 'x'), 'Solo Control de caja');
  perform pg_temp.be(control); i := public.collect_order_invoice(i.id, i.version, 'full', null, 'cash', null, 'A-700');
  perform pg_temp.ok('it is in their list', pg_temp.stage(o) = 'in_Production' and (select assigned_to = semi from public.order_production_files where id = f));
  perform pg_temp.be(semi);
  perform pg_temp.ok('they read it as Producción', exists (select 1 from public.my_production_orders() x where x = o));
  perform pg_temp.be(admin);
  perform public.admin_execute_order_command(o, 'reassign_production', jsonb_build_object('area_assignments', jsonb_build_object('ploteo', rafa)), 'assignment_correction', 'Cambio de responsable', pg_temp.stamp(o), gen_random_uuid()::text);
  perform public.admin_execute_order_command(o, 'reassign_production', jsonb_build_object('area_assignments', jsonb_build_object('ploteo', semi)), 'assignment_correction', 'Cambio de responsable', pg_temp.stamp(o), gen_random_uuid()::text);
  perform pg_temp.ok('Administración gives it to somebody else and back', (select assigned_to = semi from public.order_production_files where id = f));
  o := pg_temp.new_order(designer, jsonb_build_object('digital', semi));
  perform pg_temp.be(designer);
  perform pg_temp.refuses('not the one of another designer', format('select public.save_order_invoice(%L, %L, null, true)', o, pg_temp.lines(500)), 'falta quién lo produce');

  -- The ways of before are closed
  perform pg_temp.ok('nobody calls what was left behind', not exists (
    select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and has_function_privilege('authenticated', p.oid, 'execute')
      and p.proname in ('send_order_to_production', 'authorize_order_for_production', 'quote_save_cashier_payment', 'designer_send_order_to_quote',
        'semi_admin_register_order_payment', 'semi_admin_send_order_to_quote', 'semi_admin_route_order_to_production_v2', 'semi_admin_transition_order')));

  -- Passing it to another designer, with its invoice
  o := pg_temp.new_order(designer, jsonb_build_object('digital', luis));
  perform pg_temp.be(designer); i := public.save_order_invoice(o, pg_temp.lines(500));
  perform pg_temp.refuses('only to a designer', format('select public.designer_pass_order(%L, %L, null, %L)', o, control, pg_temp.stamp(o)), 'Elige a otro');
  perform public.designer_pass_order(o, other, 'El cliente viene a las 3', pg_temp.stamp(o));
  perform pg_temp.be(other); select * into i from public.order_invoices where id = i.id;
  i := public.save_order_invoice(o, pg_temp.lines(700), i.version, true);
  perform pg_temp.ok('the other one sends it', i.status = 'sent' and i.owner_id = other);

  raise notice 'cash control: all checks passed';
end $$;

-- What each one reads of the table itself
do $$
declare v_control uuid := (select id from public.profiles where role = 'quote' and name = 'Prueba quote' limit 1); v_seen bigint; v_everything bigint;
begin
  select count(*) into v_everything from public.order_invoices where status <> 'draft';
  perform pg_temp.be(v_control);
  set local role authenticated;
  select count(*) into v_seen from public.order_invoices;
  if v_seen <> v_everything then raise exception 'FAILED: Control reads every invoice but the drafts'; end if;
  begin
    update public.order_invoices set billing_code = 'X';
    raise exception 'FAILED: nobody writes the table';
  exception when insufficient_privilege then null; end;
  reset role;
end $$;
rollback;

-- Behaviour of Control de facturación (ADR 0022) against a real database. It uses users that already exist, one of each role, makes
-- one of Control for itself and ends with a rollback: nothing is saved. Run it in staging or in a local copy, NEVER in production.
-- Ends with "billing control: all checks passed"; the first check that fails stops it with its name.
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
create function pg_temp.person(p_role text, p_place integer default 0) returns uuid language sql as $$
  select p.id from public.profiles p where p.role = p_role and coalesce(p.employment_status, true) and p.deleted_at is null
  order by p.id offset p_place limit 1 $$;
create function pg_temp.new_order(p_designer uuid, p_kind text default 'INTERNAL_DESING') returns uuid language plpgsql as $$
declare v_id uuid;
begin
  insert into public.orders(client_id, client_name, client_contact, material, status, payment_status, order_type, order_design_type,
    invoice_assignment_mode, created_by, designer_id, description)
  select c.id, c.name, c.phone, '', 'in_Design', 'Pending_Payment', 'orden normal', p_kind, 'cashier', p_designer, p_designer, 'Un banner de 3 x 5'
  from public.clients c where c.deleted_at is null limit 1 returning id into v_id;
  return v_id;
end $$;
create function pg_temp.lines(p_price numeric, p_extra jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('items', jsonb_build_array(jsonb_build_object('description', 'Banner', 'quantity', 2, 'unit_price', p_price))) || p_extra $$;
create function pg_temp.told(p_user uuid, p_order uuid, p_title text) returns bigint language sql as $$
  select count(*) from public.notifications where user_id = p_user and order_id = p_order and title = p_title and deleted_at is null $$;
create function pg_temp.stamp(p_order uuid) returns timestamptz language sql as $$ select updated_at from public.orders where id = p_order $$;

do $$
declare
  admin uuid := pg_temp.person('admin'); designer uuid := pg_temp.person('designer'); other uuid := pg_temp.person('designer', 1);
  caja uuid := pg_temp.person('quote'); producer uuid := pg_temp.person('digital_producer'); control uuid := pg_temp.person('delivery');
  o uuid; i public.order_invoices; list jsonb; photo uuid; n bigint;
begin
  update public.profiles set role = 'billing' where id = control;
  perform pg_temp.be(admin); perform public.set_invoice_flow(true); perform public.set_billing_control(false);

  -- Off: everything goes as before.
  o := pg_temp.new_order(designer);
  perform pg_temp.be(designer);
  perform pg_temp.refuses('only admin turns it on', 'select public.set_billing_control(true)', 'Solo Administración');
  i := public.save_order_invoice(o, pg_temp.lines(500), null, true);
  perform pg_temp.ok('off: straight to Caja', not i.needs_review and pg_temp.told(caja, o, 'Nueva factura por cobrar') = 1 and pg_temp.told(control, o, 'Nueva factura por revisar') = 0);
  perform pg_temp.be(caja);
  perform pg_temp.refuses('off: Caja writes the code', format('select public.collect_order_invoice(%L, %s, %L, null, %L)', i.id, i.version, 'full', 'cash'), 'Escribe el código');

  -- On
  perform pg_temp.be(admin); perform public.set_billing_control(true);
  o := pg_temp.new_order(designer);
  perform pg_temp.be(designer); i := public.save_order_invoice(o, pg_temp.lines(500), null, true);
  perform pg_temp.ok('Control hears it, Caja does not yet', i.needs_review and pg_temp.told(control, o, 'Nueva factura por revisar') = 1 and pg_temp.told(caja, o, 'Nueva factura por cobrar') = 0);
  perform pg_temp.ok('not new for Caja yet', not exists (select 1 from public.order_assignment_receipts where order_id = o and user_id = caja));
  perform pg_temp.ok('new for Control', exists (select 1 from public.order_assignment_receipts where order_id = o and user_id = control and assignment_module = 'billing' and seen_at is null));
  perform pg_temp.refuses('the designer does not review', format('select public.review_order_invoice(%L, %s, %L)', i.id, i.version, 'B-1'), 'Solo Control');
  perform pg_temp.be(producer);
  perform pg_temp.refuses('nor Producción', format('select public.review_order_invoice(%L, %s, %L)', i.id, i.version, 'B-1'), 'Solo Control');
  perform pg_temp.refuses('nor opens it', format('select public.take_invoice_review(%L, true)', i.id), 'Solo Control');
  perform pg_temp.be(caja);
  perform pg_temp.refuses('Caja waits for the review', format('select public.collect_order_invoice(%L, %s, %L, null, %L, null, %L)', i.id, i.version, 'full', 'cash', 'B-1'), 'todavía no revisa');

  -- Control: opens it, corrects the price, writes the code. It never collects.
  perform pg_temp.be(control);
  perform public.take_invoice_review(i.id, true);
  list := public.list_order_invoices(null, i.id)->'invoices'->0;
  perform pg_temp.ok('the list says who has it and what was asked', list->>'reviewing_by_name' is not null and list->'order'->>'description' = 'Un banner de 3 x 5');
  perform pg_temp.be(caja); perform public.take_invoice_review(i.id, true);
  perform pg_temp.ok('the first one keeps it', (select reviewing_by from public.order_invoices where id = i.id) = control);
  perform pg_temp.be(control);
  perform pg_temp.refuses('a correction says why', format('select public.correct_invoice_in_review(%L, %s, %L, 0, %L)', i.id, i.version, pg_temp.lines(600)->'items', ' '), 'Escribe por qué');
  i := public.correct_invoice_in_review(i.id, i.version, pg_temp.lines(600)->'items', 0, 'El precio es de RD$ 600');
  perform pg_temp.ok('corrected, and the designer hears it', i.total = 1200 and i.needs_review and pg_temp.told(designer, o, 'Factura corregida') = 1);
  perform pg_temp.refuses('no code', format('select public.review_order_invoice(%L, %s, %L)', i.id, i.version, ' '), 'Escribe el código');
  perform pg_temp.refuses('old version', format('select public.review_order_invoice(%L, 1, %L)', i.id, 'B-1'), 'INVOICE_STALE');
  i := public.review_order_invoice(i.id, i.version, ' B-100 ');
  perform pg_temp.ok('reviewed', i.billing_code = 'B-100' and not i.needs_review and i.reviewed_by = control and i.reviewing_by is null and i.status = 'sent');
  perform pg_temp.ok('Caja hears it once', pg_temp.told(caja, o, 'Nueva factura por cobrar') = 1 and exists (select 1 from public.order_assignment_receipts where order_id = o and user_id = caja));
  i := public.review_order_invoice(i.id, i.version, 'B-101');
  perform pg_temp.ok('the code can be corrected', i.billing_code = 'B-101' and pg_temp.told(caja, o, 'Nueva factura por cobrar') = 1);
  perform pg_temp.refuses('the price no longer', format('select public.correct_invoice_in_review(%L, %s, %L, 0, %L)', i.id, i.version, pg_temp.lines(10)->'items', 'x'), 'ya se revisó');
  perform pg_temp.refuses('Control does not collect', format('select public.collect_order_invoice(%L, %s, %L, null, %L)', i.id, i.version, 'full', 'cash'), 'Solo Caja');
  perform pg_temp.be(caja); i := public.collect_order_invoice(i.id, i.version, 'full', null, 'cash');
  perform pg_temp.ok('collected with its code', i.status = 'paid' and i.billing_code = 'B-101' and (select invoice_number = 'B-101' and payment_status = 'pagado' from public.orders where id = o));
  perform pg_temp.be(designer);
  perform pg_temp.ok('the history says it', (select count(*) from jsonb_array_elements(public.get_order_invoice_timeline(o)) s where s->>'action' like '%revisada, código B-100%' or s->>'action' like '%corregida al revisarla%') = 2);

  -- Returned by Control, sent again and then cancelled with its code already registered
  o := pg_temp.new_order(designer, 'EXTERNAL_DESING');
  perform pg_temp.be(designer); i := public.save_order_invoice(o, pg_temp.lines(500), null, true);
  perform pg_temp.be(control); i := public.return_order_invoice(i.id, i.version, 'Falta la medida');
  perform pg_temp.ok('back to its designer, who reads why', i.status = 'returned' and i.needs_review and (select status = 'in_Design' from public.orders where id = o)
    and exists (select 1 from public.notifications where user_id = designer and order_id = o and message like '%Falta la medida%'));
  perform pg_temp.be(designer); i := public.save_order_invoice(o, pg_temp.lines(500), i.version, true);
  perform pg_temp.ok('reviewed again', i.needs_review and pg_temp.told(control, o, 'Factura corregida') = 1);
  perform pg_temp.be(control); i := public.review_order_invoice(i.id, i.version, 'B-200');
  perform pg_temp.be(other);
  perform pg_temp.refuses('not the order of another', format('select public.designer_cancel_order(%L, %L, %L)', o, 'x', pg_temp.stamp(o)), 'Solo quien lleva');
  perform pg_temp.be(designer);
  perform pg_temp.refuses('cancelling says why', format('select public.designer_cancel_order(%L, %L, %L)', o, ' ', pg_temp.stamp(o)), 'Escribe por qué');
  perform public.designer_cancel_order(o, 'El cliente ya no lo quiere', pg_temp.stamp(o));
  perform pg_temp.ok('cancelled, its invoice voided and Control told', (select status = 'cancelled' from public.orders where id = o)
    and (select status = 'void' from public.order_invoices where id = i.id) and pg_temp.told(control, o, 'Factura anulada') = 1);

  -- Paid by WhatsApp: the price is not touched
  o := pg_temp.new_order(designer);
  insert into public.order_files(order_id, provider, bucket, object_key, original_filename, category, status, uploaded_by, payment_image_verified_at)
  values (o, 'supabase', 'payment-invoice', 'orders/' || o || '/pago.png', 'pago.png', 'payment', 'uploaded', designer, now()) returning id into photo;
  perform pg_temp.be(designer);
  i := public.save_order_invoice(o, pg_temp.lines(500, jsonb_build_object('client_location', 'whatsapp', 'receipt_file_id', photo)), null, true);
  perform pg_temp.be(control);
  perform pg_temp.refuses('already paid: it is returned', format('select public.correct_invoice_in_review(%L, %s, %L, 0, %L)', i.id, i.version, pg_temp.lines(10)->'items', 'x'), 'ya pagó por WhatsApp');

  -- Nobody in Control: Caja reviews. And turned off, what was waiting goes on to Caja.
  perform pg_temp.be(caja); i := public.review_order_invoice(i.id, i.version, 'B-300');
  perform pg_temp.ok('Caja covers Control', i.reviewed_by = caja and not i.needs_review);
  o := pg_temp.new_order(designer);
  perform pg_temp.be(designer); i := public.save_order_invoice(o, pg_temp.lines(500), null, true);
  perform pg_temp.be(admin); perform public.set_billing_control(false);
  select * into i from public.order_invoices where id = i.id;
  perform pg_temp.ok('off: it goes on', not i.needs_review and exists (select 1 from public.order_assignment_receipts where order_id = o and user_id = caja));
  perform pg_temp.be(caja); i := public.collect_order_invoice(i.id, i.version, 'full', null, 'cash', null, 'B-400');
  perform pg_temp.ok('and Caja writes the code', i.billing_code = 'B-400');
  perform pg_temp.be(designer);
  perform pg_temp.refuses('with a payment it is not cancelled', format('select public.designer_cancel_order(%L, %L, %L)', o, 'x', pg_temp.stamp(o)), 'ya tiene un pago');

  -- The designer attends: what was asked, 911, and passing it to another one
  o := pg_temp.new_order(designer, 'EXTERNAL_DESING');
  perform pg_temp.be(designer); i := public.save_order_invoice(o, pg_temp.lines(500));
  perform public.add_order_request(o, 'Lo quiere mate'); perform public.set_order_priority(o, true);
  perform pg_temp.refuses('not to oneself', format('select public.designer_pass_order(%L, %L, null, %L)', o, designer, pg_temp.stamp(o)), 'Elige a otro');
  perform pg_temp.refuses('only to a designer', format('select public.designer_pass_order(%L, %L, null, %L)', o, caja, pg_temp.stamp(o)), 'Elige a otro');
  perform public.designer_pass_order(o, other, 'El cliente viene a las 3', pg_temp.stamp(o));
  perform pg_temp.ok('the other one has it, with its invoice', (select designer_id = other and created_by = designer from public.orders where id = o)
    and (select owner_id = other from public.order_invoices where id = i.id));
  select count(*) into n from public.notifications where user_id = other and order_id = o;
  perform pg_temp.ok('and hears it, with the note', n = 2);
  perform pg_temp.refuses('it is no longer of the first', format('select public.designer_cancel_order(%L, %L, %L)', o, 'x', pg_temp.stamp(o)), 'Solo quien lleva');
  perform pg_temp.be(other);
  perform public.add_order_request(o, 'También quiere ojetes');
  select * into i from public.order_invoices where id = i.id;
  i := public.save_order_invoice(o, pg_temp.lines(700), i.version, true);
  perform pg_temp.ok('and sends it to Caja', i.status = 'sent');
  perform pg_temp.be(caja); i := public.collect_order_invoice(i.id, i.version, 'full', null, 'cash', null, 'B-500');
  perform pg_temp.ok('the one who has it hears that it can go on', exists (select 1 from public.notifications where user_id = other and order_id = o and metadata->>'event_kind' = 'production_authorized')
    and not exists (select 1 from public.notifications where user_id = designer and order_id = o and metadata->>'event_kind' = 'production_authorized'));
  perform pg_temp.be(control); i := public.change_invoice_billing_code(i.id, i.version, 'B-501');
  perform pg_temp.ok('Control corrects its code later too', i.billing_code = 'B-501');
end $$;

-- What each one reads of the table itself
do $$
declare control uuid := pg_temp.person('billing'); seen bigint; everything bigint;
begin
  if control is null then raise exception 'FAILED: somebody of Control'; end if;
  select count(*) into everything from public.order_invoices where status <> 'draft';
  perform pg_temp.be(control);
  set local role authenticated;
  select count(*) into seen from public.order_invoices;
  if seen <> everything then raise exception 'FAILED: Control reads every invoice but the drafts'; end if;
  if exists (select 1 from public.billing_control_changes) then raise exception 'FAILED: the switch is of Administración'; end if;
  begin
    update public.order_invoices set billing_code = 'X';
    raise exception 'FAILED: nobody writes the table';
  exception when insufficient_privilege then null; end;
  reset role;
end $$;

select 'billing control: all checks passed' as result;
rollback;

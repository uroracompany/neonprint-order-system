-- Behaviour of the invoices (ADR 0009) against a real database. It uses users that already exist, one of each role, creates
-- its own orders and ends with a rollback: nothing is saved. Run it in staging or in a local copy, NEVER in production.
-- Ends with "invoices: all checks passed"; the first check that fails stops it with its name.
begin;

create function pg_temp.be(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  -- What another request would find: none of the marks of the previous command.
  perform set_config('app.neonprint_order_command', '', true);
  perform set_config('app.neonprint_invoice_command', '', true);
end $$;
create function pg_temp.ok(p_name text, p_value boolean) returns void language plpgsql as $$
begin if p_value is not true then raise exception 'FAILED: %', p_name; end if; end $$;
-- The command must be refused, with a message that contains p_message.
create function pg_temp.refuses(p_name text, p_sql text, p_message text) returns void language plpgsql as $$
begin
  begin execute p_sql;
  exception when others then
    if position(p_message in sqlerrm) = 0 then raise exception 'FAILED: % (said: %)', p_name, sqlerrm; end if;
    return;
  end;
  raise exception 'FAILED: % (it was accepted)', p_name;
end $$;
create function pg_temp.person(p_role text) returns uuid language sql as $$
  select p.id from public.profiles p where p.role = p_role and coalesce(p.employment_status, true) and p.deleted_at is null
  order by p.id limit 1 $$;
create function pg_temp.new_order(p_kind text, p_creator uuid, p_seller uuid, p_designer uuid) returns uuid language plpgsql as $$
declare v_id uuid;
begin
  insert into public.orders(client_id, client_name, material, status, payment_status, order_type, order_design_type,
    invoice_assignment_mode, created_by, seller_id, designer_id, description, preview_image)
  select c.id, c.name, '', case when p_kind = 'EXTERNAL_DESING' then 'Pending' else 'in_Design' end, 'Pending_Payment', 'orden normal',
    p_kind, 'cashier', p_creator, p_seller, p_designer, null, null
  from public.clients c where c.deleted_at is null limit 1 returning id into v_id;
  return v_id;
end $$;
-- All of this is one transaction, so now() never moves; closing a credit needs an order that changed before.
create function pg_temp.a_minute_later(p_order uuid) returns void language plpgsql as $$
begin
  alter table public.orders disable trigger trg_set_order_update_metadata;
  update public.orders set updated_at = now() - interval '1 minute' where id = p_order;
  alter table public.orders enable trigger trg_set_order_update_metadata;
end $$;
create function pg_temp.lines(p_price numeric, p_extra jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('items', jsonb_build_array(
    jsonb_build_object('description', 'Banner de prueba', 'quantity', 2, 'unit_price', p_price),
    jsonb_build_object('description', 'Instalación', 'quantity', 1, 'unit_price', 100.10))) || p_extra $$;

do $$
declare
  admin uuid := pg_temp.person('admin'); seller uuid := pg_temp.person('seller'); designer uuid := pg_temp.person('designer');
  caja uuid := pg_temp.person('quote'); producer uuid := pg_temp.person('digital_producer');
  o uuid; i public.order_invoices; ord public.orders; first_number integer; n bigint; files uuid;
begin
  o := pg_temp.new_order('INTERNAL_DESING', seller, seller, designer);

  -- The switch
  perform pg_temp.ok('starts off', not public.invoice_flow_enabled() or exists (select 1 from public.invoice_flow_changes));
  perform pg_temp.be(caja);
  perform pg_temp.refuses('only admin turns it on', 'select public.set_invoice_flow(true)', 'Solo Administración');
  perform pg_temp.be(admin); perform public.set_invoice_flow(false);
  perform pg_temp.be(designer);
  perform pg_temp.refuses('off: no invoice', format('select public.save_order_invoice(%L, %L)', o, pg_temp.lines(10)), 'apagado');
  perform pg_temp.be(admin); perform public.set_invoice_flow(true);

  -- Draft
  perform pg_temp.be(seller);
  perform pg_temp.refuses('not whoever does not carry it', format('select public.save_order_invoice(%L, %L)', o, pg_temp.lines(10)), 'no está disponible');
  perform pg_temp.be(designer);
  i := public.save_order_invoice(o, pg_temp.lines(500, '{"discount":"100.10"}'));
  perform pg_temp.ok('the database adds it up', i.total = 1000 and i.balance = 1000 and i.status = 'draft' and i.code is null);
  perform pg_temp.refuses('old version', format('select public.save_order_invoice(%L, %L, 99)', o, pg_temp.lines(10)), 'INVOICE_STALE');
  perform pg_temp.refuses('negative price', format('select public.save_order_invoice(%L, %L, 2)', o, pg_temp.lines(-10)), 'Revisa');
  perform pg_temp.refuses('partial needs its amount', format('select public.save_order_invoice(%L, %L, %s, true)', o,
    pg_temp.lines(10, '{"payment_plan":"partial"}'), i.version), 'El monto que paga ahora');
  perform pg_temp.refuses('nothing to charge', format('select public.save_order_invoice(%L, %L, %s, true)', o, '{"items":[]}', i.version), 'al menos un producto');

  -- Sent, returned, corrected and sent again
  i := public.save_order_invoice(o, pg_temp.lines(500, '{"discount":"100.10","payment_plan":"partial","planned_amount":"400"}'), i.version, true);
  first_number := i.number;
  select * into ord from public.orders where id = o;
  perform pg_temp.ok('sent moves the order to Caja', i.status = 'sent' and i.code = 'F-' || i.number and ord.status = 'in_Quote'
    and ord.quote_id is null and ord.invoice_number = i.code and i.planned_amount = 400);
  perform set_config('app.neonprint_order_command', 'on', true);
  perform pg_temp.refuses('its number is the one of the invoice', format('update public.orders set invoice_number = %L where id = %L', 'A-1', o), 'es el de su factura');
  perform pg_temp.ok('Caja is told once', (select count(*) from public.notifications where order_id = o and user_id = caja and title = 'Nueva factura por cobrar') = 1);
  perform pg_temp.ok('it is new for every cashier, once', (select count(*) = count(distinct r.user_id) and count(*) = (select count(*) from public.profiles p
      where p.role = 'quote' and coalesce(p.employment_status, true) and p.deleted_at is null)
    from public.order_assignment_receipts r where r.order_id = o and r.assignment_module = 'quote' and r.seen_at is null));
  perform pg_temp.be(caja);
  perform pg_temp.ok('until each one opens it', public.mark_order_assignment_receipts_seen(o, 'quote') = 1);
  perform pg_temp.be(seller);
  perform pg_temp.refuses('Ventas does not collect', format('select public.collect_order_invoice(%L, %s, %L)', i.id, i.version, 'full'), 'Solo Caja');
  perform pg_temp.be(caja);
  perform pg_temp.refuses('a reason is needed', format('select public.return_order_invoice(%L, %s, %L)', i.id, i.version, ' '), 'motivo');
  i := public.return_order_invoice(i.id, i.version, 'Falta un producto');
  select * into ord from public.orders where id = o;
  perform pg_temp.ok('returned goes back to Diseño', i.status = 'returned' and ord.status = 'in_Design' and ord.return_reason = 'Falta un producto');
  perform pg_temp.be(designer);
  i := public.save_order_invoice(o, pg_temp.lines(500, '{"discount":"100.10"}'), i.version, true);
  perform pg_temp.ok('keeps its number', i.number = first_number and i.previous_order_code = '');
  perform pg_temp.ok('sent again is new again', exists (select 1 from public.order_assignment_receipts
    where order_id = o and user_id = caja and assignment_module = 'quote' and seen_at is null));

  -- Collect a part: authorizes, and the order can be completed meanwhile
  perform pg_temp.be(caja);
  perform pg_temp.refuses('more than the total', format('select public.collect_order_invoice(%L, %s, %L, 1000, %L, null, %L)', i.id, i.version, 'partial', 'cash', 'B-100'), 'menor');
  perform pg_temp.refuses('needs a method', format('select public.collect_order_invoice(%L, %s, %L, null, null, null, %L)', i.id, i.version, 'full', 'B-100'), 'forma de pago');
  perform pg_temp.refuses('needs the billing code', format('select public.collect_order_invoice(%L, %s, %L, 400, %L)', i.id, i.version, 'partial', 'cash'), 'código de facturación');
  n := i.version;
  i := public.collect_order_invoice(i.id, i.version, 'partial', 400, 'cash', null, ' B-100 ');
  select * into ord from public.orders where id = o;
  perform pg_temp.ok('partial authorizes', i.status = 'partial' and i.paid = 400 and i.balance = 600 and ord.payment_status = 'parcial'
    and ord.production_authorized_at is not null and ord.quote_id = caja and ord.status = 'in_Quote');
  perform pg_temp.ok('the order shows the billing code', i.billing_code = 'B-100' and ord.invoice_number = 'B-100');
  perform pg_temp.refuses('not collected twice', format('select public.collect_order_invoice(%L, %s, %L, 400, %L)', i.id, n, 'partial', 'cash'), 'INVOICE_STALE');
  perform pg_temp.refuses('no return after a payment', format('select public.return_order_invoice(%L, %s, %L)', i.id, i.version, 'x'), 'no se ha cobrado');
  perform pg_temp.ok('Diseño is told', (select count(*) from public.notifications where order_id = o and user_id = designer and title = 'Factura autorizada') = 1);
  perform pg_temp.be(designer);
  perform pg_temp.refuses('no void after a payment', format('select public.void_order_invoice(%L, %s, %L)', i.id, i.version, 'x'), 'solo Administración');
  perform pg_temp.refuses('not to Producción without its files', format('select public.send_order_to_production(%L, %L)', o, '{}'), 'autorización');
  insert into public.order_files(order_id, provider, bucket, object_key, category, status, uploaded_by)
    values (o, 'r2', 'order-previews', 'orders/' || o || '/preview/v.png', 'preview', 'uploaded', designer);
  select updated_at into ord.updated_at from public.orders where id = o;
  perform pg_temp.refuses('a voucher of another order', format('select public.update_invoiced_order_work(%L, %L, %L)', o, ord.updated_at, '{"preview_image":"r2://order-previews/orders/x/preview/v.png"}'), 'voucher');
  insert into public.order_production_files(order_id, url, filename, public_label, production_area_code, design_asset_role)
    values (o, 'r2://order-docs/orders/' || o || '/files/a.pdf', 'a.pdf', 'Arte', 'digital', 'internal_deliverable');
  insert into public.order_files(order_id, provider, bucket, object_key, category, status, uploaded_by)
    values (o, 'r2', 'order-docs', 'orders/' || o || '/files/a.pdf', 'design', 'uploaded', designer);
  -- Caja was the last one to touch the order: the designer still chooses the area and the person of a file.
  ord := public.designer_configure_order_file(o, (select id from public.order_production_files where order_id = o),
    'r2://order-docs/orders/' || o || '/files/a.pdf', 'Arte final', 'digital', producer);
  perform pg_temp.be(designer);
  ord := public.update_invoiced_order_work(o, ord.updated_at, jsonb_build_object('preview_image', 'r2://order-previews/orders/' || o || '/preview/v.png'));
  perform pg_temp.refuses('not to Producción without Trabajo', format('select public.send_order_to_production(%L, %L)', o, json_build_object('digital', producer)), 'descripción del trabajo');
  select updated_at into ord.updated_at from public.orders where id = o;
  ord := public.update_invoiced_order_work(o, ord.updated_at, '{"description":"Banner 3x2"}');
  ord := public.send_order_to_production(o, jsonb_build_object('digital', producer));
  perform pg_temp.ok('to Producción with the order complete', ord.status = 'in_Production');

  -- The rest as a credit, a payment of it, and closed
  perform pg_temp.be(caja);
  i := public.collect_order_invoice(i.id, i.version, 'credit');
  perform pg_temp.ok('the rest to credit', i.status = 'credit' and i.paid = 400 and exists (select 1 from public.accounts_receivable where order_id = o and status = 'open'));
  i := public.change_invoice_billing_code(i.id, i.version, 'B-101');
  perform pg_temp.ok('the code of a credit is corrected in the three places', i.billing_code = 'B-101'
    and (select invoice_number from public.orders where id = o) = 'B-101' and (select invoice_number from public.accounts_receivable where order_id = o) = 'B-101');
  perform set_config('app.neonprint_order_command', 'on', true);
  perform pg_temp.refuses('and not by hand', format('update public.orders set invoice_number = %L where id = %L', 'A-1', o), 'crédito pendiente');
  i := public.collect_order_invoice(i.id, i.version, 'partial', 100.55, 'transfer', 'TR-1');
  perform pg_temp.ok('payment of a credit', i.status = 'credit' and i.balance = 499.45);
  perform pg_temp.a_minute_later(o);
  i := public.collect_order_invoice(i.id, i.version, 'full', null, 'card');
  select * into ord from public.orders where id = o;
  perform pg_temp.ok('credit closed', i.status = 'paid' and i.balance = 0 and ord.payment_status = 'pagado'
    and (select sum(amount) from public.order_invoice_payments where invoice_id = i.id) = i.total
    and exists (select 1 from public.accounts_receivable where order_id = o and status = 'resolved'));

  -- No amounts in what Producción can read
  perform pg_temp.ok('events have no amounts', not exists (select 1 from public.order_events e where e.order_id = o and e.event_type like 'invoice%'
    and e.changes ?| array['total', 'paid', 'amount', 'balance']));

  -- Paid in full, voided by Administración, and a second invoice with the next number
  o := pg_temp.new_order('INTERNAL_DESING', designer, null, designer);
  perform pg_temp.be(designer);
  i := public.save_order_invoice(o, pg_temp.lines(50), null, true);
  perform pg_temp.ok('numbers follow', i.number > first_number);
  first_number := i.number;
  perform pg_temp.be(caja);
  perform pg_temp.refuses('the current flow cannot charge it', format('select public.quote_save_cashier_payment(%L, %L, %L, (select updated_at from public.orders where id = %L))', o, i.code, 'pagado', o), 'responsable');
  i := public.collect_order_invoice(i.id, i.version, 'full', null, 'transfer', null, 'B-102');
  perform pg_temp.be(designer);
  perform pg_temp.refuses('Diseño does not touch the code', format('select public.change_invoice_billing_code(%L, %s, %L)', i.id, i.version, 'B-103'), 'Solo Control de facturación, Caja');
  perform pg_temp.be(caja);
  i := public.change_invoice_billing_code(i.id, i.version, 'B-103');
  perform pg_temp.ok('the code of a paid order is corrected', (select invoice_number || payment_status from public.orders where id = o) = 'B-103pagado');
  select * into ord from public.orders where id = o;
  perform pg_temp.ok('paid in full', i.status = 'paid' and ord.payment_status = 'pagado' and ord.production_authorized_at is not null);
  perform pg_temp.be(admin);
  perform public.void_order_invoice(i.id, i.version, 'Precio equivocado');
  select * into ord from public.orders where id = o;
  perform pg_temp.ok('void gives the order back', ord.status = 'in_Design' and ord.payment_status = 'Pending_Payment'
    and ord.production_authorized_at is null and ord.invoice_number = '' and (select status from public.order_invoices where id = i.id) = 'void');
  perform pg_temp.be(designer);
  i := public.save_order_invoice(o, pg_temp.lines(60), null, true);
  perform pg_temp.ok('another invoice, next number', i.number = first_number + 1);
  perform public.void_order_invoice(i.id, i.version, 'Me equivoqué');
  perform pg_temp.ok('Diseño takes it back before the payment', (select status from public.orders where id = o) = 'in_Design');

  -- A client who pays by WhatsApp with Ventas (external design), on credit, settled in Créditos
  o := pg_temp.new_order('EXTERNAL_DESING', seller, seller, null);
  perform pg_temp.be(seller);
  i := public.save_order_invoice(o, pg_temp.lines(200, '{"client_location":"whatsapp","payment_plan":"credit"}'), null, true);
  perform pg_temp.be(caja);
  i := public.collect_order_invoice(i.id, i.version, 'credit', null, null, null, 'B-104');
  perform pg_temp.refuses('a payment by WhatsApp needs its photo', format('select public.collect_order_invoice(%L, %s, %L, 50, %L)', i.id, i.version, 'partial', 'transfer'), 'foto del comprobante');
  perform pg_temp.ok('on credit', i.status = 'credit' and i.paid = 0 and (select payment_status from public.orders where id = o) = 'credito');
  perform pg_temp.be(admin);
  perform pg_temp.refuses('a credit is not voided', format('select public.void_order_invoice(%L, %s, %L)', i.id, i.version, 'x'), 'cancela la orden');
  perform pg_temp.be(caja); perform pg_temp.a_minute_later(o);
  perform pg_temp.refuses('settling asks how it was paid', format('select public.settle_invoiced_credits(array[%L]::uuid[], %L, null)', o, '{}'), 'forma de pago');
  perform public.settle_invoiced_credits(array[o], (select jsonb_build_object(o::text, jsonb_build_object('receivable_updated_at', ar.updated_at, 'order_updated_at', x.updated_at))
    from public.accounts_receivable ar join public.orders x on x.id = ar.order_id where ar.order_id = o), 'transfer', 'Pagó hoy');
  select * into i from public.order_invoices where id = i.id;
  perform pg_temp.ok('Créditos closes the invoice too', i.status = 'paid' and i.balance = 0 and (select method from public.order_invoice_payments where invoice_id = i.id) = 'transfer');

  -- Paid by WhatsApp: not without its photo
  o := pg_temp.new_order('INTERNAL_DESING', designer, null, designer);
  perform pg_temp.be(designer);
  perform pg_temp.refuses('no photo, not to Caja', format('select public.save_order_invoice(%L, %L, null, true)', o, pg_temp.lines(20, '{"client_location":"whatsapp"}')), 'foto del comprobante');
  insert into public.order_files(order_id, provider, bucket, object_key, category, status, uploaded_by, payment_image_verified_at)
    values (o, 'r2', 'payment-invoice', 'orders/' || o || '/payment-a.png', 'payment', 'uploaded', designer, now()) returning id into files;
  i := public.save_order_invoice(o, pg_temp.lines(20, jsonb_build_object('client_location', 'whatsapp', 'receipt_file_id', files)), null, true);
  perform pg_temp.ok('with its photo it goes', i.status = 'sent' and i.receipt_file_id = files);

  -- Returned with the switch off: the order follows the current flow
  o := pg_temp.new_order('EXTERNAL_DESING', seller, seller, null);
  perform pg_temp.be(seller);
  i := public.save_order_invoice(o, pg_temp.lines(200), null, true);
  perform pg_temp.be(admin); perform public.set_invoice_flow(false);
  perform pg_temp.be(caja);
  i := public.return_order_invoice(i.id, i.version, 'Volvemos al flujo anterior');
  perform pg_temp.be(seller);
  ord := public.seller_send_order_to_quote(o, caja, (select updated_at from public.orders where id = o));
  perform pg_temp.ok('the returned invoice no longer counts', (select status from public.order_invoices where id = i.id) = 'void'
    and (select invoice_number from public.orders where id = o) is distinct from i.code);
  perform pg_temp.be(caja);
  ord := public.quote_save_cashier_payment(o, 'A-77', 'pagado', ord.updated_at);
  perform pg_temp.ok('the current flow collects it', ord.payment_status = 'pagado' and ord.status = 'in_Quote');

  -- Cancelled
  o := pg_temp.new_order('INTERNAL_DESING', designer, null, designer);
  perform pg_temp.be(admin); perform public.set_invoice_flow(true);
  perform pg_temp.be(designer);
  i := public.save_order_invoice(o, pg_temp.lines(10), null, true);
  perform pg_temp.be(admin);
  perform set_config('app.neonprint_order_command', 'on', true);
  update public.orders set status = 'cancelled', cancellation_reason = 'El cliente desistió' where id = o;
  perform pg_temp.ok('cancelled voids it', (select status || void_reason from public.order_invoices where id = i.id) = 'voidEl cliente desistió');

  perform set_config('test.order', (select order_id::text from public.order_invoices where status = 'paid' and created_at = now() order by number limit 1), true);
end $$;

-- Who reads what, as the application does (role authenticated)
create temp table seen(who text, invoices bigint, payments bigint) on commit drop;
grant all on seen to authenticated;
do $$
declare r text; v_a bigint; v_b bigint;
begin
  foreach r in array array['admin', 'quote', 'designer', 'seller', 'digital_producer', 'delivery'] loop
    perform pg_temp.be(pg_temp.person(r));
    set local role authenticated;
    select count(*) into v_a from public.order_invoices where order_id = current_setting('test.order')::uuid;
    select count(*) into v_b from public.order_invoice_payments p join public.order_invoices i on i.id = p.invoice_id
      where i.order_id = current_setting('test.order')::uuid;
    insert into seen values (r, v_a, v_b);
    perform pg_temp.ok('the history of its steps: ' || r,
      (jsonb_array_length(public.get_order_invoice_timeline(current_setting('test.order')::uuid)) > 0) = (r in ('admin', 'designer', 'seller')));
    if r = 'digital_producer' then
      perform pg_temp.refuses('Producción does not list invoices', 'select public.list_order_invoices()', 'Solo Caja');
    end if;
    perform pg_temp.refuses('nobody writes the tables: ' || r, 'update public.order_invoices set total = 1', 'permission denied');
    perform pg_temp.refuses('nobody turns the switch by hand: ' || r, 'insert into public.invoice_flow_changes(enabled) values (true)', 'permission denied');
    reset role;
  end loop;
  perform pg_temp.ok('who reads the invoices', (select bool_and((invoices = 1 and payments >= 1) = (who not in ('digital_producer', 'delivery')))
    from seen));
  set local role anon;
  perform pg_temp.refuses('nobody without a session', 'select public.invoice_flow_enabled()', 'permission denied');
  reset role;
  perform pg_temp.be(pg_temp.person('quote'));
  set local role authenticated;
  perform pg_temp.ok('Caja lists them', jsonb_array_length(public.list_order_invoices()->'invoices') >= 5
    and (public.list_order_invoices()->>'collected_today')::numeric > 0
    and jsonb_array_length(public.list_order_invoices()->'own_order_ids') > 0);
  reset role;
end $$;

select 'invoices: all checks passed' as result;
rollback;

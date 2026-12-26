-- Invoices of an order (ADR 0009), part 3 of 3: write an invoice, send it to Caja and void it.
-- The reverse step is supabase/rollback/20261225190000_order_invoices.sql.

-- ---------------------------------------------------------------------------------------------------------------------
-- Diseño or Ventas: write the invoice and send it to Caja
-- ---------------------------------------------------------------------------------------------------------------------
create function public.save_order_invoice(
  p_order_id uuid, p_invoice jsonb, p_expected_version integer default null, p_send boolean default false
) returns public.order_invoices
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_role text := private.invoice_actor_role();
  v_order public.orders%rowtype;
  v_invoice public.order_invoices%rowtype;
  v_items jsonb := coalesce(p_invoice->'items', '[]'::jsonb);
  v_item jsonb;
  v_position integer := 0;
  v_description text;
  v_quantity numeric;
  v_price numeric;
  v_subtotal numeric := 0;
  v_discount numeric;
  v_planned numeric;
  v_plan text;
  v_location text;
  v_receipt uuid;
begin
  if v_role is null or v_role not in ('designer', 'seller', 'semi_admin') then
    raise exception 'Solo Diseño o Ventas puede crear facturas.';
  end if;
  if jsonb_typeof(p_invoice) is distinct from 'object' or jsonb_typeof(v_items) <> 'array'
     or jsonb_array_length(v_items) > 60 then
    raise exception 'La factura no es válida.';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found or private.invoice_order_owner(v_order) is distinct from v_actor
     or not private.invoice_order_is_open(v_order)
     or not (v_order.status = 'in_Design'
       or (v_order.status = 'Pending' and v_order.order_design_type = 'EXTERNAL_DESING')) then
    raise exception 'La orden no está disponible para hacerle una factura.';
  end if;
  if not public.invoice_flow_enabled() then
    raise exception 'El trabajo con facturas está apagado. Envía la orden a Caja como siempre.';
  end if;
  if v_order.payment_status <> 'Pending_Payment' then
    raise exception 'Esta orden ya tiene un pago registrado.';
  end if;

  select * into v_invoice from public.order_invoices i
  where i.order_id = p_order_id and i.status <> 'void' for update;
  if found then
    if v_invoice.version is distinct from p_expected_version then raise exception 'INVOICE_STALE'; end if;
    if v_invoice.status not in ('draft', 'returned') then raise exception 'La factura ya está en Caja.'; end if;
  elsif p_expected_version is not null then
    raise exception 'INVOICE_STALE';
  end if;

  v_plan := coalesce(p_invoice->>'payment_plan', 'full');
  v_location := coalesce(p_invoice->>'client_location', 'shop');
  if v_plan not in ('full', 'partial', 'credit') or v_location not in ('shop', 'whatsapp') then
    raise exception 'La forma de pago de la factura no es válida.';
  end if;
  begin
    v_discount := round(coalesce(nullif(p_invoice->>'discount', '')::numeric, 0), 2);
    v_planned := round(nullif(p_invoice->>'planned_amount', '')::numeric, 2);
    v_receipt := nullif(p_invoice->>'receipt_file_id', '')::uuid;
  exception when others then
    raise exception 'La factura tiene un monto que no es válido.';
  end;
  if v_discount < 0 or v_planned < 0 then raise exception 'La factura tiene un monto que no es válido.'; end if;
  if v_receipt is not null and not exists (
    select 1 from public.order_files f
    where f.id = v_receipt and f.order_id = p_order_id and f.category = 'payment'
      and f.status = 'uploaded' and f.deleted_at is null and f.payment_image_verified_at is not null
  ) then
    raise exception 'El comprobante no pertenece a esta orden.';
  end if;

  if v_invoice.id is null then
    insert into public.order_invoices(order_id, owner_id, created_by)
    values (p_order_id, v_actor, v_actor) returning * into v_invoice;
  end if;

  delete from public.order_invoice_items where invoice_id = v_invoice.id;
  for v_item in select value from jsonb_array_elements(v_items) loop
    v_description := btrim(coalesce(v_item->>'description', ''));
    begin
      v_quantity := round(coalesce(nullif(v_item->>'quantity', '')::numeric, 0), 2);
      v_price := round(coalesce(nullif(v_item->>'unit_price', '')::numeric, 0), 2);
    exception when others then
      raise exception 'Revisa las cantidades y los precios de la factura.';
    end;
    if v_quantity < 0 or v_price < 0 or v_quantity > 1000000 or v_price > 100000000 or char_length(v_description) > 300 then
      raise exception 'Revisa las cantidades y los precios de la factura.';
    end if;
    -- A line nobody filled is not saved.
    continue when v_description = '' and v_price = 0;
    if p_send and (v_description = '' or v_quantity = 0) then
      raise exception 'Cada línea de la factura necesita descripción y cantidad.';
    end if;
    v_position := v_position + 1;
    insert into public.order_invoice_items(invoice_id, position, description, quantity, unit_price)
    values (v_invoice.id, v_position, v_description, v_quantity, v_price);
    v_subtotal := v_subtotal + round(v_quantity * v_price, 2);
  end loop;
  if v_subtotal > 1000000000 then raise exception 'El total de la factura es demasiado alto.'; end if;
  if v_discount > v_subtotal then
    if p_send then raise exception 'El descuento no puede ser mayor que los productos.'; end if;
    v_discount := v_subtotal;
  end if;

  if p_send then
    if v_subtotal - v_discount <= 0 then raise exception 'Agrega al menos un producto con su precio.'; end if;
    if v_plan = 'partial' and (v_planned is null or v_planned <= 0 or v_planned >= v_subtotal - v_discount) then
      raise exception 'El monto que paga ahora debe ser mayor que cero y menor que el total.';
    end if;
    if v_plan = 'credit' and v_order.client_id is null then
      raise exception 'Para vender a crédito la orden necesita un cliente registrado.';
    end if;
  end if;

  update public.order_invoices set
    status = case when p_send then 'sent' else status end,
    number = case when p_send then coalesce(number, private.next_invoice_number()) else number end,
    version = v_invoice.version + 1,
    owner_id = v_actor,
    client_id = v_order.client_id,
    client_name = coalesce(v_order.client_name, ''),
    client_phone = v_order.client_contact,
    discount = v_discount,
    total = v_subtotal - v_discount,
    payment_plan = v_plan,
    planned_amount = case when v_plan = 'partial' then v_planned end,
    client_location = v_location,
    note = nullif(btrim(coalesce(p_invoice->>'note', '')), ''),
    receipt_file_id = v_receipt,
    previous_order_code = case
      when p_send and v_order.invoice_number is distinct from v_invoice.code then coalesce(v_order.invoice_number, '')
      else previous_order_code end,
    sent_by = case when p_send then v_actor else sent_by end,
    sent_at = case when p_send then now() else sent_at end,
    return_reason = case when p_send then null else return_reason end,
    updated_at = now()
  where id = v_invoice.id returning * into v_invoice;

  if not p_send then return v_invoice; end if;

  perform set_config('app.neonprint_order_command', 'on', true);
  perform set_config('app.neonprint_invoice_command', 'on', true);
  -- No cashier is assigned: the first one who collects it becomes the responsible of Caja.
  update public.orders set
    status = 'in_Quote', quote_id = null, invoice_number = v_invoice.code,
    return_reason = null, returned_to_designer_at = null, updated_at = clock_timestamp(), updated_by = v_actor
  where id = p_order_id;
  update public.order_return_handoffs set acknowledged_at = now(), acknowledged_by = v_actor
  where order_id = p_order_id and acknowledged_at is null;
  perform private.log_invoice_event(p_order_id, 'invoice_sent',
    jsonb_build_object('invoice_id', v_invoice.id, 'invoice_number', v_invoice.code));
  perform public.notify_many(
    (select coalesce(array_agg(p.id), '{}'::uuid[]) from public.profiles p
      where p.role = 'quote' and coalesce(p.employment_status, true) and p.deleted_at is null),
    'order_assigned', 'Nueva factura por cobrar',
    'Factura ' || v_invoice.code || ' de ' || coalesce(nullif(v_invoice.client_name, ''), 'cliente') || '.',
    p_order_id,
    jsonb_build_object('event_kind', 'quote_assigned', 'invoice_id', v_invoice.id, 'invoice_number', v_invoice.code, 'actor_id', v_actor)
  );
  perform set_config('app.neonprint_invoice_command', '', true);
  return v_invoice;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- Void. Without payments, whoever carries the order; with payments, only Administración and before Producción.
-- A draft that was never sent is deleted: it has no number and nobody else saw it.
-- ---------------------------------------------------------------------------------------------------------------------
create function public.void_order_invoice(p_invoice_id uuid, p_expected_version integer, p_reason text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_role text := private.invoice_actor_role();
  v_reason text := left(btrim(coalesce(p_reason, '')), 1000);
  v_order public.orders%rowtype;
  v_invoice public.order_invoices%rowtype;
  v_order_id uuid;
begin
  select i.order_id into v_order_id from public.order_invoices i where i.id = p_invoice_id;
  select * into v_order from public.orders where id = v_order_id for update;
  if not found then raise exception 'La orden de esta factura ya no existe.'; end if;
  select * into v_invoice from public.order_invoices where id = p_invoice_id for update;
  if v_role is distinct from 'admin' and (v_role is null or v_role not in ('designer', 'seller', 'semi_admin')
     or private.invoice_order_owner(v_order) is distinct from v_actor) then
    raise exception 'Solo quien lleva la orden o Administración puede anular la factura.';
  end if;
  if v_invoice.version is distinct from p_expected_version then raise exception 'INVOICE_STALE'; end if;
  if v_invoice.status = 'void' then raise exception 'La factura ya está anulada.'; end if;
  if v_invoice.number is null then
    delete from public.order_invoices where id = p_invoice_id;
    return;
  end if;
  if v_reason = '' then raise exception 'Escribe por qué se anula la factura.'; end if;
  if v_invoice.status in ('partial', 'paid', 'credit') then
    if v_role <> 'admin' then raise exception 'La factura ya tiene un pago: solo Administración puede anularla.'; end if;
    if v_invoice.status = 'credit' then raise exception 'Para anular una factura a crédito, cancela la orden.'; end if;
    if v_order.status <> 'in_Quote' then raise exception 'La orden ya pasó a Producción: su factura no se puede anular.'; end if;
  end if;

  perform set_config('app.neonprint_order_command', 'on', true);
  perform set_config('app.neonprint_invoice_command', 'on', true);
  update public.order_invoices set status = 'void', void_reason = v_reason, voided_by = v_actor, voided_at = now(),
    version = version + 1, updated_at = now()
  where id = p_invoice_id;
  if v_order.status = 'in_Quote' then
    -- The order goes back to whoever carries it, who can make another invoice.
    update public.orders set
      status = case when private.invoice_order_owner(v_order) is not distinct from v_order.designer_id then 'in_Design' else 'Pending' end,
      payment_status = 'Pending_Payment', invoice_payment = null, quote_id = null,
      invoice_number = v_invoice.previous_order_code, updated_at = clock_timestamp(), updated_by = v_actor
    where id = v_order.id;
  elsif v_order.invoice_number = v_invoice.code and v_order.status in ('Pending', 'in_Design') then
    update public.orders set invoice_number = v_invoice.previous_order_code, return_reason = null, returned_to_designer_at = null,
      updated_at = clock_timestamp(), updated_by = v_actor
    where id = v_order.id;
  end if;
  perform private.log_invoice_event(v_order.id, 'invoice_voided',
    jsonb_build_object('invoice_id', v_invoice.id, 'invoice_number', v_invoice.code, 'reason', v_reason));
  if v_invoice.owner_id is distinct from v_actor then
    perform public.notify_many(array_remove(array[v_invoice.owner_id], null), 'order_updated', 'Factura anulada',
      'Administración anuló la factura ' || v_invoice.code || ': ' || v_reason, v_order.id,
      jsonb_build_object('event_kind', 'invoice_voided', 'invoice_id', v_invoice.id, 'invoice_number', v_invoice.code, 'actor_id', v_actor));
  end if;
  perform set_config('app.neonprint_invoice_command', '', true);
end;
$$;

revoke all on function public.save_order_invoice(uuid, jsonb, integer, boolean), public.void_order_invoice(uuid, integer, text) from public, anon;
grant execute on function public.save_order_invoice(uuid, jsonb, integer, boolean), public.void_order_invoice(uuid, integer, text) to authenticated;

-- Caja closes its day by person and by way of paying, and Administración corrects an invoice that was already collected without
-- collecting it again (ADR 0018). What the client paid stays with its date and its person; a refund is one more row, below zero.
-- Reverse: supabase/rollback/20261227120000_cash_count_and_corrections.sql

-- Changes the lines of a function that stays as it is, whatever line endings they were saved with. Stops if they are not there
-- exactly `p_times`.
create function pg_temp.patch(p_function text, p_line text, p_new text, p_times integer default 1) returns void language plpgsql as $$
declare v_def text := replace(pg_get_functiondef(p_function::regprocedure), chr(13), '');
begin
  p_line := replace(p_line, chr(13), '');
  p_new := replace(p_new, chr(13), '');
  if (length(v_def) - length(replace(v_def, p_line, ''))) / length(p_line) <> p_times then
    raise exception 'Could not patch %: %', p_function, left(p_line, 60);
  end if;
  execute replace(v_def, p_line, p_new);
end $$;

-- 1. The payments of a day of Santo Domingo. Those of a voided invoice come marked: they do not count, as in "Cobrado hoy".
create function public.get_cash_count(p_day date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if coalesce(private.invoice_actor_role() not in ('quote', 'admin', 'semi_admin'), true) then
    raise exception 'Solo Caja o Administración puede ver el cuadre del día.';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'amount', p.amount, 'method', p.method, 'reference', p.reference,
      'received_at', p.received_at, 'received_by', p.received_by, 'received_by_name', person.name,
      'invoice_id', i.id, 'invoice_code', i.code, 'billing_code', i.billing_code, 'client_name', i.client_name, 'voided', i.status = 'void'
    ) order by p.received_at, p.id), '[]'::jsonb)
    from public.order_invoice_payments p
    join public.order_invoices i on i.id = p.invoice_id
    left join public.profiles person on person.id = p.received_by
    where p.received_at >= p_day::timestamp at time zone 'America/Santo_Domingo'
      and p.received_at < (p_day + 1)::timestamp at time zone 'America/Santo_Domingo'
  );
end $$;
revoke all on function public.get_cash_count(date) from public, anon;
grant execute on function public.get_cash_count(date) to authenticated;

-- 2. The lines of an invoice, read and checked in one place for both commands.
create function private.write_invoice_items(p_invoice_id uuid, p_items jsonb, p_strict boolean, out subtotal numeric, out lines integer)
language plpgsql security definer set search_path = '' as $$
declare
  v_item jsonb;
  v_description text;
  v_quantity numeric;
  v_price numeric;
begin
  subtotal := 0;
  lines := 0;
  delete from public.order_invoice_items where invoice_id = p_invoice_id;
  for v_item in select value from jsonb_array_elements(p_items) loop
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
    if p_strict and (v_description = '' or v_quantity = 0) then
      raise exception 'Cada línea de la factura necesita descripción y cantidad.';
    end if;
    lines := lines + 1;
    insert into public.order_invoice_items(invoice_id, position, description, quantity, unit_price)
    values (p_invoice_id, lines, v_description, v_quantity, v_price);
    subtotal := subtotal + round(v_quantity * v_price, 2);
  end loop;
  if subtotal > 1000000000 then raise exception 'El total de la factura es demasiado alto.'; end if;
end $$;
revoke all on function private.write_invoice_items(uuid, jsonb, boolean) from public, anon, authenticated;

select pg_temp.patch('public.save_order_invoice(uuid,jsonb,integer,boolean)',
  $s$  delete from public.order_invoice_items where invoice_id = v_invoice.id;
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
$s$,
  $s$  select items.subtotal, items.lines into v_subtotal, v_position from private.write_invoice_items(v_invoice.id, v_items, p_send) items;
$s$);
select pg_temp.patch('public.save_order_invoice(uuid,jsonb,integer,boolean)',
  $s$  v_item jsonb;
  v_position integer := 0;
  v_description text;
  v_quantity numeric;
  v_price numeric;
  v_subtotal numeric := 0;
$s$,
  $s$  v_position integer := 0;
  v_subtotal numeric := 0;
$s$);

-- 3. The correction.
alter table public.order_invoice_payments drop constraint order_invoice_payments_amount_check;
alter table public.order_invoice_payments add constraint order_invoice_payments_amount_check check (amount <> 0);

create function public.correct_collected_invoice(p_invoice_id uuid, p_expected_version integer, p_items jsonb, p_discount numeric,
  p_reason text, p_refund_method text default null) returns public.order_invoices
language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_order public.orders%rowtype;
  v_old public.order_invoices%rowtype;
  v_invoice public.order_invoices%rowtype;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_discount numeric := round(coalesce(p_discount, 0), 2);
  v_subtotal numeric;
  v_total numeric;
  v_refund numeric;
  v_status text;
  v_payment text;
  v_version timestamptz := clock_timestamp();
begin
  if private.invoice_actor_role() is distinct from 'admin' then raise exception 'Solo Administración corrige una factura ya cobrada.'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) > 60 then raise exception 'La factura no es válida.'; end if;
  if v_reason is null then raise exception 'Escribe por qué se corrige la factura.'; end if;
  if char_length(v_reason) > 500 then raise exception 'Explícalo en 500 letras o menos.'; end if;
  select o.* into v_order from public.orders o join public.order_invoices i on i.order_id = o.id where i.id = p_invoice_id for update of o;
  if not found then raise exception 'La orden de esta factura ya no existe.'; end if;
  select * into v_old from public.order_invoices where id = p_invoice_id for update;
  if v_old.version is distinct from p_expected_version then raise exception 'INVOICE_STALE'; end if;
  if v_old.status not in ('partial', 'paid', 'credit') then raise exception 'Esta factura no está cobrada: corrígela como siempre.'; end if;
  if v_order.status = 'cancelled' or v_order.operational_status = 'blocked' then raise exception 'La orden está cancelada o bloqueada.'; end if;

  select items.subtotal into v_subtotal from private.write_invoice_items(p_invoice_id, p_items, true) items;
  if v_discount < 0 or v_discount > v_subtotal then raise exception 'El descuento no puede ser mayor que los productos.'; end if;
  v_total := v_subtotal - v_discount;
  if v_total <= 0 then raise exception 'Agrega al menos un producto con su precio.'; end if;
  v_refund := greatest(v_old.paid - v_total, 0);
  if v_refund > 0 and (p_refund_method is null or p_refund_method not in ('cash', 'card', 'transfer')) then
    raise exception 'Elige cómo se le devuelve el dinero al cliente.';
  end if;
  v_status := case when v_total <= v_old.paid then 'paid' when v_old.status = 'credit' then 'credit' else 'partial' end;
  v_payment := case v_status when 'paid' then 'pagado' when 'credit' then 'credito' else 'parcial' end;
  if v_payment = 'parcial' and v_order.status = 'in_Delivered' then
    raise exception 'La orden ya se entregó y el cliente quedaría debiendo: cobra la diferencia en otra orden.';
  end if;

  perform set_config('app.neonprint_order_command', 'on', true);
  perform set_config('app.neonprint_invoice_command', 'on', true);
  if v_refund > 0 then
    insert into public.order_invoice_payments(invoice_id, amount, method, received_by) values (p_invoice_id, -v_refund, p_refund_method, v_actor);
  end if;
  update public.order_invoices set discount = v_discount, total = v_total, paid = paid - v_refund, status = v_status,
    version = version + 1, updated_at = now()
  where id = p_invoice_id returning * into v_invoice;

  if v_payment <> v_order.payment_status and v_order.payment_status = 'credito' then
    perform private.settle_credit_orders_internal(array[v_order.id],
      (select jsonb_build_object(v_order.id::text, jsonb_build_object('receivable_updated_at', ar.updated_at, 'order_updated_at', v_order.updated_at))
        from public.accounts_receivable ar where ar.order_id = v_order.id), null, null, false);
  elsif v_payment <> v_order.payment_status then
    if v_payment = 'pagado' then
      insert into public.order_events(order_id, actor_id, event_type, new_payment_status, changes)
      values (v_order.id, v_actor, 'cashier_paid_without_receipt', 'pagado', jsonb_build_object('source', 'quote_save_cashier_payment',
        'invoice_number', v_order.invoice_number, 'payment_version', extract(epoch from v_version), 'payment_transaction_id', txid_current()));
    end if;
    perform set_config('app.neonprint_invoice_correction', v_order.id::text, true);
    update public.orders set payment_status = v_payment, updated_at = v_version, updated_by = v_actor where id = v_order.id;
    perform set_config('app.neonprint_invoice_correction', '', true);
  end if;

  perform private.log_invoice_event(v_order.id, 'invoice_corrected', jsonb_build_object('invoice_id', p_invoice_id, 'invoice_number', v_invoice.code,
    'reason', v_reason || ' (RD$ ' || to_char(v_old.total, 'FM999,999,999,990.00') || ' → RD$ ' || to_char(v_total, 'FM999,999,999,990.00')
      || case when v_refund > 0 then ', se devolvieron RD$ ' || to_char(v_refund, 'FM999,999,999,990.00') else '' end || ')'));
  -- Only who follows the money: Producción does not see prices.
  perform public.notify_many(
    array(select distinct person.id from unnest(array[v_order.quote_id, v_invoice.owner_id, v_order.seller_id]) as person(id)
      where person.id is not null and person.id <> v_actor),
    'order_updated', 'Factura corregida', 'Administración corrigió la factura ' || v_invoice.code || ' de ' || coalesce(nullif(v_invoice.client_name, ''), 'cliente')
      || ': RD$ ' || to_char(v_old.total, 'FM999,999,999,990.00') || ' → RD$ ' || to_char(v_total, 'FM999,999,999,990.00') || '. '
      || case when v_refund > 0 then 'Se devolvieron RD$ ' || to_char(v_refund, 'FM999,999,999,990.00') || '. '
        when v_invoice.balance > 0 then 'Queda por cobrar RD$ ' || to_char(v_invoice.balance, 'FM999,999,999,990.00') || '. ' else '' end || v_reason,
    v_order.id, jsonb_build_object('event_kind', 'invoice_corrected', 'event_id', gen_random_uuid(), 'invoice_id', p_invoice_id,
      'invoice_number', v_invoice.code, 'actor_id', v_actor));
  perform set_config('app.neonprint_invoice_command', '', true);
  return v_invoice;
end $$;
revoke all on function public.correct_collected_invoice(uuid, integer, jsonb, numeric, text, text) from public, anon;
grant execute on function public.correct_collected_invoice(uuid, integer, jsonb, numeric, text, text) to authenticated;

-- The rules of the orders accept it: what was paid can owe again only by a correction, and Administración can close a credit.
select pg_temp.patch('public.enforce_order_payment_lifecycle()',
  $s$      and not v_partial_resolution then
$s$,
  $s$      and not v_partial_resolution
      and not (current_setting('app.neonprint_invoice_correction', true) = old.id::text and public.current_profile_is_admin()) then
$s$);
select pg_temp.patch('private.settle_credit_orders_internal(uuid[],jsonb,text,text,boolean)',
  $s$select 1 from public.profiles p where p.id = v_actor and p.role = 'quote'
$s$,
  $s$select 1 from public.profiles p where p.id = v_actor and p.role in ('quote', 'admin')
$s$);
select pg_temp.patch('private.is_shared_credit_settlement(public.orders,public.orders)',
  $s$where p.id = auth.uid() and p.role = 'quote'
$s$,
  $s$where p.id = auth.uid() and p.role in ('quote', 'admin')
$s$);

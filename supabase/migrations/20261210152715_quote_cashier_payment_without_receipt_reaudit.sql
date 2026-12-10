-- Restore the version-bound Caja audit path for paid orders without an image.
-- Keep the latest RPC's authorization, invoice, transition and credit guards.
create or replace function public.quote_save_cashier_payment(
  p_order_id uuid,
  p_invoice_number text,
  p_payment_status text,
  p_expected_updated_at timestamptz
)
returns public.orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_order public.orders%rowtype;
  v_updated public.orders%rowtype;
  v_invoice_number text;
  v_invoice_payment text;
  v_receipt_verified boolean := false;
  v_payment_version timestamptz := clock_timestamp();
begin
  select p.role into v_role from public.profiles p
  where p.id = v_actor and coalesce(p.employment_status, true) and p.deleted_at is null;
  if v_actor is null or v_role is null or v_role not in ('quote', 'admin') then raise exception 'Solo Caja o Administración puede actualizar pagos.'; end if;
  select o.* into v_order from public.orders o where o.id = p_order_id for update;
  if not found then raise exception 'La orden no existe.'; end if;
  if p_expected_updated_at is null or v_order.updated_at is distinct from p_expected_updated_at then raise exception 'ORDER_STALE'; end if;
  if v_role <> 'admin' and v_order.quote_id is distinct from v_actor then raise exception 'Solo la Caja responsable puede actualizar este pago.'; end if;
  if v_order.status <> 'in_Quote' or coalesce(v_order.is_archived, false)
     or coalesce(v_order.is_archived_admin, false) or coalesce(v_order.is_archived_designer, false)
     or coalesce(v_order.is_archived_quote, false) or coalesce(v_order.is_archived_production, false)
     or coalesce(v_order.is_archived_delivery, false) or v_order.operational_status = 'blocked' then
    raise exception 'La orden no está disponible para Caja.';
  end if;
  if p_payment_status is null or p_payment_status not in ('parcial', 'pagado', 'credito') then raise exception 'Selecciona un estado de pago válido.'; end if;
  if (v_order.payment_status = 'parcial' and p_payment_status not in ('parcial', 'pagado'))
     or (v_order.payment_status = 'pagado' and p_payment_status <> 'pagado')
     or (v_order.payment_status = 'credito' and p_payment_status <> 'credito') then
    raise exception 'Transición de pago no permitida.';
  end if;
  v_invoice_number := nullif(btrim(coalesce(v_order.invoice_number, '')), '');
  if v_invoice_number is null or nullif(btrim(coalesce(p_invoice_number, '')), '') is distinct from v_invoice_number then
    raise exception 'Guarda primero el código de facturación antes de registrar el pago.';
  end if;
  if p_payment_status = 'credito' and v_order.client_id is null then raise exception 'Para aprobar crédito debes tener un cliente registrado.'; end if;
  if p_payment_status = 'pagado' then
    v_receipt_verified := public.quote_has_uploaded_payment_receipt(p_order_id, v_order.invoice_payment);
    if v_receipt_verified then v_invoice_payment := v_order.invoice_payment; else v_invoice_payment := null; end if;
  end if;

  perform pg_catalog.set_config('app.neonprint_order_command', 'on', true);
  if p_payment_status = 'pagado' and not v_receipt_verified then
    insert into public.order_events(order_id, actor_id, event_type, new_payment_status, changes)
    values (p_order_id, v_actor, 'cashier_paid_without_receipt', 'pagado',
      pg_catalog.jsonb_build_object(
        'source', 'quote_save_cashier_payment',
        'invoice_number', v_invoice_number,
        'payment_version', extract(epoch from v_payment_version)
      ));
  end if;

  update public.orders o set
    payment_status = p_payment_status,
    invoice_payment = case when p_payment_status = 'pagado' then v_invoice_payment else null end,
    updated_at = v_payment_version,
    updated_by = v_actor
  where o.id = p_order_id returning o.* into v_updated;

  if p_payment_status = 'credito' then
    insert into public.accounts_receivable(order_id, client_id, invoice_number, status, issued_at, created_by)
    values (p_order_id, v_updated.client_id, v_invoice_number, 'open', pg_catalog.now(), v_actor)
    on conflict (order_id) do update set client_id = excluded.client_id, invoice_number = excluded.invoice_number,
      status = 'open', updated_at = pg_catalog.now();
  end if;
  insert into public.order_events(order_id, actor_id, event_type, old_payment_status, new_payment_status, changes)
  values (p_order_id, v_actor, case when p_payment_status = 'credito' then 'credit_granted' else 'payment_confirmed' end,
    v_order.payment_status, v_updated.payment_status,
    pg_catalog.jsonb_build_object('invoice_number', v_invoice_number, 'receipt_verified', v_receipt_verified,
      'cashier_without_receipt', p_payment_status = 'pagado' and not v_receipt_verified));
  return v_updated;
end;
$$;

revoke all on function public.quote_save_cashier_payment(uuid, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.quote_save_cashier_payment(uuid, text, text, timestamptz) to authenticated;

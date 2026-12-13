-- Keep invoice assignment separate from payment and make credit settlement
-- without a verified receipt auditable at the exact order version.
create or replace function public.cashier_paid_without_receipt_is_current(
  p_order_id uuid,
  p_invoice_number text,
  p_payment_version timestamptz
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_payment_version is not null
    and exists (
      select 1
      from public.order_events e
      join public.profiles actor on actor.id = e.actor_id
      where e.order_id = p_order_id
        and e.event_type = 'cashier_paid_without_receipt'
        and e.new_payment_status = 'pagado'
        and e.changes->>'source' in (
          'quote_save_cashier_payment',
          'quote_resolve_production_partial_payment_cashier',
          'settle_credit_orders'
        )
        and e.changes->>'invoice_number' = nullif(btrim(coalesce(p_invoice_number, '')), '')
        and e.changes->'payment_version' = pg_catalog.to_jsonb(extract(epoch from p_payment_version))
        and actor.role in ('quote', 'admin')
    );
$$;

revoke all on function public.cashier_paid_without_receipt_is_current(uuid, text, timestamptz)
  from public, anon, authenticated;

-- Financial proof is version-bound, while ordinary order progression is not a
-- new payment operation. Keep the invoice/status guards for every write, but
-- only recheck receipt/proof on paid creation, transition, or financial edits.
create or replace function public.enforce_invoice_assignment_lifecycle()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_requested_mode text := nullif(lower(btrim(coalesce(current_setting('app.neonprint_invoice_assignment_mode', true), ''))), '');
  v_is_cashier boolean;
  v_has_code boolean;
  v_is_admin boolean := public.current_profile_is_admin();
  v_financial_write boolean := false;
  v_requires_payment_proof boolean := false;
  v_has_verified_receipt boolean := false;
begin
  if tg_op = 'INSERT' and v_requested_mode in ('seller', 'cashier') then new.invoice_assignment_mode := v_requested_mode; end if;
  if coalesce(new.invoice_assignment_mode, 'seller') not in ('seller', 'cashier') then raise exception 'Responsabilidad de facturación inválida.'; end if;
  if tg_op = 'UPDATE' and new.invoice_assignment_mode is distinct from old.invoice_assignment_mode and not v_is_admin then raise exception 'Solo Administración puede cambiar la responsabilidad de facturación.'; end if;

  v_is_cashier := public.order_requires_invoice_code(new.invoice_assignment_mode);
  v_has_code := nullif(btrim(coalesce(new.invoice_number, '')), '') is not null;
  if tg_op = 'INSERT' then
    if not v_is_cashier and not v_has_code then raise exception 'El número de facturación es requerido.'; end if;
    v_requires_payment_proof := new.payment_status = 'pagado';
  else
    v_financial_write := new.payment_status is distinct from old.payment_status
      or new.invoice_number is distinct from old.invoice_number
      or new.invoice_payment is distinct from old.invoice_payment;
    v_requires_payment_proof := new.payment_status = 'pagado' and v_financial_write;
  end if;

  if v_requires_payment_proof then
    if v_requires_payment_proof and not v_has_code then
      raise exception 'La orden pagada requiere un código de facturación.';
    end if;
    v_has_verified_receipt := public.quote_has_uploaded_payment_receipt(new.id, new.invoice_payment);
    if not v_has_verified_receipt then
      if tg_op = 'UPDATE' and new.updated_at is not distinct from old.updated_at then
        raise exception 'La versión financiera debe actualizarse para registrar un nuevo pago.';
      end if;
      if not public.order_has_cashier_confirmable_payment(new.id, new.invoice_number, new.invoice_payment, new.updated_at) then
        raise exception 'Para marcar la orden como pagada debes registrar el código de facturación y adjuntar un comprobante verificado o completar el pago desde Caja.';
      end if;
    end if;
  end if;

  if v_is_cashier and new.payment_status = 'credito' and not v_has_code then raise exception 'Caja debe registrar el código de facturación antes de aprobar crédito.'; end if;
  if v_is_cashier and new.status in ('in_Production', 'in_Termination', 'in_Completed', 'in_Delivered') and not v_has_code then raise exception 'Caja debe registrar el código de facturación antes de continuar la orden.'; end if;
  return new;
end;
$$;

-- The signature remains compatible with callers, but the supplied code must
-- already have been saved through quote_assign_invoice_code while pending.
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
    if not v_receipt_verified then
      raise exception 'Para confirmar el pago debes adjuntar un comprobante verificado.';
    end if;
    v_invoice_payment := v_order.invoice_payment;
  end if;

  perform pg_catalog.set_config('app.neonprint_order_command', 'on', true);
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

-- Own the effective implementation instead of delegating to the legacy body,
-- whose min(uuid) aggregate is unsupported on the project's PostgreSQL 17.
-- Preserve its NULL-ignoring common-client aggregate via text, and retain the
-- assigned-Caja wrapper guards. All work and proof remain one transaction.
create or replace function public.settle_credit_orders(
  p_order_ids uuid[],
  p_notes text default null,
  p_receipt_url text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_order_ids uuid[];
  v_client_id uuid;
  v_count integer;
  v_order record;
  v_invoice_payment text;
  v_notes text := nullif(pg_catalog.btrim(coalesce(p_notes, '')), '');
  v_receipt_url text := nullif(pg_catalog.btrim(coalesce(p_receipt_url, '')), '');
  v_payment_version timestamptz := pg_catalog.now();
begin
  select p.role into v_role from public.profiles p
  where p.id = v_actor and coalesce(p.employment_status, true) and p.deleted_at is null;
  if v_actor is null or v_role is distinct from 'quote' then raise exception 'Solo Caja puede cerrar seguimientos de crédito.'; end if;

  select coalesce(pg_catalog.array_agg(distinct requested.id), '{}'::uuid[])
    into v_order_ids from unnest(coalesce(p_order_ids, '{}'::uuid[])) requested(id)
    where requested.id is not null;
  if pg_catalog.cardinality(v_order_ids) = 0 then raise exception 'Debes seleccionar al menos una orden pendiente.'; end if;

  perform 1 from public.orders o where o.id = any(v_order_ids) order by o.id for update;
  perform 1 from public.accounts_receivable ar where ar.order_id = any(v_order_ids) order by ar.order_id for update;

  select pg_catalog.count(*) into v_count
  from public.orders o
  where o.id = any(v_order_ids) and o.quote_id = v_actor and o.payment_status = 'credito'
    and o.status <> 'cancelled' and not coalesce(o.is_archived, false)
    and not coalesce(o.is_archived_admin, false) and not coalesce(o.is_archived_quote, false)
    and o.operational_status is distinct from 'blocked';
  if v_count <> pg_catalog.cardinality(v_order_ids) then
    raise exception 'Solo el responsable asignado de Caja puede cerrar créditos abiertos de sus órdenes.';
  end if;

  select min(ar.client_id::text)::uuid, pg_catalog.count(*)
    into v_client_id, v_count
  from public.accounts_receivable ar
  join public.orders o on o.id = ar.order_id
  where ar.order_id = any(v_order_ids)
    and ar.status = 'open'
    and o.payment_status = 'credito'
    and o.status <> 'cancelled';
  if v_count <> pg_catalog.cardinality(v_order_ids) then
    raise exception 'Todas las órdenes deben tener un seguimiento de crédito abierto.';
  end if;

  if exists (
    select 1 from public.accounts_receivable ar
    where ar.order_id = any(v_order_ids) and ar.client_id is distinct from v_client_id
  ) then
    raise exception 'Solo puedes cerrar órdenes pendientes del mismo cliente.';
  end if;

  -- Validate a supplied URL against every order before the first write. For
  -- NULL/blank input, inspect stored references now; the mutation loop below
  -- retains only order-specific verified references and clears all others.
  for v_order in
    select o.id, o.invoice_payment
    from public.orders o where o.id = any(v_order_ids) order by o.id
  loop
    if v_receipt_url is not null then
      if not public.quote_has_uploaded_payment_receipt(v_order.id, v_receipt_url) then
        raise exception 'El comprobante no es válido para todas las órdenes seleccionadas.';
      end if;
    else
      perform public.quote_has_uploaded_payment_receipt(v_order.id, v_order.invoice_payment);
    end if;
  end loop;

  perform pg_catalog.set_config('app.neonprint_order_command', 'on', true);

  update public.accounts_receivable
  set status = 'resolved',
      resolved_at = pg_catalog.now(),
      resolved_by = v_actor,
      resolution_note = v_notes,
      updated_at = pg_catalog.now()
  where order_id = any(v_order_ids) and status = 'open';

  for v_order in
    select o.id, o.invoice_number, o.invoice_payment, o.payment_status
    from public.orders o where o.id = any(v_order_ids) order by o.id
  loop
    if v_receipt_url is not null then
      v_invoice_payment := v_receipt_url;
    elsif public.quote_has_uploaded_payment_receipt(v_order.id, v_order.invoice_payment) then
      v_invoice_payment := v_order.invoice_payment;
    else
      v_invoice_payment := null;
    end if;

    if v_invoice_payment is null then
      insert into public.order_events(order_id, actor_id, event_type, new_payment_status, changes)
      values (v_order.id, v_actor, 'cashier_paid_without_receipt', 'pagado',
        pg_catalog.jsonb_build_object('source', 'settle_credit_orders',
          'invoice_number', nullif(btrim(coalesce(v_order.invoice_number, '')), ''),
          'payment_version', extract(epoch from v_payment_version)));
    end if;

    update public.orders
    set payment_status = 'pagado',
        invoice_payment = v_invoice_payment,
        updated_at = v_payment_version,
        updated_by = v_actor
    where id = v_order.id;

    insert into public.order_events (order_id, actor_id, event_type, old_payment_status, new_payment_status, changes)
    values (v_order.id, v_actor, 'credit_resolved', 'credito', 'pagado',
      pg_catalog.jsonb_build_object('client_id', v_client_id, 'notes', v_notes));
  end loop;

  return pg_catalog.jsonb_build_object(
    'resolved_order_ids', v_order_ids,
    'resolved_count', pg_catalog.cardinality(v_order_ids)
  );
end;
$$;

revoke all on function public.settle_credit_orders(uuid[], text, text) from public, anon;
grant execute on function public.settle_credit_orders(uuid[], text, text) to authenticated;

-- Keep production authorization compatible with existing callers while using
-- the exact audited financial version for receipt-free payments. Nonfinancial
-- edits may advance orders.updated_at without invalidating the payment proof.
create or replace function public.authorize_order_for_production(
  p_order_id uuid,
  p_expected_updated_at timestamptz
) returns public.orders
language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_profile_role text;
  v_order public.orders%rowtype;
  v_updated public.orders%rowtype;
  v_asset_role text;
  v_paid_payment_version timestamptz;
begin
  select p.role into v_profile_role
  from public.profiles p
  where p.id = v_actor and coalesce(p.employment_status, true) and p.deleted_at is null;
  if v_actor is null or v_profile_role is null or v_profile_role not in ('quote', 'admin') then
    raise exception 'Solo Caja o Administración pueden autorizar Producción.';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'La orden no existe.'; end if;
  if p_expected_updated_at is null or v_order.updated_at is distinct from p_expected_updated_at then
    raise exception 'ORDER_STALE';
  end if;
  if v_profile_role <> 'admin' and v_order.quote_id is distinct from v_actor then
    raise exception 'Solo la Caja responsable puede autorizar esta orden.';
  end if;
  if v_order.status <> 'in_Quote' or coalesce(v_order.is_archived, false)
     or coalesce(v_order.is_archived_admin, false) or coalesce(v_order.is_archived_designer, false)
     or coalesce(v_order.is_archived_quote, false) or coalesce(v_order.is_archived_production, false)
     or coalesce(v_order.is_archived_delivery, false) or v_order.operational_status = 'blocked' then
    raise exception 'La orden no está disponible para autorizar Producción.';
  end if;
  if v_order.payment_status not in ('pagado', 'parcial', 'credito') then
    raise exception 'El pago debe estar pagado, parcial o a crédito antes de autorizar Producción.';
  end if;

  if v_order.payment_status = 'pagado' then
    if nullif(btrim(coalesce(v_order.invoice_number, '')), '') is null then
      raise exception 'El pago confirmado requiere código de facturación y comprobante verificado o pago registrado por Caja.';
    end if;
    if v_order.invoice_payment is not null then
      if not public.quote_has_uploaded_payment_receipt(v_order.id, v_order.invoice_payment) then
        raise exception 'El comprobante registrado no es válido para esta orden.';
      end if;
    elsif v_order.invoice_payment is null then
      select case
        when e.changes->>'payment_version' ~ '^[0-9]+(\.[0-9]+)?$'
          then pg_catalog.to_timestamp((e.changes->>'payment_version')::double precision)
        else null
      end
      into v_paid_payment_version
      from public.order_events e
      join public.profiles actor on actor.id = e.actor_id
      where e.order_id = v_order.id
        and e.event_type = 'cashier_paid_without_receipt'
        and e.new_payment_status = 'pagado'
        and e.changes->>'source' in (
          'quote_save_cashier_payment',
          'quote_resolve_production_partial_payment_cashier',
          'settle_credit_orders'
        )
        and e.changes->>'invoice_number' = nullif(btrim(coalesce(v_order.invoice_number, '')), '')
        and e.changes->>'payment_version' ~ '^[0-9]+(\.[0-9]+)?$'
        and actor.role in ('quote', 'admin')
      order by case
        when e.changes->>'payment_version' ~ '^[0-9]+(\.[0-9]+)?$'
          then (e.changes->>'payment_version')::numeric
        else null
      end desc
      limit 1;

      if not public.order_has_cashier_confirmable_payment(v_order.id, v_order.invoice_number, v_order.invoice_payment, v_paid_payment_version) then
        raise exception 'El pago confirmado requiere código de facturación y comprobante verificado o pago registrado por Caja.';
      end if;
    end if;
  end if;

  v_asset_role := case when v_order.order_design_type = 'EXTERNAL_DESING' then 'client_source' else 'internal_deliverable' end;
  if not exists (
    select 1 from public.order_production_files f
    join public.production_areas a on a.code = f.production_area_code and a.is_active = true
    where f.order_id = p_order_id and f.design_asset_role = v_asset_role
  ) then
    raise exception 'La orden requiere al menos un archivo activo clasificado para Producción.';
  end if;
  if exists (
    select 1 from public.order_production_files f
    left join public.production_areas a on a.code = f.production_area_code and a.is_active = true
    where f.order_id = p_order_id and f.design_asset_role = v_asset_role
      and (a.code is null or coalesce(cardinality(f.material_names), 0) = 0
        or nullif(btrim(coalesce(f.termination_name, '')), '') is null)
  ) then
    raise exception 'Cada archivo activo requiere área activa, materiales y terminación válidos antes de autorizar Producción.';
  end if;
  if v_order.production_authorized_at is not null then return v_order; end if;

  perform pg_catalog.set_config('app.neonprint_order_command', 'on', true);
  perform pg_catalog.set_config('app.neonprint_production_authorization', 'on', true);
  update public.orders
  set production_authorized_at = now(), production_authorized_by = v_actor,
      updated_at = now(), updated_by = v_actor
  where id = p_order_id returning * into v_updated;
  insert into public.order_events(order_id, actor_id, event_type, changes)
  values (p_order_id, v_actor, 'production_authorized', pg_catalog.jsonb_build_object('payment_status', v_updated.payment_status));
  perform public.notify_many(
    array_remove(array[
      case when v_updated.order_design_type = 'INTERNAL_DESING' or (v_updated.order_design_type = 'EXTERNAL_DESING' and v_updated.created_by = v_updated.designer_id) then v_updated.designer_id else null end,
      case when v_updated.order_design_type = 'EXTERNAL_DESING' and v_updated.created_by is distinct from v_updated.designer_id then coalesce(v_updated.seller_id, v_updated.created_by) else null end,
      v_actor
    ], null),
    'order_assigned', 'Orden autorizada para Producción',
    'La orden #' || substring(p_order_id::text, 1, 8) || ' fue autorizada y está lista para que el responsable operativo la envíe a Producción.', p_order_id,
    pg_catalog.jsonb_build_object('event_kind', 'production_authorized', 'status', v_updated.status, 'authorized_by', v_actor)
  );
  return v_updated;
end;
$$;

revoke all on function public.authorize_order_for_production(uuid, timestamptz) from public, anon;
grant execute on function public.authorize_order_for_production(uuid, timestamptz) to authenticated;

notify pgrst, 'reload schema';

-- Invoices of an order (ADR 0009), part 2 of 3: the switch, Caja, the lists and what keeps the order and its invoice together.
-- The reverse step is supabase/rollback/20261225190000_order_invoices.sql.

-- ---------------------------------------------------------------------------------------------------------------------
-- Pieces shared by the commands
-- ---------------------------------------------------------------------------------------------------------------------
create function private.invoice_actor_role() returns text
language sql stable security definer set search_path = ''
as $$
  select p.role from public.profiles p
  where p.id = auth.uid() and coalesce(p.employment_status, true) and p.deleted_at is null;
$$;

-- Whoever carries the order: the designer, or Ventas when the client brought the design.
create function private.invoice_order_owner(p_order public.orders) returns uuid
language sql stable set search_path = ''
as $$
  select case
    when p_order.order_design_type = 'EXTERNAL_DESING' and p_order.created_by is distinct from p_order.designer_id
      then coalesce(p_order.seller_id, p_order.created_by)
    else p_order.designer_id
  end;
$$;

create function private.invoice_order_is_open(p_order public.orders) returns boolean
language sql immutable set search_path = ''
as $$
  select p_order.operational_status is distinct from 'blocked'
    and not coalesce(p_order.is_archived, false) and not coalesce(p_order.is_archived_admin, false)
    and not coalesce(p_order.is_archived_designer, false) and not coalesce(p_order.is_archived_quote, false)
    and not coalesce(p_order.is_archived_production, false) and not coalesce(p_order.is_archived_delivery, false);
$$;

-- The next number. The lock makes two invoices sent at once wait for each other, so numbers never repeat nor skip.
create function private.next_invoice_number() returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_number integer;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('neonprint-invoice-number', 0));
  select greatest(coalesce(max(i.number), 1000), 1000) + 1 into v_number from public.order_invoices i;
  -- Codes written by hand before the invoices existed are respected.
  while exists (select 1 from public.orders o where upper(btrim(o.invoice_number)) = 'F-' || v_number::text) loop
    v_number := v_number + 1;
  end loop;
  return v_number;
end;
$$;

-- An event of the order. Without amounts: Producción reads these events too.
create function private.log_invoice_event(p_order_id uuid, p_event text, p_changes jsonb) returns void
language sql security definer set search_path = ''
as $$
  insert into public.order_events(order_id, actor_id, event_type, changes)
  values (p_order_id, auth.uid(), p_event, p_changes);
$$;

revoke all on function private.invoice_actor_role(), private.invoice_order_owner(public.orders),
  private.invoice_order_is_open(public.orders), private.next_invoice_number(),
  private.log_invoice_event(uuid, text, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------------
-- The switch
-- ---------------------------------------------------------------------------------------------------------------------
create function public.invoice_flow_enabled() returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce((select c.enabled from public.invoice_flow_changes c order by c.id desc limit 1), false);
$$;

create function public.set_invoice_flow(p_enabled boolean) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  v_recipient uuid;
begin
  if private.invoice_actor_role() is distinct from 'admin' then
    raise exception 'Solo Administración puede cambiar la forma de trabajar.';
  end if;
  if p_enabled is null then raise exception 'Indica si se trabaja con facturas.'; end if;
  if p_enabled = public.invoice_flow_enabled() then return p_enabled; end if;
  insert into public.invoice_flow_changes(enabled, changed_by) values (p_enabled, auth.uid());

  -- The open screens read it again.
  for v_recipient in
    select p.id from public.profiles p
    where p.role in ('admin', 'semi_admin', 'seller', 'designer', 'quote')
      and coalesce(p.employment_status, true) and p.deleted_at is null
  loop
    begin
      perform realtime.send(
        jsonb_build_object('operation', 'RECONCILE', 'changed_at', clock_timestamp()),
        'order_changed', 'orders:user:' || v_recipient::text, true
      );
    exception when others then
      raise warning 'Could not broadcast the invoice switch: %', sqlerrm;
    end;
  end loop;
  return p_enabled;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- Caja: collect. The first payment also authorizes Producción.
-- p_mode: 'full' (everything that is left), 'partial' (p_amount) or 'credit' (the rest stays as a credit; p_amount is optional).
-- ---------------------------------------------------------------------------------------------------------------------
create function public.collect_order_invoice(
  p_invoice_id uuid, p_expected_version integer, p_mode text, p_amount numeric default null,
  p_method text default null, p_reference text default null, p_fiscal_number text default null
) returns public.order_invoices
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_order public.orders%rowtype;
  v_invoice public.order_invoices%rowtype;
  v_order_id uuid;
  v_first boolean;
  v_amount numeric;
  v_target text;
  v_version timestamptz := clock_timestamp();
begin
  if private.invoice_actor_role() is distinct from 'quote' then raise exception 'Solo Caja puede cobrar facturas.'; end if;
  -- The order is always locked before its invoice, as in the other commands.
  select i.order_id into v_order_id from public.order_invoices i where i.id = p_invoice_id;
  select * into v_order from public.orders where id = v_order_id for update;
  if not found then raise exception 'La orden de esta factura ya no existe.'; end if;
  select * into v_invoice from public.order_invoices where id = p_invoice_id for update;
  if v_invoice.version is distinct from p_expected_version then raise exception 'INVOICE_STALE'; end if;
  if v_invoice.status not in ('sent', 'partial', 'credit') then raise exception 'Esta factura ya no se puede cobrar.'; end if;
  if v_order.operational_status = 'blocked' then raise exception 'La orden está bloqueada.'; end if;

  v_first := v_invoice.status = 'sent';
  if v_first and (v_order.status <> 'in_Quote' or not private.invoice_order_is_open(v_order)
     or v_order.payment_status <> 'Pending_Payment') then
    raise exception 'La orden no está disponible para Caja.';
  end if;

  if p_mode is null or p_mode not in ('full', 'partial', 'credit') then raise exception 'Elige cómo paga el cliente.'; end if;
  if p_mode = 'credit' and v_invoice.status = 'credit' then p_mode := 'partial'; end if;
  v_amount := case when p_mode = 'full' then v_invoice.balance else round(coalesce(p_amount, 0), 2) end;
  if p_mode <> 'full' and v_amount >= v_invoice.balance then
    raise exception 'El monto debe ser menor que lo que queda por pagar.';
  end if;
  if v_amount < 0 or (p_mode = 'partial' and v_amount = 0) then raise exception 'Escribe el monto recibido.'; end if;
  if v_amount > 0 and (p_method is null or p_method not in ('cash', 'card', 'transfer')) then
    raise exception 'Elige la forma de pago.';
  end if;
  if p_mode = 'credit' and v_order.client_id is null then
    raise exception 'Para vender a crédito la orden necesita un cliente registrado.';
  end if;
  if p_mode = 'credit' and not v_first and v_order.status not in ('in_Production', 'in_Termination', 'in_Completed') then
    raise exception 'El resto se puede pasar a crédito cuando la orden esté en Producción.';
  end if;

  perform set_config('app.neonprint_order_command', 'on', true);
  perform set_config('app.neonprint_invoice_command', 'on', true);

  if v_amount > 0 then
    insert into public.order_invoice_payments(invoice_id, amount, method, reference, received_by)
    values (p_invoice_id, v_amount, p_method, nullif(btrim(coalesce(p_reference, '')), ''), v_actor);
  end if;
  update public.order_invoices set
    paid = paid + v_amount,
    status = case
      when p_mode = 'full' then 'paid'
      when p_mode = 'credit' or v_invoice.status = 'credit' then 'credit'
      else 'partial' end,
    fiscal_number = coalesce(nullif(btrim(coalesce(p_fiscal_number, '')), ''), fiscal_number),
    authorized_by = case when v_first then v_actor else authorized_by end,
    authorized_at = case when v_first then now() else authorized_at end,
    version = version + 1, updated_at = now()
  where id = p_invoice_id returning * into v_invoice;

  v_target := case v_invoice.status when 'paid' then 'pagado' when 'credit' then 'credito' else 'parcial' end;
  if v_target = v_order.payment_status then
    -- One more payment of the same partial or credit: the order does not change.
    perform private.log_invoice_event(v_order.id, 'invoice_payment_added',
      jsonb_build_object('invoice_id', v_invoice.id, 'invoice_number', v_invoice.code));
  elsif v_order.payment_status = 'credito' then
    -- A credit is closed by its own audited command.
    perform private.settle_credit_orders_internal(
      array[v_order.id],
      (select jsonb_build_object(v_order.id::text, jsonb_build_object(
          'receivable_updated_at', ar.updated_at, 'order_updated_at', v_order.updated_at))
        from public.accounts_receivable ar where ar.order_id = v_order.id),
      null, null, false);
  else
    if v_target = 'pagado' then
      -- The proof the orders ask for before they accept a payment without an uploaded receipt.
      insert into public.order_events(order_id, actor_id, event_type, new_payment_status, changes)
      values (v_order.id, v_actor, 'cashier_paid_without_receipt', 'pagado', jsonb_build_object(
        'source', 'quote_save_cashier_payment', 'invoice_number', v_invoice.code,
        'payment_version', extract(epoch from v_version), 'payment_transaction_id', txid_current()));
    end if;
    if not v_first and v_target = 'credito' then
      -- The orders only let their responsible of Caja turn a partial payment into a credit after Producción.
      if v_order.quote_id is distinct from v_actor then
        update public.orders set quote_id = v_actor, updated_at = v_version, updated_by = v_actor where id = v_order.id;
      end if;
      perform set_config('app.neonprint_production_partial_resolution', v_order.id::text, true);
    end if;
    if v_first then perform set_config('app.neonprint_production_authorization', 'on', true); end if;
    update public.orders set
      payment_status = v_target,
      invoice_number = v_invoice.code,
      invoice_payment = null,
      quote_id = case when v_first then v_actor else quote_id end,
      production_authorized_at = case when v_first then now() else production_authorized_at end,
      production_authorized_by = case when v_first then v_actor else production_authorized_by end,
      updated_at = v_version, updated_by = v_actor
    where id = v_order.id;
    perform set_config('app.neonprint_production_authorization', '', true);
    perform set_config('app.neonprint_production_partial_resolution', '', true);
    insert into public.order_events(order_id, actor_id, event_type, old_payment_status, new_payment_status, changes)
    values (v_order.id, v_actor, case when v_target = 'credito' then 'credit_granted' else 'payment_confirmed' end,
      v_order.payment_status, v_target, jsonb_build_object('invoice_number', v_invoice.code, 'invoice_id', v_invoice.id));
  end if;

  if v_first then
    insert into public.order_events(order_id, actor_id, event_type, changes)
    values (v_order.id, v_actor, 'production_authorized',
      jsonb_build_object('payment_status', v_target, 'invoice_id', v_invoice.id, 'invoice_number', v_invoice.code));
    perform public.notify_many(
      array_remove(array[v_invoice.owner_id], null), 'order_assigned', 'Factura autorizada',
      'Caja autorizó la factura ' || v_invoice.code || ' de ' || coalesce(nullif(v_invoice.client_name, ''), 'cliente')
        || '. Ya puedes enviar la orden a Producción.',
      v_order.id,
      jsonb_build_object('event_kind', 'production_authorized', 'invoice_id', v_invoice.id, 'invoice_number', v_invoice.code,
        'authorized_by', v_actor));
    perform public.notify_many(
      array_remove(array_remove(array[v_order.seller_id], null), v_invoice.owner_id), 'order_updated', 'Factura autorizada',
      'Caja autorizó la factura ' || v_invoice.code || ' de ' || coalesce(nullif(v_invoice.client_name, ''), 'cliente') || '.',
      v_order.id,
      jsonb_build_object('event_kind', 'invoice_authorized', 'invoice_id', v_invoice.id, 'invoice_number', v_invoice.code,
        'authorized_by', v_actor));
  end if;
  perform set_config('app.neonprint_invoice_command', '', true);
  return v_invoice;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- Caja: give the invoice back to be corrected. Only while nothing was collected.
-- ---------------------------------------------------------------------------------------------------------------------
create function public.return_order_invoice(p_invoice_id uuid, p_expected_version integer, p_reason text)
returns public.order_invoices
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_reason text := left(btrim(coalesce(p_reason, '')), 1000);
  v_order public.orders%rowtype;
  v_invoice public.order_invoices%rowtype;
  v_order_id uuid;
begin
  if private.invoice_actor_role() is distinct from 'quote' then raise exception 'Solo Caja puede devolver facturas.'; end if;
  if v_reason = '' then raise exception 'Escribe el motivo de la devolución.'; end if;
  select i.order_id into v_order_id from public.order_invoices i where i.id = p_invoice_id;
  select * into v_order from public.orders where id = v_order_id for update;
  if not found then raise exception 'La orden de esta factura ya no existe.'; end if;
  select * into v_invoice from public.order_invoices where id = p_invoice_id for update;
  if v_invoice.version is distinct from p_expected_version then raise exception 'INVOICE_STALE'; end if;
  if v_invoice.status <> 'sent' or v_order.status <> 'in_Quote' or not private.invoice_order_is_open(v_order) then
    raise exception 'Solo se puede devolver una factura que no se ha cobrado.';
  end if;

  perform set_config('app.neonprint_order_command', 'on', true);
  perform set_config('app.neonprint_invoice_command', 'on', true);
  update public.order_invoices set status = 'returned', return_reason = v_reason, returned_by = v_actor, returned_at = now(),
    version = version + 1, updated_at = now()
  where id = p_invoice_id returning * into v_invoice;
  update public.orders set
    status = case when private.invoice_order_owner(v_order) is not distinct from v_order.designer_id then 'in_Design' else 'Pending' end,
    return_reason = v_reason, returned_to_designer_at = now(), updated_at = clock_timestamp(), updated_by = v_actor
  where id = v_order.id;
  perform private.log_invoice_event(v_order.id, 'invoice_returned',
    jsonb_build_object('invoice_id', v_invoice.id, 'invoice_number', v_invoice.code, 'reason', v_reason));
  perform set_config('app.neonprint_invoice_command', '', true);
  return v_invoice;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- Diseño keeps completing the order (Trabajo and Voucher) while Caja has its invoice. Files already have their command.
-- ---------------------------------------------------------------------------------------------------------------------
create function public.update_invoiced_order_work(
  p_order_id uuid, p_expected_updated_at timestamptz, p_changes jsonb
) returns public.orders
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_role text := private.invoice_actor_role();
  v_order public.orders%rowtype;
  v_updated public.orders%rowtype;
  v_description text := btrim(coalesce(p_changes->>'description', ''));
  v_preview text := btrim(coalesce(p_changes->>'preview_image', ''));
begin
  if v_role is null or v_role not in ('designer', 'semi_admin') then raise exception 'Solo Diseño puede completar la orden.'; end if;
  select * into v_order from public.orders where id = p_order_id for update;
  if not found or v_order.designer_id is distinct from v_actor or v_order.status <> 'in_Quote'
     or not private.invoice_order_is_open(v_order)
     or not exists (select 1 from public.order_invoices i where i.order_id = p_order_id
       and i.status in ('sent', 'partial', 'paid', 'credit')) then
    raise exception 'La orden no está disponible para completarla.';
  end if;
  if v_order.updated_at is distinct from p_expected_updated_at then raise exception 'ORDER_STALE'; end if;
  if jsonb_typeof(p_changes) is distinct from 'object'
     or exists (select 1 from jsonb_object_keys(p_changes) k where k not in ('description', 'preview_image')) then
    raise exception 'Solo se puede cambiar el trabajo y el voucher.';
  end if;
  if p_changes ? 'description' and char_length(v_description) not between 1 and 5000 then
    raise exception 'La descripción debe tener entre 1 y 5000 caracteres.';
  end if;
  if p_changes ? 'preview_image' and not exists (
    select 1 from public.order_files f where f.order_id = p_order_id and f.category = 'preview'
      and f.status = 'uploaded' and f.deleted_at is null and f.bucket = 'order-previews'
      and f.object_key like ('orders/' || p_order_id::text || '/preview/%')
      and v_preview in ('r2://' || f.bucket || '/' || f.object_key, 'supabase://' || f.bucket || '/' || f.object_key)
  ) then
    raise exception 'El voucher no pertenece a esta orden.';
  end if;

  perform set_config('app.neonprint_order_command', 'on', true);
  update public.orders set
    description = case when p_changes ? 'description' then v_description else description end,
    preview_image = case when p_changes ? 'preview_image' then v_preview else preview_image end,
    updated_at = clock_timestamp(), updated_by = v_actor
  where id = p_order_id returning * into v_updated;
  return v_updated;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- Caja and Administración: the invoices with what their cards need from the order, which Caja cannot read by itself.
-- Everything that is still open, plus what was closed in the last 30 days; `p_search` looks in all of them.
-- ---------------------------------------------------------------------------------------------------------------------
create function public.list_order_invoices(p_search text default null, p_invoice_id uuid default null)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_role text := private.invoice_actor_role();
  v_search text := nullif(btrim(coalesce(p_search, '')), '');
  v_today timestamptz := date_trunc('day', now() at time zone 'America/Santo_Domingo') at time zone 'America/Santo_Domingo';
begin
  if v_role is null or v_role not in ('quote', 'admin', 'semi_admin') then
    raise exception 'Solo Caja o Administración puede ver las facturas.';
  end if;
  return jsonb_build_object(
    'collected_today', (select coalesce(sum(p.amount), 0) from public.order_invoice_payments p
      join public.order_invoices i on i.id = p.invoice_id where p.received_at >= v_today and i.status <> 'void'),
    'credit_balance', (select coalesce(sum(i.balance), 0) from public.order_invoices i where i.status = 'credit'),
    'invoices', (select coalesce(jsonb_agg(card.data order by card.sort_at desc), '[]'::jsonb) from (
      select coalesce(i.sent_at, i.created_at) sort_at, to_jsonb(i) || jsonb_build_object(
        'items', (select coalesce(jsonb_agg(to_jsonb(t) - 'invoice_id' order by t.position), '[]'::jsonb)
          from public.order_invoice_items t where t.invoice_id = i.id),
        'payments', (select coalesce(jsonb_agg(to_jsonb(p) - 'invoice_id' || jsonb_build_object('received_by_name', receiver.name)
            order by p.received_at), '[]'::jsonb)
          from public.order_invoice_payments p left join public.profiles receiver on receiver.id = p.received_by
          where p.invoice_id = i.id),
        'owner_name', owner.name,
        'authorized_by_name', authorizer.name,
        'voided_by_name', voider.name,
        'receipt_reference', (select f.provider || '://' || f.bucket || '/' || f.object_key
          from public.order_files f where f.id = i.receipt_file_id and f.deleted_at is null),
        'order', case when o.id is not null then jsonb_build_object(
          'id', o.id, 'status', o.status, 'order_type', o.order_type, 'delivery_date', o.delivery_date,
          'payment_status', o.payment_status, 'operational_status', o.operational_status, 'client_id', o.client_id,
          'is_archived', o.is_archived, 'is_archived_admin', o.is_archived_admin, 'is_archived_quote', o.is_archived_quote,
          'designer_id', o.designer_id, 'seller_name', seller.name) end
      ) data
      from public.order_invoices i
      left join public.orders o on o.id = i.order_id
      left join public.profiles owner on owner.id = i.owner_id
      left join public.profiles authorizer on authorizer.id = i.authorized_by
      left join public.profiles voider on voider.id = i.voided_by
      left join public.profiles seller on seller.id = o.seller_id
      where (i.status <> 'draft' or v_role <> 'quote')
        and case
          when p_invoice_id is not null then i.id = p_invoice_id
          when v_search is not null then i.code ilike '%' || replace(replace(v_search, '\', '\\'), '%', '\%') || '%'
            or i.client_name ilike '%' || replace(replace(v_search, '\', '\\'), '%', '\%') || '%'
            or i.client_phone ilike '%' || replace(replace(v_search, '\', '\\'), '%', '\%') || '%'
          else i.status in ('sent', 'partial', 'credit', 'returned') or i.updated_at > now() - interval '30 days'
        end
      -- What is still open is never left out.
      order by (i.status in ('sent', 'partial', 'credit', 'returned')) desc, coalesce(i.sent_at, i.created_at) desc
      limit 600
    ) card),
    -- The orders of this cashier that are followed by their invoice, also the closed ones that are not in the list.
    'own_order_ids', (select coalesce(jsonb_agg(i.order_id), '[]'::jsonb) from public.order_invoices i
      join public.orders o on o.id = i.order_id
      where o.quote_id = auth.uid() and i.status in ('sent', 'partial', 'paid', 'credit'))
  );
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- The steps of the invoices of an order, with the words and the shape of get_order_participation_timeline.
-- ---------------------------------------------------------------------------------------------------------------------
create function public.get_order_invoice_timeline(p_order_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_role text := private.invoice_actor_role();
begin
  if v_role is null or not exists (
    select 1 from public.orders o where o.id = p_order_id
      and (v_role in ('admin', 'semi_admin') or (v_role in ('designer', 'seller') and auth.uid() in (o.created_by, o.seller_id, o.designer_id)))
  ) then
    return '[]'::jsonb;
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'action', case e.event_type
        when 'invoice_sent' then 'Factura ' || (e.changes->>'invoice_number') || ' enviada a Caja'
        when 'invoice_returned' then 'Factura ' || (e.changes->>'invoice_number') || ' devuelta'
        when 'invoice_voided' then 'Factura ' || (e.changes->>'invoice_number') || ' anulada'
        when 'production_authorized' then 'Factura ' || (e.changes->>'invoice_number') || ' autorizada'
        when 'credit_granted' then 'El resto de la factura ' || (e.changes->>'invoice_number') || ' pasó a crédito'
        else 'Nuevo pago de la factura ' || (e.changes->>'invoice_number') end,
      'user_name', coalesce(p.name, 'Usuario'),
      'timestamp', e.created_at,
      'metadata', jsonb_strip_nulls(jsonb_build_object('reason', e.changes->>'reason'))
    ) order by e.created_at), '[]'::jsonb)
    from public.order_events e left join public.profiles p on p.id = e.actor_id
    where e.order_id = p_order_id and e.changes ? 'invoice_id'
      and (
        e.event_type in ('invoice_sent', 'invoice_returned', 'invoice_voided', 'production_authorized', 'invoice_payment_added')
        -- The first payment is already told by the authorization.
        or (e.event_type in ('payment_confirmed', 'credit_granted') and not exists (
          select 1 from public.order_events a
          where a.order_id = e.order_id and a.event_type = 'production_authorized' and a.created_at = e.created_at))
      )
  );
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- The order and its invoice never disagree, even if the order moves from the screens of the current flow.
-- ---------------------------------------------------------------------------------------------------------------------
create function private.sync_order_invoice() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_invoice public.order_invoices%rowtype;
begin
  if current_setting('app.neonprint_invoice_command', true) = 'on' then return new; end if;

  -- Sent to Caja as always, without its invoice: the one that Caja had returned no longer counts.
  if new.status = 'in_Quote' and old.status is distinct from new.status then
    update public.order_invoices set status = 'void', voided_by = auth.uid(), voided_at = now(),
      void_reason = 'La orden se envió a Caja sin factura', version = version + 1, updated_at = now()
    where order_id = new.id and status = 'returned' returning * into v_invoice;
    if found and new.invoice_number = v_invoice.code then
      update public.orders set invoice_number = v_invoice.previous_order_code where id = new.id;
    end if;
    return new;
  end if;

  select * into v_invoice from public.order_invoices i
  where i.order_id = new.id and i.status in ('sent', 'partial', 'paid', 'credit') for update;
  if not found then return new; end if;

  if new.status = 'cancelled' and old.status is distinct from new.status then
    update public.order_invoices set status = 'void', voided_by = auth.uid(), voided_at = now(),
      void_reason = coalesce(nullif(btrim(coalesce(new.cancellation_reason, '')), ''), 'Orden cancelada'),
      version = version + 1, updated_at = now()
    where id = v_invoice.id;
    return new;
  end if;

  if new.invoice_number is distinct from old.invoice_number and new.invoice_number is distinct from v_invoice.code then
    raise exception 'El número de esta orden es el de su factura %.', v_invoice.code;
  end if;

  if new.payment_status is distinct from old.payment_status then
    if v_invoice.status = 'sent' or new.payment_status = 'Pending_Payment' then
      raise exception 'Esta orden se cobra con su factura %.', v_invoice.code;
    end if;
    -- A credit settled in Créditos, or a partial payment completed from the order.
    if new.payment_status = 'pagado' and v_invoice.balance > 0 then
      insert into public.order_invoice_payments(invoice_id, amount, method, received_by)
      values (v_invoice.id, v_invoice.balance, 'other', auth.uid());
    end if;
    update public.order_invoices set
      status = case new.payment_status when 'pagado' then 'paid' when 'credito' then 'credit' else 'partial' end,
      paid = case when new.payment_status = 'pagado' then total else paid end,
      version = version + 1, updated_at = now()
    where id = v_invoice.id;
  end if;

  if new.status is distinct from old.status then
    -- The designer could send the invoice before finishing the order; one whose client brought the design never needed it.
    if new.status = 'in_Production' and old.status = 'in_Quote'
       and private.invoice_order_owner(new) is not distinct from new.designer_id
       and nullif(btrim(coalesce(new.description, '')), '') is null then
      raise exception 'Agrega la descripción del trabajo antes de enviar a Producción.';
    end if;
    if new.status in ('Pending', 'in_Design') and v_invoice.status = 'sent' then
      update public.order_invoices set status = 'returned', returned_by = auth.uid(), returned_at = now(),
        return_reason = coalesce(nullif(btrim(coalesce(new.return_reason, '')), ''), 'La orden regresó desde Caja.'),
        version = version + 1, updated_at = now()
      where id = v_invoice.id;
    end if;
  end if;
  return new;
end;
$$;

create trigger trg_sync_order_invoice after update of status, payment_status, invoice_number on public.orders
  for each row when (old.status is distinct from new.status or old.payment_status is distinct from new.payment_status
    or old.invoice_number is distinct from new.invoice_number)
  execute function private.sync_order_invoice();

-- Tells the screens that show an invoice to read it again. Never carries amounts.
create function private.broadcast_order_invoice() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_recipient uuid;
begin
  for v_recipient in
    select p.id from public.profiles p
    left join public.orders o on o.id = new.order_id
    where coalesce(p.employment_status, true) and p.deleted_at is null
      and (p.role = 'admin' or (p.role = 'quote' and new.status <> 'draft')
        or p.id in (o.created_by, o.seller_id, o.designer_id))
  loop
    begin
      perform realtime.send(
        jsonb_build_object('order_id', new.order_id, 'operation', 'UPDATE', 'changed_at', clock_timestamp()),
        'order_changed', 'orders:user:' || v_recipient::text, true
      );
    exception when others then
      raise warning 'Could not broadcast an invoice change: %', sqlerrm;
    end;
  end loop;
  return null;
end;
$$;

create trigger trg_broadcast_order_invoice after insert or update on public.order_invoices
  for each row execute function private.broadcast_order_invoice();

revoke all on function private.sync_order_invoice(), private.broadcast_order_invoice() from public, anon, authenticated;

revoke all on function
  public.invoice_flow_enabled(), public.set_invoice_flow(boolean),
  public.collect_order_invoice(uuid, integer, text, numeric, text, text, text),
  public.return_order_invoice(uuid, integer, text),
  public.update_invoiced_order_work(uuid, timestamptz, jsonb), public.list_order_invoices(text, uuid),
  public.get_order_invoice_timeline(uuid)
  from public, anon;
grant execute on function
  public.invoice_flow_enabled(), public.set_invoice_flow(boolean),
  public.collect_order_invoice(uuid, integer, text, numeric, text, text, text),
  public.return_order_invoice(uuid, integer, text),
  public.update_invoiced_order_work(uuid, timestamptz, jsonb), public.list_order_invoices(text, uuid),
  public.get_order_invoice_timeline(uuid)
  to authenticated;
grant execute on function public.invoice_flow_enabled() to service_role;

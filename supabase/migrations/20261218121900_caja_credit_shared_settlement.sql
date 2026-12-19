-- Shared credit follow-up is a narrow Caja capability, independent of the
-- operational owner. It must not unlock ordinary payment or order commands.
revoke insert, update, delete, truncate, trigger, references on public.accounts_receivable
  from public, anon, authenticated;
revoke insert, update, delete, truncate, trigger, references on public.order_events
  from public, anon, authenticated;

create or replace function private.is_shared_credit_settlement(
  p_old public.orders,
  p_new public.orders
) returns boolean
language sql
volatile
security definer
set search_path = ''
as $$
  select coalesce(
    p_old.payment_status = 'credito'
    and p_new.payment_status = 'pagado'
    and p_old.status <> 'cancelled'
    and p_old.operational_status is distinct from 'blocked'
    and p_old.client_id is not null
    and nullif(btrim(coalesce(p_old.invoice_number, '')), '') is not null
    and p_new.updated_by = auth.uid()
    and p_new.updated_at = pg_catalog.now()
    and (pg_catalog.to_jsonb(p_old) - array['payment_status','invoice_payment','updated_at','updated_by'])
      = (pg_catalog.to_jsonb(p_new) - array['payment_status','invoice_payment','updated_at','updated_by'])
    and exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role = 'quote'
        and coalesce(p.employment_status, true) and p.deleted_at is null
    )
    and exists (
      select 1
      from public.accounts_receivable ar
      join public.order_events e on e.order_id = ar.order_id
      where ar.order_id = p_old.id and ar.client_id = p_old.client_id
        and nullif(btrim(ar.invoice_number), '') = nullif(btrim(p_old.invoice_number), '')
        and ar.status = 'resolved' and ar.resolved_by = auth.uid()
        and ar.resolved_at = pg_catalog.now()
        and e.actor_id = auth.uid()
        and e.event_type = 'credit_resolved'
        and e.old_payment_status = 'credito' and e.new_payment_status = 'pagado'
        and e.changes->>'source' = 'settle_credit_orders'
        and e.changes->>'client_id' = p_old.client_id::text
        and e.changes->>'invoice_number' = p_old.invoice_number
        and e.changes->'payment_transaction_id' = pg_catalog.to_jsonb(pg_catalog.txid_current())
        and e.changes->'payment_version' = pg_catalog.to_jsonb(extract(epoch from p_new.updated_at))
        and e.changes->'invoice_payment' = coalesce(pg_catalog.to_jsonb(p_new.invoice_payment), 'null'::jsonb)
    ), false
  );
$$;
revoke all on function private.is_shared_credit_settlement(public.orders, public.orders)
  from public, anon, authenticated;

-- Add the same transaction-bound exception to each effective guard, preserving
-- unrelated role/partial-payment/lifecycle clauses. These anchors are unique
-- in the reviewed migrations. Fail instead of migrating an unexpected body.
do $$
declare
  v_def text;
  v_anchor text;
  v_replacement text;
  v_function regprocedure;
begin
  foreach v_function in array array[
    'public.guard_order_financial_write_ownership()'::regprocedure,
    'public.enforce_order_payment_lifecycle()'::regprocedure,
    'public.enforce_production_authorization_lifecycle()'::regprocedure
  ] loop
    v_def := pg_catalog.replace(pg_catalog.pg_get_functiondef(v_function), chr(13), '');
    -- INSERT uses no OLD row: call the helper only on UPDATE.
    v_anchor := E'\nbegin\n';
    v_replacement := E'\nbegin\n  if tg_op = ''UPDATE'' and private.is_shared_credit_settlement(old, new) then\n    return new;\n  end if;\n';
    if v_function = 'public.guard_order_financial_write_ownership()'::regprocedure then
      -- Remove the legacy assigned-Caja exception even before Production;
      -- every credit closure must be backed by this exact command's evidence.
      v_replacement := v_replacement || E'  if tg_op = ''UPDATE'' and old.payment_status = ''credito'' and new.payment_status = ''pagado'' then\n    raise exception ''El cierre de crédito requiere una liquidación autorizada y auditada.'';\n  end if;\n';
    end if;
    if (length(v_def) - length(replace(v_def, v_anchor, ''))) <> length(v_anchor) then
      raise exception 'shared credit settlement: unexpected guard definition %', v_function;
    end if;
    execute replace(v_def, v_anchor, v_replacement);
  end loop;
end $$;

-- Some staging baselines contain the old ownership function without its
-- trigger binding. Enforce the new credit exception independently, without
-- reactivating unrelated legacy restrictions on ordinary Caja/Semi-Admin writes.
create or replace function private.guard_shared_credit_settlement()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.payment_status = 'credito' and new.payment_status = 'pagado'
     and not private.is_shared_credit_settlement(old, new) then
    raise exception 'El cierre de crédito requiere una liquidación autorizada y auditada.';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_shared_credit_settlement() from public, anon, authenticated, service_role;
drop trigger if exists trg_guard_shared_credit_settlement on public.orders;
create trigger trg_guard_shared_credit_settlement
before update of payment_status on public.orders
for each row execute function private.guard_shared_credit_settlement();

create or replace function private.settle_credit_orders_internal(
  p_order_ids uuid[],
  p_expected_versions jsonb,
  p_notes text,
  p_receipt_url text,
  p_legacy boolean
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_ids uuid[];
  v_client_id uuid;
  v_count integer;
  v_order record;
  v_invoice_payment text;
  v_notes text := nullif(btrim(coalesce(p_notes, '')), '');
  v_receipt_url text := nullif(btrim(coalesce(p_receipt_url, '')), '');
  -- The orders metadata trigger uses transaction time, so audit and write must match.
  v_payment_version timestamptz := pg_catalog.now();
begin
  if v_actor is null or not exists (
    select 1 from public.profiles p where p.id = v_actor and p.role = 'quote'
      and coalesce(p.employment_status, true) and p.deleted_at is null
  ) then raise exception 'Solo Caja activa puede cerrar seguimientos de crédito.'; end if;

  select coalesce(array_agg(distinct requested.id), '{}'::uuid[])
  into v_ids from unnest(coalesce(p_order_ids, '{}'::uuid[])) requested(id)
  where requested.id is not null;
  if cardinality(v_ids) = 0 then raise exception 'Debes seleccionar al menos una orden pendiente.'; end if;
  if not p_legacy and (p_expected_versions is null or jsonb_typeof(p_expected_versions) <> 'object') then
    raise exception 'Selecciona las versiones vigentes de las facturas antes de liquidar.';
  end if;

  -- Lock protocol shared with credit grant/cancellation and reminders:
  -- orders first (sorted), client advisory lock, then receivables/reminders.
  perform 1 from public.orders o where o.id = any(v_ids) order by o.id for update;

  select count(*), min(o.client_id::text)::uuid into v_count, v_client_id
  from public.orders o
  where o.id = any(v_ids)
    and o.payment_status = 'credito' and o.status <> 'cancelled'
    and o.operational_status is distinct from 'blocked'
    and o.client_id is not null
    and nullif(btrim(coalesce(o.invoice_number, '')), '') is not null;
  if v_count <> cardinality(v_ids) then
    raise exception 'Todas las órdenes deben tener un crédito válido, abierto y sin bloqueo.';
  end if;
  if exists (select 1 from public.orders o where o.id = any(v_ids)
      and o.client_id is distinct from v_client_id) then
    raise exception 'Solo puedes cerrar órdenes pendientes del mismo cliente.';
  end if;
  -- Preserve the narrower old RPC contract for installed clients. Shared and
  -- archived credit settlement requires the version-checked entry point.
  if p_legacy and exists (
    select 1 from public.orders o where o.id = any(v_ids)
      and (o.quote_id is distinct from v_actor
        or coalesce(o.is_archived, false) or coalesce(o.is_archived_admin, false)
        or coalesce(o.is_archived_quote, false))
  ) then raise exception 'Actualiza la cartera de créditos para liquidar estas facturas.'; end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('neonprint-credit:' || v_client_id::text, 0));
  perform 1 from public.accounts_receivable ar where ar.order_id = any(v_ids) order by ar.order_id for update;

  select count(*) into v_count from public.accounts_receivable ar
  join public.orders o on o.id = ar.order_id
  where ar.order_id = any(v_ids) and ar.status = 'open'
    and ar.client_id = o.client_id
    and nullif(btrim(ar.invoice_number), '') = nullif(btrim(o.invoice_number), '');
  if v_count <> cardinality(v_ids) then
    raise exception 'Todas las órdenes deben tener un seguimiento de crédito abierto que coincida con su cliente y factura.';
  end if;

  -- The UI preflight is useful for feedback, but validation here is what
  -- protects against reassignment or a new credit cycle on the same order ID.
  if not p_legacy then
    if (select count(*) from jsonb_object_keys(p_expected_versions)) <> cardinality(v_ids)
       or exists (
         select 1 from public.accounts_receivable ar
         join public.orders o on o.id = ar.order_id
         where ar.order_id = any(v_ids)
           and (
             jsonb_typeof(p_expected_versions -> o.id::text) is distinct from 'object'
             or jsonb_typeof(p_expected_versions -> o.id::text -> 'receivable_updated_at') is distinct from 'string'
             or jsonb_typeof(p_expected_versions -> o.id::text -> 'order_updated_at') is distinct from 'string'
             or (p_expected_versions -> o.id::text ->> 'receivable_updated_at')::timestamptz is distinct from ar.updated_at
             or (p_expected_versions -> o.id::text ->> 'order_updated_at')::timestamptz is distinct from o.updated_at
           )
       ) then raise exception 'Las facturas seleccionadas cambiaron. Actualiza la cartera y confirma nuevamente.'; end if;
  end if;

  -- Validate the explicit receipt across the entire batch before any write.
  if v_receipt_url is not null and exists (
    select 1 from public.orders o where o.id = any(v_ids)
    and not coalesce(public.quote_has_uploaded_payment_receipt(o.id, v_receipt_url), false)
  ) then raise exception 'El comprobante no es válido para todas las órdenes seleccionadas.'; end if;

  perform pg_catalog.set_config('app.neonprint_order_command', 'on', true);

  update public.accounts_receivable
  set status = 'resolved', resolved_at = v_payment_version, resolved_by = v_actor,
      resolution_note = v_notes, updated_at = v_payment_version
  where order_id = any(v_ids) and status = 'open';

  for v_order in
    select o.id, o.invoice_number, o.invoice_payment from public.orders o
    where o.id = any(v_ids) order by o.id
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
          'payment_version', extract(epoch from v_payment_version),
          'payment_transaction_id', pg_catalog.txid_current()));
    end if;

    -- Always emit the event before the order write, even with a verified receipt.
    -- The private guard checks this exact actor, transaction, version and receipt.
    insert into public.order_events(order_id, actor_id, event_type, old_payment_status, new_payment_status, changes)
    values (v_order.id, v_actor, 'credit_resolved', 'credito', 'pagado',
      pg_catalog.jsonb_build_object('source', 'settle_credit_orders', 'client_id', v_client_id,
        'invoice_number', v_order.invoice_number, 'invoice_payment', v_invoice_payment,
        'notes', v_notes, 'payment_version', extract(epoch from v_payment_version),
        'payment_transaction_id', pg_catalog.txid_current()));

    update public.orders
    set payment_status = 'pagado', invoice_payment = v_invoice_payment,
        updated_at = v_payment_version, updated_by = v_actor
    where id = v_order.id;
  end loop;

  return pg_catalog.jsonb_build_object('resolved_order_ids', v_ids, 'resolved_count', cardinality(v_ids));
end;
$$;
revoke all on function private.settle_credit_orders_internal(uuid[], jsonb, text, text, boolean)
  from public, anon, authenticated, service_role;

create or replace function public.settle_credit_orders(
  p_order_ids uuid[],
  p_notes text default null,
  p_receipt_url text default null
) returns jsonb
language sql security definer set search_path = ''
as $$
  select private.settle_credit_orders_internal(p_order_ids, null, p_notes, p_receipt_url, true);
$$;
revoke all on function public.settle_credit_orders(uuid[], text, text) from public, anon, authenticated, service_role;
grant execute on function public.settle_credit_orders(uuid[], text, text) to authenticated;

create or replace function public.settle_credit_orders_checked(
  p_order_ids uuid[],
  p_expected_versions jsonb,
  p_notes text default null,
  p_receipt_url text default null
) returns jsonb
language sql security definer set search_path = ''
as $$
  select private.settle_credit_orders_internal(p_order_ids, p_expected_versions, p_notes, p_receipt_url, false);
$$;
revoke all on function public.settle_credit_orders_checked(uuid[], jsonb, text, text) from public, anon, authenticated, service_role;
grant execute on function public.settle_credit_orders_checked(uuid[], jsonb, text, text) to authenticated;

-- Reopen a prior obligation only when a valid transition actually grants credit.
-- The legacy trigger only refreshed identity fields, leaving a previously void
-- obligation closed if a reopened order gained credit through partial resolution.
create or replace function public.sync_credit_receivable_from_order()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_previous public.accounts_receivable%rowtype;
begin
  if new.payment_status <> 'credito' or new.status = 'cancelled' then return new; end if;
  if tg_op = 'UPDATE' and old.payment_status = 'credito' then return new; end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('neonprint-credit:' || new.client_id::text, 0));
  select ar.* into v_previous from public.accounts_receivable ar where ar.order_id = new.id for update;
  if found then
    if v_previous.status = 'open' then
      raise exception 'La orden tiene un seguimiento de crédito abierto incompatible con el nuevo ciclo.';
    end if;
    -- Preserve the old cycle's financial lifecycle and attribution before
    -- clearing fields in the unique active follow-up record.
    insert into public.order_events(order_id, actor_id, event_type, old_payment_status, new_payment_status, changes)
    values (new.id, auth.uid(), 'credit_followup_reopened',
      case when tg_op = 'UPDATE' then old.payment_status else null end, 'credito',
      pg_catalog.jsonb_build_object('previous_receivable', pg_catalog.jsonb_build_object(
        'id', v_previous.id, 'client_id', v_previous.client_id, 'invoice_number', v_previous.invoice_number,
        'status', v_previous.status, 'issued_at', v_previous.issued_at, 'due_date', v_previous.due_date,
        'created_by', v_previous.created_by, 'resolved_at', v_previous.resolved_at, 'resolved_by', v_previous.resolved_by,
        'resolution_note', v_previous.resolution_note, 'voided_at', v_previous.voided_at,
        'voided_by', v_previous.voided_by, 'void_reason', v_previous.void_reason)));
  end if;

  insert into public.accounts_receivable(order_id, client_id, invoice_number, status, issued_at, created_by)
  values (new.id, new.client_id, nullif(btrim(coalesce(new.invoice_number, '')), ''), 'open', pg_catalog.now(), auth.uid())
  on conflict (order_id) do update set
    client_id = excluded.client_id, invoice_number = excluded.invoice_number,
    status = 'open', issued_at = excluded.issued_at, created_by = excluded.created_by,
    due_date = null, resolved_at = null, resolved_by = null, resolution_note = null,
    voided_at = null, voided_by = null, void_reason = null, updated_at = pg_catalog.now();
  return new;
end;
$$;

create or replace function public.void_credit_receivable_on_cancel()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'cancelled' and old.status is distinct from new.status then
    if old.client_id is not null then
      perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('neonprint-credit:' || old.client_id::text, 0));
    end if;
    update public.accounts_receivable
    set status = 'void', voided_at = pg_catalog.now(), voided_by = auth.uid(),
        void_reason = coalesce(nullif(btrim(coalesce(new.cancellation_reason, '')), ''), 'Orden cancelada'),
        updated_at = pg_catalog.now()
    where order_id = new.id and status = 'open';
  end if;
  return new;
end;
$$;

revoke all on function public.sync_credit_receivable_from_order(), public.void_credit_receivable_on_cancel()
  from public, anon, authenticated;

-- The modern payment RPC accepts a repeated credit confirmation, but its
-- unconditional upsert must not revive a void/resolved record when the order
-- was already at credit. New grants are handled by the transactional trigger;
-- an inconsistent existing obligation requires explicit reconciliation.
do $$
declare
  v_def text;
  v_old text := E'  if p_payment_status = ''credito'' then\n    insert into public.accounts_receivable';
  v_new text := E'  if p_payment_status = ''credito'' and v_order.payment_status = ''credito'' then\n    if not exists (select 1 from public.accounts_receivable ar where ar.order_id = p_order_id\n        and ar.status = ''open'' and ar.client_id = v_updated.client_id\n        and nullif(btrim(ar.invoice_number), '''') = nullif(btrim(v_invoice_number), '''')) then\n      raise exception ''El seguimiento existente requiere reconciliación antes de confirmar otro crédito.'';\n    end if;\n  elsif p_payment_status = ''credito'' then\n    insert into public.accounts_receivable';
begin
  v_def := replace(pg_get_functiondef('public.quote_save_cashier_payment(uuid,text,text,timestamp with time zone)'::regprocedure), chr(13), '');
  if (length(v_def) - length(replace(v_def, v_old, ''))) <> length(v_old) then
    raise exception 'shared credit settlement: unexpected credit upsert definition';
  end if;
  execute replace(v_def, v_old, v_new);
end $$;

notify pgrst, 'reload schema';

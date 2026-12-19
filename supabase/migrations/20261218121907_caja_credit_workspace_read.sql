-- A shared financial overview is deliberately narrower than access to orders.
-- All active Caja employees may see the credit context, including credits
-- assigned to somebody else, without exposing internal files or tracking keys.
create or replace function public.quote_credit_workspace(
  p_after_id uuid default null,
  p_limit integer default 200
)
returns table (
  id uuid,
  order_id uuid,
  client_id uuid,
  status text,
  issued_at timestamptz,
  created_at timestamptz,
  updated_at timestamptz,
  invoice_number text,
  resolved_at timestamptz,
  resolved_by uuid,
  resolution_note text,
  voided_at timestamptz,
  voided_by uuid,
  void_reason text,
  order_context jsonb,
  client_context jsonb,
  can_settle boolean,
  settlement_block_reason text
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'quote'
      and coalesce(p.employment_status, true) and p.deleted_at is null
  ) then
    raise exception 'Solo Caja activa puede consultar la cartera de créditos.';
  end if;

  return query
  select ar.id, ar.order_id, ar.client_id, ar.status, ar.issued_at,
    ar.created_at, ar.updated_at, ar.invoice_number, ar.resolved_at,
    ar.resolved_by, ar.resolution_note, ar.voided_at, ar.voided_by, ar.void_reason,
    jsonb_build_object(
      'id', o.id, 'client_id', o.client_id, 'client_name', o.client_name,
      'client_contact', o.client_contact, 'invoice_number', o.invoice_number,
      'payment_status', o.payment_status, 'status', o.status,
      'quote_id', o.quote_id, 'updated_at', o.updated_at,
      'operational_status', o.operational_status,
      'is_archived', o.is_archived, 'is_archived_admin', o.is_archived_admin,
      'is_archived_quote', o.is_archived_quote,
      'is_archived_designer', o.is_archived_designer,
      'is_archived_production', o.is_archived_production,
      'is_archived_delivery', o.is_archived_delivery,
      'resolved_by_name', resolved_actor.name, 'voided_by_name', voided_actor.name
    ),
    jsonb_build_object('id', c.id, 'name', c.name, 'phone', c.phone),
    eligibility.reason is null,
    eligibility.reason
  from public.accounts_receivable ar
  join public.orders o on o.id = ar.order_id
  join public.clients c on c.id = ar.client_id
  left join public.profiles resolved_actor on resolved_actor.id = ar.resolved_by
  left join public.profiles voided_actor on voided_actor.id = ar.voided_by
  cross join lateral (
    select case
      when ar.status <> 'open' then 'El crédito ya no está pendiente.'
      when o.status = 'cancelled' then 'La orden está cancelada.'
      when o.operational_status = 'blocked' then 'La orden está bloqueada.'
      when o.payment_status <> 'credito' then 'El estado de pago no coincide con el crédito.'
      when o.client_id is distinct from ar.client_id then 'El cliente del crédito no coincide con la orden.'
      when nullif(btrim(ar.invoice_number), '') is null
        or nullif(btrim(o.invoice_number), '') is distinct from nullif(btrim(ar.invoice_number), '')
        then 'El código de factura no coincide con el crédito.'
      else null
    end as reason
  ) eligibility
  where p_after_id is null or ar.id > p_after_id
  order by ar.id
  limit greatest(1, least(coalesce(p_limit, 200), 200));
end;
$$;

revoke all on function public.quote_credit_workspace(uuid, integer) from public, anon, authenticated;
grant execute on function public.quote_credit_workspace(uuid, integer) to authenticated;

-- The ordinary order Broadcast audience is per order. Send a separate,
-- payload-minimal invalidation to the shared Caja audience, using the existing
-- private per-user topic. No order details are carried over Realtime.
create or replace function public.broadcast_quote_credit_workspace_change()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_recipient uuid;
begin
  if tg_table_name = 'orders' then
    if tg_op = 'INSERT' then
      if new.payment_status <> 'credito' then return new; end if;
    elsif tg_op = 'UPDATE' then
      if old.payment_status <> 'credito' and new.payment_status <> 'credito'
        and not exists (select 1 from public.accounts_receivable ar where ar.order_id = new.id) then
        return new;
      end if;
      if old.payment_status is not distinct from new.payment_status
        and old.status is not distinct from new.status
        and old.operational_status is not distinct from new.operational_status
        and old.client_id is not distinct from new.client_id
        and old.client_name is not distinct from new.client_name
        and old.client_contact is not distinct from new.client_contact
        and old.invoice_number is not distinct from new.invoice_number
        and old.quote_id is not distinct from new.quote_id
        and old.is_archived is not distinct from new.is_archived
        and old.is_archived_admin is not distinct from new.is_archived_admin
        and old.is_archived_quote is not distinct from new.is_archived_quote
        and old.is_archived_designer is not distinct from new.is_archived_designer
        and old.is_archived_production is not distinct from new.is_archived_production
        and old.is_archived_delivery is not distinct from new.is_archived_delivery then
        return new;
      end if;
    end if;
  elsif tg_table_name = 'credit_custom_reminders' then
    if tg_op = 'INSERT' then
      if new.visibility_scope <> 'cashier_shared' then return new; end if;
    elsif tg_op = 'UPDATE' then
      if old.visibility_scope <> 'cashier_shared' and new.visibility_scope <> 'cashier_shared' then return new; end if;
      if old.status is not distinct from new.status
        and old.remind_at is not distinct from new.remind_at
        and old.note is not distinct from new.note
        and old.visibility_scope is not distinct from new.visibility_scope then return new; end if;
    elsif old.visibility_scope <> 'cashier_shared' then return old;
    end if;
  end if;

  for v_recipient in
    select p.id from public.profiles p where p.role = 'quote'
      and coalesce(p.employment_status, true) and p.deleted_at is null
  loop
    begin
      perform realtime.send(
        jsonb_build_object('operation', 'RECONCILE', 'changed_at', clock_timestamp()),
        'order_changed', 'orders:user:' || v_recipient::text, true
      );
    exception when others then
      raise warning 'Could not broadcast shared credit invalidation: %', sqlerrm;
    end;
  end loop;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

revoke all on function public.broadcast_quote_credit_workspace_change() from public, anon, authenticated;

drop trigger if exists trg_broadcast_quote_credit_orders on public.orders;
create trigger trg_broadcast_quote_credit_orders
after insert or update on public.orders for each row
execute function public.broadcast_quote_credit_workspace_change();

drop trigger if exists trg_broadcast_quote_credit_receivables on public.accounts_receivable;
create trigger trg_broadcast_quote_credit_receivables
after insert or update or delete on public.accounts_receivable for each row
execute function public.broadcast_quote_credit_workspace_change();

drop trigger if exists trg_broadcast_quote_credit_reminders on public.credit_custom_reminders;
create trigger trg_broadcast_quote_credit_reminders
after insert or update or delete on public.credit_custom_reminders for each row
execute function public.broadcast_quote_credit_workspace_change();

notify pgrst, 'reload schema';

-- One shared client reminder for the Caja team. The private audit history and
-- dispatch ledger keep rescheduling/acknowledgement and delivery atomic.
-- Lock order: order writers acquire order -> client advisory -> receivable;
-- reminder writers acquire client advisory -> reminder, never lock orders.

create schema if not exists private;

alter table public.credit_custom_reminders
  add column if not exists updated_by uuid references auth.users(id) on delete set null,
  add column if not exists cancelled_at timestamptz,
  add column if not exists cancelled_by uuid references auth.users(id) on delete set null,
  add column if not exists cancellation_reason text,
  add column if not exists notification_cycle integer not null default 1;

alter table public.credit_custom_reminders
  drop constraint if exists credit_custom_reminders_visibility_scope_check;
alter table public.credit_custom_reminders
  add constraint credit_custom_reminders_visibility_scope_check
  check (visibility_scope in ('creator', 'admin_quote', 'quote', 'cashier_shared'));

create table private.credit_reminder_history (
  id uuid primary key default gen_random_uuid(),
  reminder_id uuid not null,
  client_id uuid not null,
  actor_id uuid,
  event_type text not null,
  old_state jsonb,
  new_state jsonb not null,
  occurred_at timestamptz not null default now()
);
alter table private.credit_reminder_history enable row level security;
revoke all on private.credit_reminder_history from public, anon, authenticated, service_role;

create table private.credit_reminder_deliveries (
  reminder_id uuid not null,
  notification_cycle integer not null,
  recipient_id uuid not null,
  delivered_at timestamptz not null default now(),
  primary key (reminder_id, notification_cycle, recipient_id)
);
alter table private.credit_reminder_deliveries enable row level security;
revoke all on private.credit_reminder_deliveries from public, anon, authenticated, service_role;

create or replace function private.audit_shared_credit_reminder()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_event text;
begin
  if new.visibility_scope <> 'cashier_shared' then return new; end if;
  if tg_op = 'INSERT' then
    v_event := 'created';
  elsif old.visibility_scope <> new.visibility_scope then
    v_event := 'shared';
  elsif new.status is distinct from old.status and new.status = 'cancelled' then
    v_event := 'cancelled';
  elsif new.status is distinct from old.status and new.status = 'acknowledged' then
    v_event := 'acknowledged';
  elsif new.remind_at is distinct from old.remind_at or new.note is distinct from old.note
      or new.notification_cycle is distinct from old.notification_cycle then
    v_event := 'edited';
  elsif new.notified_at is distinct from old.notified_at then
    v_event := 'notified';
  else
    return new;
  end if;
  insert into private.credit_reminder_history(reminder_id, client_id, actor_id, event_type, old_state, new_state)
  values(new.id, new.client_id, auth.uid(), v_event,
    case when tg_op = 'UPDATE' then to_jsonb(old) else null end, to_jsonb(new));
  return new;
end;
$$;
revoke all on function private.audit_shared_credit_reminder() from public, anon, authenticated, service_role;
create trigger trg_audit_shared_credit_reminder
  after insert or update on public.credit_custom_reminders
  for each row execute function private.audit_shared_credit_reminder();

-- A shared edit may wait for a concurrent transaction; use the actual edit
-- instant rather than its transaction-start timestamp for optimistic versions.
create or replace function public.set_credit_custom_reminders_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := case when new.visibility_scope = 'cashier_shared' then clock_timestamp() else now() end;
  return new;
end;
$$;
revoke all on function public.set_credit_custom_reminders_updated_at() from public, anon, authenticated, service_role;

-- Migrate active Caja-created reminders only. Historical/administrative scopes
-- remain intact. If legacy data contains duplicates, retain the last-created
-- reminder and archive the others with a recorded reason, without re-notifying.
update public.credit_custom_reminders r
set visibility_scope = 'cashier_shared'
where r.status in ('scheduled', 'due')
  and exists (select 1 from public.profiles p where p.id = r.created_by and p.role = 'quote');

with ranked as (
  select r.id, row_number() over (partition by r.client_id order by r.created_at desc, r.id desc) as rn
  from public.credit_custom_reminders r
  where r.visibility_scope = 'cashier_shared' and r.status in ('scheduled', 'due')
)
update public.credit_custom_reminders r
set status = 'cancelled', cancelled_at = now(),
    cancellation_reason = 'Recordatorio duplicado durante migración de cartera compartida.'
from ranked where ranked.id = r.id and ranked.rn > 1;

create unique index credit_reminders_one_active_cashier_client
  on public.credit_custom_reminders(client_id)
  where visibility_scope = 'cashier_shared' and status in ('scheduled', 'due');

-- Shared visibility is global for active Caja only, not based on order links.
-- Explicit identity arguments cannot be used to probe another user's access.
create or replace function public.can_access_credit_custom_reminder(
  p_reminder_id uuid, p_user_id uuid default null
) returns boolean language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_role text;
  v_created_by uuid;
  v_visibility_scope text;
begin
  if v_uid is null or p_reminder_id is null or (p_user_id is not null and p_user_id <> v_uid) then
    return false;
  end if;
  select p.role into v_role from public.profiles p
  where p.id = v_uid and coalesce(p.employment_status, true) and p.deleted_at is null;
  if v_role is null then return false; end if;
  select r.created_by, r.visibility_scope into v_created_by, v_visibility_scope
  from public.credit_custom_reminders r where r.id = p_reminder_id;
  if not found then return false; end if;
  if v_visibility_scope = 'cashier_shared' then return v_role = 'quote'; end if;
  if v_visibility_scope = 'creator' then return v_uid = v_created_by; end if;
  if v_visibility_scope = 'admin_quote' and v_uid = v_created_by then return true; end if;
  if v_visibility_scope in ('admin_quote', 'quote') and v_role = 'quote' then
    return exists (select 1 from public.credit_custom_reminder_orders cro
      join public.orders o on o.id = cro.order_id
      where cro.reminder_id = p_reminder_id and o.quote_id = v_uid);
  end if;
  return false;
end;
$$;
revoke all on function public.can_access_credit_custom_reminder(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.can_access_credit_custom_reminder(uuid, uuid) to authenticated;

create or replace function public.get_credit_reminder_quote_user_ids(p_reminder_id uuid)
returns uuid[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct p.id), '{}'::uuid[])
  from public.profiles p
  where p.role = 'quote' and coalesce(p.employment_status, true) and p.deleted_at is null
    and (exists (select 1 from public.credit_custom_reminders r
      where r.id = p_reminder_id and r.visibility_scope = 'cashier_shared')
    or exists (select 1 from public.credit_custom_reminder_orders cro
      join public.orders o on o.id = cro.order_id
      where cro.reminder_id = p_reminder_id and o.quote_id = p.id));
$$;
revoke all on function public.get_credit_reminder_quote_user_ids(uuid) from public, anon, authenticated, service_role;

create or replace function public.get_credit_reminder_notification_recipients(p_reminder_id uuid)
returns uuid[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct p.id), '{}'::uuid[])
  from public.credit_custom_reminders r
  join public.profiles p on coalesce(p.employment_status, true) and p.deleted_at is null
  where r.id = p_reminder_id and (
    (r.visibility_scope = 'creator' and p.id = r.created_by)
    or (r.visibility_scope = 'admin_quote' and p.id = r.created_by)
    or (r.visibility_scope in ('admin_quote', 'quote', 'cashier_shared')
       and p.id = any(public.get_credit_reminder_quote_user_ids(r.id)))
  );
$$;
revoke all on function public.get_credit_reminder_notification_recipients(uuid) from public, anon, authenticated, service_role;

-- Policies use the caller-bound helper. Remove baseline table privileges which
-- otherwise permit e.g. TRUNCATE independently of RLS.
drop policy if exists credit_custom_reminders_select_visible on public.credit_custom_reminders;
create policy credit_custom_reminders_select_visible on public.credit_custom_reminders
  for select to authenticated using (public.can_access_credit_custom_reminder(id));
drop policy if exists credit_custom_reminder_orders_select_visible on public.credit_custom_reminder_orders;
create policy credit_custom_reminder_orders_select_visible on public.credit_custom_reminder_orders
  for select to authenticated using (public.can_access_credit_custom_reminder(reminder_id));
revoke all on public.credit_custom_reminders, public.credit_custom_reminder_orders from public, anon, authenticated;
grant select on public.credit_custom_reminders, public.credit_custom_reminder_orders to authenticated;

create or replace function private.credit_client_has_open_receivable(p_client_id uuid)
returns boolean language sql volatile security definer set search_path = '' as $$
  select exists (select 1 from public.accounts_receivable ar
    join public.orders o on o.id = ar.order_id
    where ar.client_id = p_client_id and ar.status = 'open'
      and o.payment_status = 'credito' and o.status <> 'cancelled');
$$;
revoke all on function private.credit_client_has_open_receivable(uuid) from public, anon, authenticated, service_role;

create or replace function public.create_credit_client_reminder(
  p_client_id uuid, p_remind_at timestamptz, p_note text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := auth.uid(); v_reminder_id uuid;
begin
  if not exists (select 1 from public.profiles p where p.id = v_actor and p.role = 'quote'
    and coalesce(p.employment_status,true) and p.deleted_at is null) then
    raise exception 'Solo Caja puede crear recordatorios de crédito.';
  end if;
  if p_client_id is null or p_remind_at is null or p_remind_at <= clock_timestamp()
    or nullif(btrim(p_note), '') is null then
    raise exception 'El recordatorio requiere cliente, fecha futura y una nota.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('neonprint-credit:' || p_client_id::text, 0));
  if p_remind_at <= clock_timestamp() then raise exception 'El recordatorio requiere una fecha futura.'; end if;
  if not private.credit_client_has_open_receivable(p_client_id) then
    raise exception 'El cliente ya no tiene órdenes de crédito pendientes.';
  end if;
  if exists (select 1 from public.credit_custom_reminders r where r.client_id = p_client_id
    and r.visibility_scope = 'cashier_shared' and r.status in ('scheduled', 'due')) then
    raise exception 'Ya existe un recordatorio activo. Actualízalo desde la cartera.';
  end if;
  insert into public.credit_custom_reminders(created_by, updated_by, client_id, remind_at, note, status, visibility_scope)
  values(v_actor, v_actor, p_client_id, p_remind_at, btrim(p_note), 'scheduled', 'cashier_shared')
  returning id into v_reminder_id;
  return v_reminder_id;
end;
$$;
revoke all on function public.create_credit_client_reminder(uuid,timestamptz,text) from public, anon, authenticated, service_role;
grant execute on function public.create_credit_client_reminder(uuid,timestamptz,text) to authenticated;

create or replace function public.update_credit_client_reminder(
  p_reminder_id uuid, p_remind_at timestamptz, p_note text, p_expected_updated_at timestamptz
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := auth.uid(); v_client_id uuid; v_reminder_id uuid;
begin
  if not exists (select 1 from public.profiles p where p.id = v_actor and p.role = 'quote'
    and coalesce(p.employment_status,true) and p.deleted_at is null) then
    raise exception 'Solo Caja puede editar recordatorios compartidos.';
  end if;
  if p_remind_at is null or p_remind_at <= clock_timestamp() or nullif(btrim(p_note), '') is null
     or p_expected_updated_at is null then
    raise exception 'El recordatorio requiere fecha futura, nota y versión vigente.';
  end if;
  select r.client_id into v_client_id from public.credit_custom_reminders r
  where r.id = p_reminder_id and r.visibility_scope = 'cashier_shared';
  if not found then raise exception 'Recordatorio no disponible.'; end if;
  perform pg_advisory_xact_lock(hashtextextended('neonprint-credit:' || v_client_id::text, 0));
  if p_remind_at <= clock_timestamp() then raise exception 'El recordatorio requiere una fecha futura.'; end if;
  if not private.credit_client_has_open_receivable(v_client_id) then
    raise exception 'El cliente ya no tiene órdenes de crédito pendientes.';
  end if;
  update public.credit_custom_reminders r
  set remind_at = p_remind_at, note = btrim(p_note), updated_by = v_actor,
      status = 'scheduled', notified_at = null, last_shown_at = null,
      notification_cycle = r.notification_cycle + 1
  where r.id = p_reminder_id and r.client_id = v_client_id
    and r.visibility_scope = 'cashier_shared' and r.status in ('scheduled','due')
    and r.updated_at = p_expected_updated_at
  returning r.id into v_reminder_id;
  if not found then raise exception 'El recordatorio cambió. Actualiza la cartera y vuelve a intentarlo.'; end if;
  return v_reminder_id;
end;
$$;
revoke all on function public.update_credit_client_reminder(uuid,timestamptz,text,timestamptz) from public, anon, authenticated, service_role;
grant execute on function public.update_credit_client_reminder(uuid,timestamptz,text,timestamptz) to authenticated;

create or replace function public.acknowledge_credit_custom_reminder(p_reminder_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := auth.uid(); v_client_id uuid; v_status text; v_scope text;
begin
  if not public.can_access_credit_custom_reminder(p_reminder_id) then
    raise exception 'No tienes permiso para marcar este recordatorio.';
  end if;
  select client_id into v_client_id from public.credit_custom_reminders where id = p_reminder_id;
  perform pg_advisory_xact_lock(hashtextextended('neonprint-credit:' || v_client_id::text, 0));
  select r.status, r.visibility_scope into v_status, v_scope
  from public.credit_custom_reminders r where r.id = p_reminder_id;
  if not public.can_access_credit_custom_reminder(p_reminder_id) then
    raise exception 'No tienes permiso para marcar este recordatorio.';
  end if;
  if v_scope = 'cashier_shared' then
    raise exception 'Actualiza la cartera para confirmar la versión vigente del recordatorio.';
  end if;
  if v_status = 'acknowledged' then return true; end if;
  update public.credit_custom_reminders
  set status = 'acknowledged', acknowledged_at = clock_timestamp(), acknowledged_by = v_actor,
      last_shown_at = clock_timestamp(), updated_by = v_actor
  where id = p_reminder_id and status in ('scheduled','due');
  if not found then raise exception 'El recordatorio ya no está activo.'; end if;
  return true;
end;
$$;
revoke all on function public.acknowledge_credit_custom_reminder(uuid) from public, anon, authenticated, service_role;
grant execute on function public.acknowledge_credit_custom_reminder(uuid) to authenticated;

-- A shared reminder can be edited by a different cashier while the due dialog
-- is open. Acknowledgement must refer to the exact cycle that was displayed.
create or replace function public.acknowledge_credit_custom_reminder_checked(
  p_reminder_id uuid, p_expected_updated_at timestamptz
) returns boolean language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := auth.uid(); v_client_id uuid;
begin
  if not exists (select 1 from public.profiles p where p.id = v_actor and p.role = 'quote'
    and coalesce(p.employment_status, true) and p.deleted_at is null) then
    raise exception 'Solo Caja activa puede atender recordatorios compartidos.';
  end if;
  if p_expected_updated_at is null then
    raise exception 'El recordatorio requiere una versión vigente.';
  end if;
  select r.client_id into v_client_id from public.credit_custom_reminders r
  where r.id = p_reminder_id and r.visibility_scope = 'cashier_shared';
  if not found then raise exception 'Recordatorio no disponible.'; end if;
  perform pg_advisory_xact_lock(hashtextextended('neonprint-credit:' || v_client_id::text, 0));
  if not public.can_access_credit_custom_reminder(p_reminder_id) then
    raise exception 'No tienes permiso para marcar este recordatorio.';
  end if;
  update public.credit_custom_reminders r
  set status = 'acknowledged', acknowledged_at = clock_timestamp(), acknowledged_by = v_actor,
      last_shown_at = clock_timestamp(), updated_by = v_actor
  where r.id = p_reminder_id and r.client_id = v_client_id
    and r.visibility_scope = 'cashier_shared' and r.status in ('scheduled','due')
    and r.updated_at = p_expected_updated_at;
  if not found then raise exception 'El recordatorio cambió. Actualiza la cartera y vuelve a intentarlo.'; end if;
  return true;
end;
$$;
revoke all on function public.acknowledge_credit_custom_reminder_checked(uuid,timestamptz) from public, anon, authenticated, service_role;
grant execute on function public.acknowledge_credit_custom_reminder_checked(uuid,timestamptz) to authenticated;

-- A display-only dismissal must not modify the shared reminder or invalidate
-- an edit version. Keep legacy behaviour for reminder rows outside Caja.
create or replace function public.touch_credit_custom_reminders(p_reminder_ids uuid[])
returns integer language plpgsql security definer set search_path = '' as $$
declare v_count integer;
begin
  if auth.uid() is null then raise exception 'No tienes una sesión activa.'; end if;
  update public.credit_custom_reminders r set last_shown_at = clock_timestamp()
  where r.id = any(coalesce(p_reminder_ids, '{}'::uuid[]))
    and r.visibility_scope <> 'cashier_shared'
    and public.can_access_credit_custom_reminder(r.id);
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke all on function public.touch_credit_custom_reminders(uuid[]) from public, anon, authenticated, service_role;
grant execute on function public.touch_credit_custom_reminders(uuid[]) to authenticated;

create or replace function private.cancel_credit_reminder_when_client_clear()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.status <> 'open' or (new.status = 'open' and new.client_id = old.client_id) then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended('neonprint-credit:' || old.client_id::text, 0));
  if not private.credit_client_has_open_receivable(old.client_id) then
    update public.credit_custom_reminders set status = 'cancelled', cancelled_at = clock_timestamp(),
      cancelled_by = auth.uid(), updated_by = auth.uid(), cancellation_reason = 'Cliente sin créditos pendientes.'
    where client_id = old.client_id and visibility_scope = 'cashier_shared' and status in ('scheduled','due');
  end if;
  return new;
end;
$$;
revoke all on function private.cancel_credit_reminder_when_client_clear() from public, anon, authenticated, service_role;
create trigger trg_cancel_credit_reminder_when_client_clear
  after update of status, client_id on public.accounts_receivable
  for each row execute function private.cancel_credit_reminder_when_client_clear();

-- Already-notified migrated reminders keep their existing notified_at. Cancel
-- orphaned active shared reminders after migration without inventing a payment.
update public.credit_custom_reminders r
set status = 'cancelled', cancelled_at = clock_timestamp(), cancellation_reason = 'Cliente sin créditos pendientes.'
where r.visibility_scope = 'cashier_shared' and r.status in ('scheduled','due')
  and not private.credit_client_has_open_receivable(r.client_id);

create or replace function private.dispatch_due_credit_reminders()
returns integer language plpgsql security definer set search_path = '' as $$
declare v_candidate record; v_reminder public.credit_custom_reminders%rowtype;
  v_recipient uuid; v_inserted uuid; v_count integer := 0; v_any boolean;
begin
  for v_candidate in
    select candidates.id, candidates.client_id from (
      select r.id, r.client_id from public.credit_custom_reminders r
      where r.status in ('scheduled','due') and r.remind_at <= clock_timestamp()
        and r.notified_at is null
      order by r.remind_at, r.id limit 50
    ) candidates order by candidates.client_id, candidates.id
  loop
    -- Dispatcher processes multiple clients. Never wait for a client held by
    -- an order writer or another dispatcher; its next run will retry.
    if not pg_try_advisory_xact_lock(hashtextextended('neonprint-credit:' || v_candidate.client_id::text, 0)) then continue; end if;
    select * into v_reminder from public.credit_custom_reminders r
    where r.id = v_candidate.id and r.client_id = v_candidate.client_id
      and r.status in ('scheduled','due') and r.notified_at is null
      and r.remind_at <= clock_timestamp() for update;
    if not found then continue; end if;
    if not private.credit_client_has_open_receivable(v_reminder.client_id) then
      update public.credit_custom_reminders set status = 'cancelled', cancelled_at = clock_timestamp(),
        cancellation_reason = 'Cliente sin créditos pendientes.' where id = v_reminder.id;
      continue;
    end if;
    v_any := false;
    foreach v_recipient in array public.get_credit_reminder_notification_recipients(v_reminder.id) loop
      v_any := true;
      v_inserted := null;
      insert into private.credit_reminder_deliveries(reminder_id, notification_cycle, recipient_id)
      values(v_reminder.id, v_reminder.notification_cycle, v_recipient)
      on conflict do nothing returning recipient_id into v_inserted;
      if v_inserted is not null then
        -- This is a scheduled system notice, not a user's own action. Inserting
        -- directly avoids notify_many's intentional suppression of the caller.
        -- Existing notification triggers still enforce the browser-push rules.
        insert into public.notifications(user_id, type, title, message, metadata)
        values(v_recipient, 'info', 'Recordatorio de crédito', 'Tienes órdenes de crédito pendientes para revisar.',
          jsonb_build_object('event_kind','credit_client_reminder_due','reminder_id',v_reminder.id,
            'event_id',v_reminder.id::text || ':' || v_reminder.notification_cycle::text,
            'client_id',v_reminder.client_id,'remind_at',v_reminder.remind_at));
      end if;
    end loop;
    if v_any then
      update public.credit_custom_reminders set status = 'due', notified_at = clock_timestamp() where id = v_reminder.id;
      v_count := v_count + 1;
    end if;
  end loop;
  return v_count;
end;
$$;
revoke all on function private.dispatch_due_credit_reminders() from public, anon, authenticated, service_role;

create or replace function public.dispatch_due_credit_reminder_notifications()
returns integer language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('quote', 'admin')
    and coalesce(p.employment_status,true) and p.deleted_at is null) then
    raise exception 'No tienes permiso para emitir recordatorios.';
  end if;
  return private.dispatch_due_credit_reminders();
end;
$$;
revoke all on function public.dispatch_due_credit_reminder_notifications() from public, anon, authenticated, service_role;
grant execute on function public.dispatch_due_credit_reminder_notifications() to authenticated;

-- pg_cron runs as the privileged migration owner, not through the authenticated
-- wrapper. The staging baseline may omit job rows, so schedule by stable name.
do $$
begin
  if to_regclass('cron.job') is not null then
    perform cron.schedule('dispatch-due-credit-reminders', '*/15 * * * *',
      'select private.dispatch_due_credit_reminders();');
  end if;
end;
$$;

notify pgrst, 'reload schema';

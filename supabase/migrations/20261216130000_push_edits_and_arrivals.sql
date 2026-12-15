-- Push = "something NEW landed on your desk". Closes three gaps found in the review of returns/edits:
--  1. Edits made after an order left the editor's stage notified nobody downstream (only seller->designer/Caja existed):
--     designer/seller/Caja edits now notify the participating producers (in production), Delivery (handed over) or Caja (designer edit).
--  2. A file added to an order that is already in production now notifies the producer it is assigned to.
--  3. A delivered order now tells the requesting seller (who owes the client an answer), pushed.
-- Overdue notices already reach the stage owner (designer/Caja/producers/Delivery) and are already in the push allow-list.

create or replace function public.notification_should_push(
  p_event_kind text,
  p_status text,
  p_recipient_role text
) returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when coalesce(p_event_kind, '') = '' then false
    when coalesce(p_recipient_role, '') in ('admin', 'semi_admin') then p_event_kind in (
      'order_cancelled', 'order_delivery_overdue', 'admin_intervention_notice', 'credit_client_reminder_due'
    )
    when p_event_kind = 'status_changed' then false
    else p_event_kind in (
      'designer_assigned', 'quote_assigned', 'production_assigned', 'production_reassigned',
      'production_file_transfer_assigned', 'production_file_sent_to_termination_assigned',
      'file_assigned', 'file_reassignment', 'stage_responsibility_assigned',
      'production_authorized', 'partial_payment_completed',
      'returned_to_designer', 'returned_to_seller', 'order_returned_to_cashier',
      'delivery_rework', 'delivery_rework_returned_to_delivery',
      'order_sent_to_delivery', 'order_delivered_to_seller',
      'order_edited', 'production_file_added',
      'seller_updated_order', 'seller_edited_quote_order', 'admin_order_edit_area_notice', 'order_cancelled',
      'admin_intervention_notice', 'order_delivery_overdue', 'credit_client_reminder_due'
    )
  end;
$$;

revoke all on function public.notification_should_push(text, text, text) from public, anon, authenticated;

-- (3) delivered -> requesting seller
create or replace function public.handle_order_milestone_notification()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_client text := coalesce(new.client_name, 'cliente');
  v_meta jsonb;
  v_designer uuid[] := array[]::uuid[];
  v_caja uuid[] := array[]::uuid[];
  v_delivery uuid[] := array[]::uuid[];
  v_sellers uuid[] := array[]::uuid[];
  v_requesters uuid[];
begin
  if tg_op <> 'UPDATE' then return new; end if;
  if current_setting('app.neonprint_order_command', true) is not distinct from 'delivery_rework' then return new; end if;

  v_meta := jsonb_build_object(
    'status', new.status,
    'previous_status', old.status,
    'payment_status', new.payment_status,
    'client_name', new.client_name,
    'order_type', new.order_type,
    'actor_id', v_actor
  );

  select coalesce(array_agg(p.id), array[]::uuid[]) into v_designer
  from public.profiles p
  where p.id = new.designer_id and p.role = 'designer' and coalesce(p.employment_status, true) and p.deleted_at is null;

  select coalesce(array_agg(p.id), array[]::uuid[]) into v_caja
  from public.profiles p
  where p.id = new.quote_id and p.role = 'quote' and coalesce(p.employment_status, true) and p.deleted_at is null;

  select coalesce(array_agg(p.id), array[]::uuid[]) into v_delivery
  from public.profiles p
  where p.id = new.delivery_id and p.role = 'delivery' and coalesce(p.employment_status, true) and p.deleted_at is null;

  v_requesters := array_remove(array[new.seller_id, new.created_by], null);

  select coalesce(array_agg(distinct p.id), array[]::uuid[]) into v_sellers
  from public.profiles p
  where p.id = any(v_requesters) and p.role = 'seller' and coalesce(p.employment_status, true) and p.deleted_at is null;

  if new.status is distinct from old.status then
    if new.status = 'in_Production' and old.status not in ('in_Production', 'in_Termination', 'in_Completed') then
      perform public.notify_many(
        array_remove(v_designer || v_caja || v_requesters, v_actor),
        'order_updated',
        'Orden en produccion',
        'La orden de ' || v_client || ' paso a Produccion.',
        new.id,
        v_meta || jsonb_build_object('event_kind', 'order_in_production')
      );
    elsif new.status = 'in_Completed' then
      perform public.notify_many(
        array_remove(v_delivery, v_actor),
        'order_updated',
        'Nueva orden para entregar',
        'La orden de ' || v_client || ' esta lista para entrega.',
        new.id,
        v_meta || jsonb_build_object('event_kind', 'order_sent_to_delivery')
      );
      perform public.notify_many(
        array_remove(v_caja, v_actor),
        'order_updated',
        'Orden enviada a entrega',
        'La orden de ' || v_client || ' fue enviada a Entrega.',
        new.id,
        v_meta || jsonb_build_object('event_kind', 'order_sent_to_delivery_info')
      );
    elsif new.status = 'in_Delivered' then
      perform public.notify_many(
        array_remove(v_caja, v_actor),
        'order_updated',
        'Orden entregada',
        'La orden de ' || v_client || ' fue entregada al cliente.',
        new.id,
        v_meta || jsonb_build_object('event_kind', 'order_delivered')
      );
      perform public.notify_many(
        array_remove(v_sellers, v_actor),
        'order_updated',
        'Orden entregada al cliente',
        'La orden de ' || v_client || ' fue entregada. Puedes avisar al cliente.',
        new.id,
        v_meta || jsonb_build_object('event_kind', 'order_delivered_to_seller')
      );
    end if;
  end if;

  return new;
end;
$$;

-- (1) edits after the order left the editor's stage
create or replace function public.handle_order_edit_notification()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_client text := coalesce(new.client_name, 'cliente');
  v_recipients uuid[] := array[]::uuid[];
  v_meta jsonb;
begin
  if tg_op <> 'UPDATE' then return new; end if;
  if new.status is distinct from old.status then return new; end if;
  if current_setting('app.neonprint_order_command', true) is not distinct from 'delivery_rework' then return new; end if;
  if not (
    new.client_name is distinct from old.client_name
    or new.client_contact is distinct from old.client_contact
    or new.description is distinct from old.description
    or new.material is distinct from old.material
    or new.termination_type is distinct from old.termination_type
    or new.delivery_date is distinct from old.delivery_date
    or new.preview_image is distinct from old.preview_image
  ) then return new; end if;

  select p.role into v_role from public.profiles p where p.id = v_actor;
  if v_role is null or v_role not in ('designer', 'seller', 'quote') then return new; end if;

  if new.status in ('in_Production', 'in_Termination') then
    select coalesce(array_agg(distinct opa.assigned_to), array[]::uuid[]) into v_recipients
    from public.order_production_assignments opa
    where opa.order_id = new.id and opa.assigned_to is not null;
  elsif new.status = 'in_Completed' then
    v_recipients := array_remove(array[new.delivery_id], null);
  elsif new.status = 'in_Quote' and v_role = 'designer' then
    v_recipients := array_remove(array[new.quote_id], null);
  end if;

  select coalesce(array_agg(distinct p.id), array[]::uuid[]) into v_recipients
  from public.profiles p
  where p.id = any(v_recipients) and p.id is distinct from v_actor
    and coalesce(p.employment_status, true) and p.deleted_at is null;

  v_meta := jsonb_build_object(
    'status', new.status, 'client_name', new.client_name, 'order_type', new.order_type,
    'actor_id', v_actor, 'actor_role', v_role, 'event_kind', 'order_edited'
  );
  perform public.notify_many(
    v_recipients, 'order_updated', 'Orden editada',
    'La orden de ' || v_client || ' fue editada. Revisa los cambios.', new.id, v_meta
  );
  return new;
end;
$$;

drop trigger if exists trg_order_edit_notification on public.orders;
create trigger trg_order_edit_notification
  after update on public.orders
  for each row execute function public.handle_order_edit_notification();

-- (2) a file added while the order is already in production
create or replace function public.handle_production_file_added_notification()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_order public.orders;
begin
  if new.assigned_to is null or new.assigned_to is not distinct from v_actor then return new; end if;
  if current_setting('app.neonprint_order_command', true) is not distinct from 'delivery_rework' then return new; end if;
  select * into v_order from public.orders where id = new.order_id;
  if not found or v_order.status not in ('in_Production', 'in_Termination') then return new; end if;
  if not exists (
    select 1 from public.profiles p
    where p.id = new.assigned_to and coalesce(p.employment_status, true) and p.deleted_at is null
  ) then return new; end if;

  perform public.notify_many(
    array[new.assigned_to], 'order_updated', 'Archivo nuevo en una orden',
    'Se agrego un archivo a la orden de ' || coalesce(v_order.client_name, 'cliente') || '.',
    new.order_id,
    jsonb_build_object('status', v_order.status, 'client_name', v_order.client_name, 'actor_id', v_actor,
      'event_kind', 'production_file_added')
  );
  return new;
end;
$$;

drop trigger if exists trg_production_file_added_notification on public.order_production_files;
create trigger trg_production_file_added_notification
  after insert on public.order_production_files
  for each row execute function public.handle_production_file_added_notification();

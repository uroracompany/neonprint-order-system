-- Milestone notifications that the generic order trigger does not cover (kept in its own trigger so
-- handle_order_change_notification is untouched):
--   * order enters Production        -> designer, seller/creator and Caja   (status_changed skips in_Production)
--   * order is sent to Delivery      -> the assigned Delivery user (push) and Caja (in-app only)
--   * order is delivered             -> Caja (in-app only)
-- The person who performed the action is never notified. Delivery-rework movements are skipped (they have their own
-- notifications). notify_many de-duplicates exactly as for every other notification.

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
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.handle_order_milestone_notification() from public, anon, authenticated;

drop trigger if exists trg_order_milestone_notification on public.orders;
create trigger trg_order_milestone_notification
after update of status on public.orders
for each row execute function public.handle_order_milestone_notification();

-- Browser push policy: which in-app notifications are ALSO pushed to the device, and to whom.
-- Rule: push only what affects the recipient and was NOT done by them. The in-app notification is unchanged for everyone.
--  * Unknown event kinds are NOT pushed (safe default; classify new kinds here on purpose).
--  * Admins / semi-admins only get the urgent kinds (no firehose of status/payment copies).
--  * status_changed is never pushed (in-app only); the hand-off to Delivery has its own kind.
--  * Push means "something NEW landed on your desk": order_in_production / order_delivered are progress info, in-app only.
--  * Payment changes are never pushed (and are only shown in-app to Caja, see 20261215110000).
--  * Never push to the person who performed the action (metadata.actor_id = recipient).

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
      -- an order or file arrives to me
      'designer_assigned', 'quote_assigned', 'production_assigned', 'production_reassigned',
      'production_file_transfer_assigned', 'production_file_sent_to_termination_assigned',
      'file_assigned', 'file_reassignment', 'stage_responsibility_assigned',
      -- payment / authorization
      'production_authorized', 'partial_payment_completed',
      -- returns and rework
      'returned_to_designer', 'returned_to_seller', 'order_returned_to_cashier',
      'delivery_rework', 'delivery_rework_returned_to_delivery',
      -- milestones
      'order_sent_to_delivery',
      -- changes that affect my work
      'seller_updated_order', 'seller_edited_quote_order', 'admin_order_edit_area_notice', 'order_cancelled',
      -- urgent
      'admin_intervention_notice', 'order_delivery_overdue', 'credit_client_reminder_due'
    )
  end;
$$;

revoke all on function public.notification_should_push(text, text, text) from public, anon, authenticated;

create or replace function public.enqueue_browser_push_for_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dispatch_token text;
  v_project_url text;
  v_role text;
begin
  if new.user_id is null then return new; end if;

  select p.role into v_role from public.profiles p where p.id = new.user_id;
  if not public.notification_should_push(new.metadata->>'event_kind', new.metadata->>'status', v_role) then
    return new;
  end if;
  -- The person who performed the action never gets a push for it. Different RPCs name the actor differently.
  if new.user_id::text in (
    coalesce(new.metadata->>'actor_id', ''),
    coalesce(new.metadata->>'authorized_by', ''),
    coalesce(new.metadata->>'assigned_by', '')
  ) then
    return new;
  end if;

  insert into private.push_delivery_jobs(notification_id, subscription_id)
  select new.id, s.id
  from public.push_subscriptions s
  join public.profiles p on p.id = s.user_id
    and coalesce(p.employment_status, true) and p.deleted_at is null
  where s.user_id = new.user_id and s.enabled
  on conflict (notification_id, subscription_id) do nothing;

  if exists (
    select 1 from private.push_delivery_jobs j
    where j.notification_id = new.id and j.status = 'pending'
  ) then
    select d.decrypted_secret into v_dispatch_token
    from vault.decrypted_secrets d where d.name = 'browser_push_dispatch_token';
    select d.decrypted_secret into v_project_url
    from vault.decrypted_secrets d where d.name = 'project_url';

    if nullif(v_dispatch_token, '') is not null and nullif(v_project_url, '') is not null then
      perform net.http_post(
        url := v_project_url || '/functions/v1/browser-push',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'Authorization', 'Bearer ' || v_dispatch_token
        ),
        body := jsonb_build_object('action', 'dispatch')
      );
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.enqueue_browser_push_for_notification() from public, anon, authenticated;

-- One browser profile has ONE push endpoint per site. When another account signs in on the same browser, the device
-- (which holds the subscription keys) hands its subscription over to the new user, so a push is only ever delivered to
-- the person currently signed in on that browser. Possession of the matching keys proves the caller holds the device;
-- anyone else gets FORBIDDEN. Pending deliveries queued for the previous owner are dropped.
create or replace function public.claim_push_subscription(
  p_endpoint text,
  p_p256dh text,
  p_auth_key text
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_existing public.push_subscriptions;
begin
  if v_uid is null then raise exception 'FORBIDDEN'; end if;
  if not exists (
    select 1 from public.profiles p
    where p.id = v_uid and coalesce(p.employment_status, true) and p.deleted_at is null
  ) then raise exception 'FORBIDDEN'; end if;

  select * into v_existing from public.push_subscriptions where endpoint = p_endpoint for update;

  if found then
    if v_existing.user_id <> v_uid then
      if v_existing.p256dh is distinct from p_p256dh or v_existing.auth_key is distinct from p_auth_key then
        raise exception 'FORBIDDEN';
      end if;
      delete from private.push_delivery_jobs
      where subscription_id = v_existing.id and status in ('pending', 'processing');
    end if;
    update public.push_subscriptions
    set user_id = v_uid, p256dh = p_p256dh, auth_key = p_auth_key, enabled = true, updated_at = now()
    where id = v_existing.id;
  else
    insert into public.push_subscriptions(user_id, endpoint, p256dh, auth_key, enabled)
    values (v_uid, p_endpoint, p_p256dh, p_auth_key, true);
  end if;
end;
$$;

revoke all on function public.claim_push_subscription(text, text, text) from public, anon;
grant execute on function public.claim_push_subscription(text, text, text) to authenticated;

notify pgrst, 'reload schema';

-- Baseline patch 004: browser push (table, queue, functions, trigger and retry job).
-- Production had not received the push half of migration 20261204175028 when schema.sql was generated, and the migrations after the
-- baseline already use it. This is that half, word for word.

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth_key text not null,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint push_subscriptions_endpoint_allowed check (
    length(endpoint) <= 2048
    and endpoint ~* '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)+notify\.windows\.com)(:443)?([/?].*)?$'
    and endpoint !~ '[[:space:]#]'
  )
);

alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from public, anon;
grant select, insert, update, delete on public.push_subscriptions to authenticated;

drop policy if exists push_subscriptions_select_own on public.push_subscriptions;
create policy push_subscriptions_select_own on public.push_subscriptions
  for select to authenticated
  using (user_id = (select auth.uid()) and exists (
    select 1 from public.profiles p where p.id = (select auth.uid())
      and coalesce(p.employment_status, true) and p.deleted_at is null
  ));
drop policy if exists push_subscriptions_insert_own on public.push_subscriptions;
create policy push_subscriptions_insert_own on public.push_subscriptions
  for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (
    select 1 from public.profiles p where p.id = (select auth.uid())
      and coalesce(p.employment_status, true) and p.deleted_at is null
  ));
drop policy if exists push_subscriptions_update_own on public.push_subscriptions;
create policy push_subscriptions_update_own on public.push_subscriptions
  for update to authenticated
  using (user_id = (select auth.uid()) and exists (
    select 1 from public.profiles p where p.id = (select auth.uid())
      and coalesce(p.employment_status, true) and p.deleted_at is null
  ))
  with check (user_id = (select auth.uid()) and exists (
    select 1 from public.profiles p where p.id = (select auth.uid())
      and coalesce(p.employment_status, true) and p.deleted_at is null
  ));
drop policy if exists push_subscriptions_delete_own on public.push_subscriptions;
create policy push_subscriptions_delete_own on public.push_subscriptions
  for delete to authenticated
  using (user_id = (select auth.uid()) and exists (
    select 1 from public.profiles p where p.id = (select auth.uid())
      and coalesce(p.employment_status, true) and p.deleted_at is null
  ));

create table if not exists private.push_delivery_jobs (
  id uuid primary key default gen_random_uuid(),
  notification_id uuid not null references public.notifications(id) on delete cascade,
  subscription_id uuid not null references public.push_subscriptions(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'processing', 'sent', 'dead')),
  attempts integer not null default 0 check (attempts >= 0),
  next_attempt_at timestamptz not null default now(),
  last_error text,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  unique (notification_id, subscription_id)
);

revoke all on private.push_delivery_jobs from public, anon, authenticated;

create or replace function public.claim_browser_push_jobs(p_batch_limit integer default 50)
returns table (
  job_id uuid,
  subscription_id uuid,
  endpoint text,
  p256dh text,
  auth_key text,
  notification_id uuid,
  message text
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(auth.jwt()->>'role', '') <> 'service_role' then
    raise exception 'FORBIDDEN';
  end if;

  update private.push_delivery_jobs
  set status = 'dead', last_error = 'push_delivery_attempts_exhausted'
  where status = 'processing' and attempts >= 5 and next_attempt_at <= now();

  return query
  with candidates as (
    select j.id
    from private.push_delivery_jobs j
    join public.notifications n on n.id = j.notification_id
    join public.profiles p on p.id = n.user_id
      and coalesce(p.employment_status, true) and p.deleted_at is null
    join public.push_subscriptions s on s.id = j.subscription_id
      and s.user_id = n.user_id and s.enabled
    where j.attempts < 5
      and ((j.status = 'pending' and j.next_attempt_at <= now())
        or (j.status = 'processing' and j.next_attempt_at <= now()))
    order by j.created_at
    limit greatest(1, least(coalesce(p_batch_limit, 50), 50))
    for update skip locked
  ), claimed as (
    update private.push_delivery_jobs j
    set status = 'processing',
        attempts = j.attempts + 1,
        next_attempt_at = now() + interval '3 minutes'
    from candidates c
    where j.id = c.id
    returning j.id, j.subscription_id, j.notification_id
  )
  select c.id, s.id, s.endpoint, s.p256dh, s.auth_key, n.id, n.message
  from claimed c
  join public.push_subscriptions s on s.id = c.subscription_id and s.enabled
  join public.notifications n on n.id = c.notification_id and n.user_id = s.user_id
  join public.profiles p on p.id = n.user_id
    and coalesce(p.employment_status, true) and p.deleted_at is null;
end;
$$;

create or replace function public.finish_browser_push_job(
  p_job_id uuid,
  p_result text,
  p_error_code integer default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job private.push_delivery_jobs%rowtype;
begin
  if coalesce(auth.jwt()->>'role', '') <> 'service_role' then
    raise exception 'FORBIDDEN';
  end if;

  select * into v_job from private.push_delivery_jobs where id = p_job_id for update;
  if not found then return; end if;

  if p_result = 'sent' then
    update private.push_delivery_jobs
    set status = 'sent', sent_at = now(), last_error = null
    where id = p_job_id;
  elsif p_result = 'expired' then
    delete from public.push_subscriptions where id = v_job.subscription_id;
  else
    update private.push_delivery_jobs
    set status = case when attempts >= 5 then 'dead' else 'pending' end,
        last_error = left('push_http_' || coalesce(p_error_code::text, 'unknown'), 80),
        next_attempt_at = now() + make_interval(secs => least(60 * power(2, greatest(attempts - 1, 0))::integer, 1800))
    where id = p_job_id;
  end if;
end;
$$;

revoke all on function public.claim_browser_push_jobs(integer) from public, anon, authenticated;
grant execute on function public.claim_browser_push_jobs(integer) to service_role;
revoke all on function public.finish_browser_push_job(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.finish_browser_push_job(uuid, text, integer) to service_role;

create or replace function public.enqueue_browser_push_for_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dispatch_token text;
  v_project_url text;
begin
  if new.user_id is null then return new; end if;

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
drop trigger if exists enqueue_browser_push_for_notification on public.notifications;
create trigger enqueue_browser_push_for_notification
  after insert on public.notifications
  for each row execute function public.enqueue_browser_push_for_notification();

create extension if not exists pg_cron with schema extensions;
create extension if not exists pg_net with schema extensions;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'dispatch-browser-push-retries') then
    perform cron.unschedule('dispatch-browser-push-retries');
  end if;
end;
$$;

select cron.schedule(
  'dispatch-browser-push-retries',
  '* * * * *',
  $$
    with push_secrets as (
      select
        max(decrypted_secret) filter (where name = 'project_url') as project_url,
        max(decrypted_secret) filter (where name = 'browser_push_dispatch_token') as dispatch_token
      from vault.decrypted_secrets
      where name in ('project_url', 'browser_push_dispatch_token')
    )
    select net.http_post(
      url := push_secrets.project_url || '/functions/v1/browser-push',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || push_secrets.dispatch_token
      ),
      body := jsonb_build_object('action', 'dispatch')
    ) from push_secrets
    where nullif(push_secrets.project_url, '') is not null
      and nullif(push_secrets.dispatch_token, '') is not null;
  $$
);

notify pgrst, 'reload schema';

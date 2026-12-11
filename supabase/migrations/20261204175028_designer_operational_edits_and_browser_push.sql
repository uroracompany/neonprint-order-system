create or replace function public.designer_update_order_assets(
  p_order_id uuid,
  p_expected_updated_at timestamptz,
  p_changes jsonb,
  p_new_production_files jsonb default '[]'::jsonb
)
returns public.orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_order public.orders%rowtype;
  v_updated public.orders%rowtype;
  v_current_urls jsonb;
  v_next_urls jsonb;
  v_current_references jsonb;
  v_next_references jsonb;
  v_file jsonb;
  v_url text;
  v_key text;
  v_delivery_date_text text;
  v_delivery_date date;
begin
  if v_actor is null or not exists (
    select 1 from public.profiles p
    where p.id = v_actor and p.role = 'designer'
      and coalesce(p.employment_status, true) and p.deleted_at is null
  ) then raise exception 'Solo Diseno activo puede actualizar archivos.'; end if;
  if p_expected_updated_at is null
     or jsonb_typeof(coalesce(p_changes, '{}'::jsonb)) <> 'object'
     or jsonb_typeof(coalesce(p_new_production_files, '[]'::jsonb)) <> 'array' then
    raise exception 'ORDER_STALE';
  end if;
  for v_key in select jsonb_object_keys(p_changes) loop
    if v_key not in ('order_file_url', 'preview_image', 'reference_images', 'description', 'material', 'termination_type', 'delivery_date') then
      raise exception 'Campo no permitido: %', v_key;
    end if;
  end loop;
  select * into v_order from public.orders where id = p_order_id for update;
  if not found or v_order.designer_id is distinct from v_actor
     or v_order.status <> 'in_Design' or coalesce(v_order.is_archived, false)
     or coalesce(v_order.is_archived_designer, false) then
    raise exception 'La orden no esta disponible en Diseno.';
  end if;
  if v_order.updated_at is distinct from p_expected_updated_at then raise exception 'ORDER_STALE'; end if;
  if p_changes ? 'description' then
    if jsonb_typeof(p_changes->'description') <> 'string'
       or nullif(btrim(p_changes->>'description'), '') is null
       or length(btrim(p_changes->>'description')) > 5000 then
      raise exception 'La descripcion debe tener entre 1 y 5000 caracteres.';
    end if;
  end if;
  if p_changes ? 'material' and jsonb_typeof(p_changes->'material') not in ('string', 'null') then
    raise exception 'El material no es valido.';
  end if;
  if p_changes ? 'material' and length(btrim(coalesce(p_changes->>'material', ''))) > 200 then
    raise exception 'El material supera el limite permitido.';
  end if;
  if p_changes ? 'termination_type' and jsonb_typeof(p_changes->'termination_type') not in ('string', 'null') then
    raise exception 'La terminacion no es valida.';
  end if;
  if p_changes ? 'termination_type' and length(btrim(coalesce(p_changes->>'termination_type', ''))) > 200 then
    raise exception 'La terminacion supera el limite permitido.';
  end if;
  if p_changes ? 'delivery_date' then
    if jsonb_typeof(p_changes->'delivery_date') not in ('string', 'null') then
      raise exception 'La fecha de entrega debe tener formato AAAA-MM-DD.';
    end if;
    v_delivery_date_text := nullif(btrim(p_changes->>'delivery_date'), '');
    if v_delivery_date_text is not null and v_delivery_date_text !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
      raise exception 'La fecha de entrega debe tener formato AAAA-MM-DD.';
    end if;
    if v_delivery_date_text is not null then
      begin
        v_delivery_date := v_delivery_date_text::date;
      exception when others then
        raise exception 'La fecha de entrega no es valida.';
      end;
      if v_delivery_date is distinct from v_order.delivery_date
         and v_delivery_date < (now() at time zone 'America/Asuncion')::date then
        raise exception 'La fecha de entrega no puede ser anterior a hoy.';
      end if;
    end if;
  end if;

  v_current_urls := case when nullif(trim(coalesce(v_order.order_file_url, '')), '') is null then '[]'::jsonb
    when left(trim(v_order.order_file_url), 1) = '[' then v_order.order_file_url::jsonb
    else jsonb_build_array(v_order.order_file_url) end;
  v_next_urls := case when p_changes ? 'order_file_url' then p_changes->'order_file_url' else v_current_urls end;
  -- Existing clients send this legacy field as JSON text inside p_changes. Keep
  -- accepting only a text value that itself decodes to an array; all other
  -- shapes remain rejected below.
  if jsonb_typeof(v_next_urls) = 'string' then
    begin
      v_next_urls := (v_next_urls #>> '{}')::jsonb;
    exception when others then
      raise exception 'Los archivos de diseno no son validos.';
    end;
  end if;
  if jsonb_typeof(v_current_urls) <> 'array' or jsonb_typeof(v_next_urls) <> 'array'
     or exists (select 1 from jsonb_array_elements(v_next_urls) item where jsonb_typeof(item) <> 'string') then
    raise exception 'Los archivos de diseno no son validos.';
  end if;
  if exists (select 1 from jsonb_array_elements_text(v_current_urls) old_item(value)
    where not exists (select 1 from jsonb_array_elements_text(v_next_urls) next_item(value) where next_item.value = old_item.value)) then
    raise exception 'Usa el comando de retirada para eliminar un archivo existente.';
  end if;

  for v_file in select value from jsonb_array_elements(p_new_production_files) loop
    v_url := nullif(trim(v_file->>'url'), '');
    if v_url is null or nullif(trim(v_file->>'public_label'), '') is null
       or nullif(trim(v_file->>'production_area_code'), '') is null
       or exists (select 1 from jsonb_array_elements_text(v_current_urls) item(value) where item.value = v_url)
       or not exists (select 1 from jsonb_array_elements_text(v_next_urls) item(value) where item.value = v_url)
       or not exists (select 1 from public.order_files f where f.order_id = p_order_id
         and f.category = 'design' and f.status = 'uploaded' and f.deleted_at is null
         and f.bucket = 'order-docs' and f.object_key like ('orders/' || p_order_id::text || '/files/%')
         and (('r2://' || f.bucket || '/' || f.object_key) = v_url
           or ('supabase://' || f.bucket || '/' || f.object_key) = v_url)) then
      raise exception 'Archivo de diseno invalido o no asociado a la orden.';
    end if;
  end loop;
  if exists (select 1 from jsonb_array_elements_text(v_next_urls) item(value)
    where not exists (select 1 from jsonb_array_elements_text(v_current_urls) old_item(value) where old_item.value = item.value)
      and not exists (select 1 from jsonb_array_elements(p_new_production_files) new_file where nullif(trim(new_file.value->>'url'), '') = item.value)) then
    raise exception 'Los nuevos archivos deben incluir su metadata de produccion.';
  end if;

  if p_changes ? 'preview_image' and nullif(trim(coalesce(v_order.preview_image, '')), '') is not null
     and (p_changes->>'preview_image') is distinct from v_order.preview_image then
    raise exception 'Usa el comando de retirada para reemplazar la orden de trabajo existente.';
  end if;
  if p_changes ? 'preview_image' and nullif(trim(coalesce(p_changes->>'preview_image', '')), '') is not null
     and not exists (select 1 from public.order_files f where f.order_id = p_order_id
       and f.category = 'preview' and f.status = 'uploaded' and f.deleted_at is null
       and f.bucket = 'order-previews' and f.object_key like ('orders/' || p_order_id::text || '/preview/%')
       and (('r2://' || f.bucket || '/' || f.object_key) = p_changes->>'preview_image'
         or ('supabase://' || f.bucket || '/' || f.object_key) = p_changes->>'preview_image')) then
    raise exception 'La orden de trabajo no tiene un registro seguro de almacenamiento.';
  end if;

  v_current_references := coalesce(v_order.reference_images, '[]'::jsonb);
  v_next_references := case when p_changes ? 'reference_images' then p_changes->'reference_images' else v_current_references end;
  if jsonb_typeof(v_current_references) <> 'array' or jsonb_typeof(v_next_references) <> 'array'
     or exists (select 1 from jsonb_array_elements(v_next_references) item where jsonb_typeof(item) <> 'string')
     or exists (select 1 from jsonb_array_elements_text(v_current_references) old_item(value)
       where not exists (select 1 from jsonb_array_elements_text(v_next_references) next_item(value) where next_item.value = old_item.value)) then
    raise exception 'Usa el comando de retirada para eliminar una referencia existente.';
  end if;
  if exists (select 1 from jsonb_array_elements_text(v_next_references) item(value)
    where not exists (select 1 from jsonb_array_elements_text(v_current_references) old_item(value) where old_item.value = item.value)
      and not exists (select 1 from public.order_files f where f.order_id = p_order_id
        and f.category = 'reference' and f.status = 'uploaded' and f.deleted_at is null
        and (('r2://' || f.bucket || '/' || f.object_key) = item.value
          or ('supabase://' || f.bucket || '/' || f.object_key) = item.value))) then
    raise exception 'La referencia no tiene un registro seguro de almacenamiento.';
  end if;

  perform set_config('app.neonprint_order_command', 'on', true);
  update public.orders set
    description = case when p_changes ? 'description' then btrim(p_changes->>'description') else description end,
    material = case when p_changes ? 'material' then nullif(btrim(p_changes->>'material'), '') else material end,
    termination_type = case when p_changes ? 'termination_type' then nullif(btrim(p_changes->>'termination_type'), '') else termination_type end,
    delivery_date = case when p_changes ? 'delivery_date' then v_delivery_date else delivery_date end,
    order_file_url = case when p_changes ? 'order_file_url' then v_next_urls::text else order_file_url end,
    preview_image = case when p_changes ? 'preview_image' then p_changes->>'preview_image' else preview_image end,
    reference_images = case when p_changes ? 'reference_images' then v_next_references else reference_images end,
    updated_at = now(), updated_by = v_actor where id = p_order_id returning * into v_updated;
  for v_file in select value from jsonb_array_elements(p_new_production_files) loop
    insert into public.order_production_files(order_id, url, filename, public_label, production_area_code, status, created_by, updated_by)
    values (p_order_id, trim(v_file->>'url'), coalesce(nullif(trim(v_file->>'filename'), ''), 'Archivo'), trim(v_file->>'public_label'), trim(v_file->>'production_area_code'), 'pending', v_actor, v_actor)
    on conflict (order_id, url) do update set filename = excluded.filename, public_label = excluded.public_label,
      production_area_code = excluded.production_area_code, updated_by = excluded.updated_by, updated_at = now();
  end loop;
  return v_updated;
end;
$$;

revoke all on function public.designer_update_order_assets(uuid, timestamptz, jsonb, jsonb) from public, anon;
grant execute on function public.designer_update_order_assets(uuid, timestamptz, jsonb, jsonb) to authenticated;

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

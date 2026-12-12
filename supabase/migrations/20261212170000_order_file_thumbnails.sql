-- Small WebP thumbnails generated in the browser, stored next to the file
-- metadata so lists can paint them without signed URLs or extra API calls.
create table if not exists public.order_file_thumbnails (
  order_file_id uuid primary key references public.order_files(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  data_url text not null check (
    data_url ~ '^data:image/webp;base64,[A-Za-z0-9+/=]+$' and length(data_url) <= 90000
  ),
  lqip text check (lqip is null or (lqip ~ '^data:image/webp;base64,[A-Za-z0-9+/=]+$' and length(lqip) <= 3000)),
  width integer not null check (width between 1 and 1024),
  height integer not null check (height between 1 and 1024),
  source text not null default 'client' check (source in ('client', 'backfill')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_order_file_thumbnails_order on public.order_file_thumbnails(order_id);

alter table public.order_file_thumbnails enable row level security;
revoke all on public.order_file_thumbnails from public, anon, authenticated;
grant select on public.order_file_thumbnails to authenticated;

-- A thumbnail is readable exactly when its order_files row is readable: the
-- subquery runs under the caller's RLS, so no access rule is duplicated here.
drop policy if exists order_file_thumbnails_select_via_order_file on public.order_file_thumbnails;
create policy order_file_thumbnails_select_via_order_file on public.order_file_thumbnails
  for select to authenticated
  using (exists (select 1 from public.order_files f where f.id = order_file_thumbnails.order_file_id));

create or replace function public.set_order_file_thumbnail(
  p_order_id uuid,
  p_order_file_id uuid,
  p_data_url text,
  p_lqip text,
  p_width integer,
  p_height integer
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_order public.orders%rowtype;
  v_file public.order_files%rowtype;
begin
  if v_actor is null or not exists (
    select 1 from public.profiles p
    where p.id = v_actor and coalesce(p.employment_status, true) and p.deleted_at is null
  ) then
    raise exception 'Solo un usuario activo puede guardar miniaturas.';
  end if;

  select * into v_order from public.orders where id = p_order_id;
  select * into v_file from public.order_files
    where id = p_order_file_id and order_id = p_order_id and status = 'uploaded' and deleted_at is null;
  if v_order.id is null or v_file.id is null then
    raise exception 'El archivo no existe o no está disponible.';
  end if;
  if v_file.category = 'payment' then
    raise exception 'Los comprobantes de pago no tienen miniatura.';
  end if;

  -- Same people who can add/replace order files: admin and operators, or the
  -- order's own creator / seller / designer / Caja.
  -- Every operand is coalesced: `x in (a, null)` is NULL (not false) when x does
  -- not match, and `if not NULL` would silently skip the exception.
  if not (
    coalesce(public.current_profile_is_admin(), false)
    or coalesce(public.current_profile_is_order_operator(), false)
    or coalesce(v_actor in (v_order.created_by, v_order.seller_id, v_order.designer_id, v_order.quote_id), false)
  ) then
    raise exception 'No tienes permiso para guardar la miniatura de este archivo.';
  end if;

  if p_data_url is null or p_data_url !~ '^data:image/webp;base64,[A-Za-z0-9+/=]+$' or length(p_data_url) > 90000 then
    raise exception 'La miniatura no es válida.';
  end if;
  if p_lqip is not null and (p_lqip !~ '^data:image/webp;base64,[A-Za-z0-9+/=]+$' or length(p_lqip) > 3000) then
    raise exception 'El marcador de la miniatura no es válido.';
  end if;
  if p_width is null or p_height is null or p_width not between 1 and 1024 or p_height not between 1 and 1024 then
    raise exception 'Las dimensiones de la miniatura no son válidas.';
  end if;

  insert into public.order_file_thumbnails(order_file_id, order_id, data_url, lqip, width, height, source)
  values (p_order_file_id, p_order_id, p_data_url, p_lqip, p_width, p_height, 'client')
  on conflict (order_file_id) do update
    set data_url = excluded.data_url, lqip = excluded.lqip,
        width = excluded.width, height = excluded.height, updated_at = now();
end;
$$;

revoke all on function public.set_order_file_thumbnail(uuid, uuid, text, text, integer, integer) from public, anon;
grant execute on function public.set_order_file_thumbnail(uuid, uuid, text, text, integer, integer) to authenticated;

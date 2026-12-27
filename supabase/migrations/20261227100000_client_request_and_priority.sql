-- What the client asked for, written by whoever attends them, and the priority of an order that already exists (ADR 0018).
-- Reverse: supabase/rollback/20261227100000_client_request_and_priority.sql

-- Apart from the order: writing here never collides with whoever is working on it. Nothing is rewritten: a change is another entry,
-- and one written by mistake is hidden, not erased.
create table public.order_requests (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  author_id uuid references public.profiles(id) on delete set null,
  body text not null default '' check (char_length(body) <= 2000),
  file_ids uuid[] not null default '{}' check (cardinality(file_ids) <= 6),
  created_at timestamptz not null default clock_timestamp(),
  removed_at timestamptz,
  check (body <> '' or cardinality(file_ids) > 0)
);
create index order_requests_order_idx on public.order_requests(order_id, created_at);
create index order_requests_author_idx on public.order_requests(author_id);
-- Only through the functions below.
alter table public.order_requests enable row level security;
revoke all on public.order_requests from public, anon, authenticated;

create trigger trg_broadcast_order_request_change after insert or update on public.order_requests
  for each row execute function public.broadcast_production_file_realtime_change();

-- Whoever sold it, or Administración and Semi-Administración, who attend any client.
create function private.attends_order(p_order public.orders) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p where p.id = auth.uid() and coalesce(p.employment_status, true) and p.deleted_at is null
      and (p.role in ('admin', 'semi_admin') or p.id in (p_order.seller_id, p_order.created_by))
  );
$$;
revoke all on function private.attends_order(public.orders) from public, anon, authenticated;

create function public.list_order_requests(p_order_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id, 'body', r.body, 'created_at', r.created_at, 'author_name', author.name,
    'can_remove', coalesce(r.author_id = auth.uid(), false) or public.current_profile_is_admin(),
    'files', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'name', f.original_filename,
        'reference', f.provider || '://' || f.bucket || '/' || f.object_key) order by array_position(r.file_ids, f.id)), '[]'::jsonb)
      from public.order_files f where f.id = any(r.file_ids) and f.deleted_at is null)
  ) order by r.created_at desc), '[]'::jsonb)
  from public.order_requests r
  join public.orders o on o.id = r.order_id
  left join public.profiles author on author.id = r.author_id
  where r.order_id = p_order_id and r.removed_at is null
    and (private.attends_order(o) or (o.designer_id = auth.uid() and public.current_profile_role() is not null));
$$;

create function public.add_order_request(p_order_id uuid, p_body text, p_file_ids uuid[] default '{}') returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders%rowtype;
  v_body text := btrim(coalesce(p_body, ''));
  v_files uuid[] := coalesce(p_file_ids, '{}');
  v_id uuid;
begin
  select * into v_order from public.orders where id = p_order_id for share;
  if v_order.id is null or not private.attends_order(v_order) then raise exception 'Solo quien atiende al cliente escribe lo que pidió.'; end if;
  if v_order.status in ('in_Delivered', 'cancelled') or coalesce(v_order.is_archived, false) or coalesce(v_order.is_archived_admin, false) then
    raise exception 'La orden ya está cerrada.';
  end if;
  if v_body = '' and cardinality(v_files) = 0 then raise exception 'Escribe lo que pidió el cliente o agrega una foto.'; end if;
  if char_length(v_body) > 2000 then raise exception 'El pedido es demasiado largo: usa 2,000 letras o menos.'; end if;
  if cardinality(v_files) > 6 then raise exception 'Agrega hasta 6 fotos cada vez.'; end if;
  if exists (select 1 from unnest(v_files) as chosen(id) where not private.is_invoice_receipt(chosen.id, p_order_id)) then
    raise exception 'Una de las fotos no pertenece a esta orden. Agrégala otra vez.';
  end if;
  insert into public.order_requests(order_id, author_id, body, file_ids) values (p_order_id, auth.uid(), v_body, v_files) returning id into v_id;

  -- Before it reaches Diseño nobody else is working on it.
  if v_order.status <> 'Pending' and v_order.designer_id is distinct from auth.uid() then
    perform public.notify_many(array_remove(array[v_order.designer_id], null), 'order_updated', 'Nuevo pedido del cliente',
      'Orden de ' || coalesce(nullif(v_order.client_name, ''), 'cliente') || '. ' || case
        when v_body = '' then case when cardinality(v_files) = 1 then 'Una foto nueva.' else cardinality(v_files) || ' fotos nuevas.' end
        when char_length(v_body) > 140 then left(v_body, 139) || '…' else v_body end,
      p_order_id, jsonb_build_object('event_kind', 'client_request_added', 'event_id', v_id, 'actor_id', auth.uid()));
  end if;
  return v_id;
end $$;

-- By mistake, or in the order of somebody else. It stays in the database.
create function public.remove_order_request(p_request_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.order_requests r set removed_at = now()
  where r.id = p_request_id and r.removed_at is null
    and exists (select 1 from public.profiles p where p.id = auth.uid() and coalesce(p.employment_status, true) and p.deleted_at is null
      and (p.role = 'admin' or p.id = r.author_id));
  if not found then raise exception 'Solo quien lo escribió puede quitarlo.'; end if;
end $$;

-- 911 or not, at any time before it is delivered. It asks for no version: it changes one thing, that nobody else is writing.
create function public.set_order_priority(p_order_id uuid, p_urgent boolean) returns public.orders
language plpgsql security definer set search_path = '' as $$
declare
  v_old public.orders%rowtype;
  v_new public.orders%rowtype;
begin
  select * into v_old from public.orders where id = p_order_id for update;
  if v_old.id is null or not private.attends_order(v_old) then raise exception 'Solo quien atiende al cliente cambia la prioridad.'; end if;
  if v_old.status in ('in_Delivered', 'cancelled') or coalesce(v_old.is_archived, false) or coalesce(v_old.is_archived_admin, false) then
    raise exception 'La orden ya está cerrada.';
  end if;
  if (lower(coalesce(v_old.order_type, '')) = 'orden 911') = p_urgent then return v_old; end if;
  perform set_config('app.neonprint_order_command', 'on', true);
  update public.orders set order_type = case when p_urgent then 'orden 911' else 'orden normal' end,
    updated_at = clock_timestamp(), updated_by = auth.uid()
  where id = p_order_id returning * into v_new;
  perform public.notify_many(
    array(select distinct holder from unnest(private.order_holders(v_new)) holder where holder is not null and holder is distinct from auth.uid()),
    'order_updated', case when p_urgent then 'Ahora es 911' else 'Ya no es 911' end,
    'La orden de ' || coalesce(nullif(v_new.client_name, ''), 'cliente') || case when p_urgent then ' es urgente: va primero.' else ' vuelve a su turno normal.' end,
    p_order_id, jsonb_build_object('event_kind', 'priority_changed', 'event_id', gen_random_uuid(), 'actor_id', auth.uid(), 'order_type', v_new.order_type));
  return v_new;
end $$;

revoke all on function public.list_order_requests(uuid), public.add_order_request(uuid, text, uuid[]), public.remove_order_request(uuid),
  public.set_order_priority(uuid, boolean) from public, anon;
grant execute on function public.list_order_requests(uuid), public.add_order_request(uuid, text, uuid[]), public.remove_order_request(uuid),
  public.set_order_priority(uuid, boolean) to authenticated;

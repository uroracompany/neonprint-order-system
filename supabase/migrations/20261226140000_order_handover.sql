-- Entrega (ADR 0011): who can hand an order to its client, who received it, and how the person of Entrega finds out.
--
-- The person of Entrega who has the order, its designer, and a Semi-Administrador who created, sold or designed it can register
-- the handover, always once the order is in Entrega and paid (or on credit). Ventas does not.
-- It also lets a Semi-Administrador who has Diseño or Caja do there what the section does (4), and collect the invoice of that order.
-- Run it before publishing the code: the new screens call these functions. The functions of always stay for the code before it.

-- 1. What each handover remembers -------------------------------------------------------------------------------------------

alter table public.delivery_confirmations
  alter column assigned_delivery_id drop not null,
  add column receiver_type text constraint delivery_confirmations_receiver_type_check check (receiver_type in ('client', 'other_person')),
  add column receiver_name text constraint delivery_confirmations_receiver_name_check check (char_length(btrim(receiver_name)) between 1 and 200),
  add column acknowledged_at timestamptz,
  drop constraint delivery_confirmations_executor_type_check,
  add constraint delivery_confirmations_executor_type_check check (executor_type in ('assigned_delivery', 'other_person', 'designer', 'semi_admin'));
comment on column public.delivery_confirmations.receiver_type is 'Who took the order. Empty in the handovers from before this column.';
comment on column public.delivery_confirmations.acknowledged_at is 'When Entrega pressed Enterado on an order that somebody else handed over.';

-- Whoever takes part in the order reads who handed it over; nobody writes the table but the functions below.
drop policy "delivery confirmations are visible to admin or assigned deliver" on public.delivery_confirmations;
create policy delivery_confirmations_select on public.delivery_confirmations for select to authenticated using (
  (select public.current_profile_role()) in ('admin', 'semi_admin')
  or ((select public.current_profile_role()) in ('delivery', 'designer', 'seller') and exists (
    select 1 from public.orders o
    where o.id = delivery_confirmations.order_id
      and (select auth.uid()) in (o.delivery_id, o.designer_id, o.seller_id, o.created_by)
  ))
);

-- 2. One command for everybody who can hand an order over -------------------------------------------------------------------

create function public.deliver_order(
  p_order_id uuid,
  p_expected_updated_at timestamptz,
  p_receiver_name text default null,
  p_comment text default null,
  p_other_executor_name text default null
) returns public.orders language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_name text;
  v_order public.orders%rowtype;
  v_receiver text := nullif(btrim(coalesce(p_receiver_name, '')), '');
  v_comment text := nullif(btrim(coalesce(p_comment, '')), '');
  v_other text := nullif(btrim(coalesce(p_other_executor_name, '')), '');
begin
  select p.role, left(btrim(p.name), 200) into v_role, v_name from public.profiles p
  where p.id = v_actor and coalesce(p.employment_status, true) and p.deleted_at is null;
  if v_role is null or v_role not in ('delivery', 'designer', 'semi_admin') then
    raise exception 'No puedes entregar órdenes.';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found or not (case v_role
    when 'delivery' then v_order.delivery_id is not distinct from v_actor
    when 'designer' then v_order.designer_id is not distinct from v_actor
    else coalesce(v_actor in (v_order.created_by, v_order.seller_id, v_order.designer_id, v_order.delivery_id), false)
  end) then
    raise exception 'Esta orden no es tuya para entregarla.';
  end if;
  if v_order.status = 'in_Delivered' then raise exception 'Esta orden ya fue entregada.'; end if;
  if v_order.status <> 'in_Completed' then raise exception 'La orden todavía no llega a Entrega.'; end if;
  if v_order.operational_status = 'blocked' then raise exception 'La orden está bloqueada.'; end if;
  if coalesce(v_order.is_archived, false) or coalesce(v_order.is_archived_admin, false)
     or (v_role = 'delivery' and coalesce(v_order.is_archived_delivery, false)) then
    raise exception 'La orden está archivada.';
  end if;
  if v_order.payment_status not in ('pagado', 'credito') then
    raise exception 'No se puede entregar hasta que esté pagada por completo o a crédito.';
  end if;
  if v_order.updated_at is distinct from p_expected_updated_at then raise exception 'ORDER_STALE'; end if;

  if v_other is not null and v_role <> 'delivery' then raise exception 'La entrega queda a nombre de quien la registra.'; end if;
  if char_length(v_other) > 200 or char_length(v_receiver) > 200 then raise exception 'El nombre es demasiado largo.'; end if;
  if char_length(v_comment) > 500 then raise exception 'El comentario es demasiado largo.'; end if;
  if v_other is null and v_name is null then raise exception 'Tu cuenta no tiene nombre. Pídele a Administración que lo agregue.'; end if;

  insert into public.delivery_confirmations(order_id, assigned_delivery_id, executor_type, executor_name, receiver_type, receiver_name,
    delivery_comment, confirmed_by, confirmed_at)
  values (v_order.id, v_order.delivery_id,
    case when v_role <> 'delivery' then v_role when v_other is null then 'assigned_delivery' else 'other_person' end,
    coalesce(v_other, v_name), case when v_receiver is null then 'client' else 'other_person' end, v_receiver, v_comment, v_actor, now())
  on conflict (order_id) do update set
    assigned_delivery_id = excluded.assigned_delivery_id, executor_type = excluded.executor_type, executor_name = excluded.executor_name,
    receiver_type = excluded.receiver_type, receiver_name = excluded.receiver_name, delivery_comment = excluded.delivery_comment,
    confirmed_by = excluded.confirmed_by, confirmed_at = excluded.confirmed_at, acknowledged_at = null, updated_at = now();

  perform set_config('app.neonprint_order_command', 'on', true);
  update public.orders set status = 'in_Delivered', updated_by = v_actor, updated_at = clock_timestamp()
  where id = v_order.id returning * into v_order;
  return v_order;
end;
$$;

-- "Enterado": Entrega saw that somebody else handed the order over.
create function public.acknowledge_order_handover(p_order_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.delivery_confirmations c set acknowledged_at = now(), updated_at = now()
  from public.orders o
  where c.order_id = p_order_id and c.acknowledged_at is null and o.id = c.order_id and o.delivery_id = auth.uid()
    and (select public.current_profile_role()) = 'delivery';
  return found;
end;
$$;

-- What Entrega sent back to Producción and has not come back yet, with what it wrote about each file.
create function public.get_delivery_corrections(p_order_ids uuid[]) returns table (order_id uuid, returned_at timestamptz, files jsonb)
language sql stable security definer set search_path = '' as $$
  select h.order_id, h.opened_at, (
    select coalesce(jsonb_agg(jsonb_build_object(
      'name', coalesce(nullif(btrim(f.public_label), ''), nullif(btrim(item.production_file_name), ''), f.filename, 'Archivo'),
      'reason', item.correction_note) order by item.created_at, item.production_file_id), '[]'::jsonb)
    from public.delivery_rework_event_items item
    left join public.order_production_files f on f.id = item.production_file_id
    where item.event_id = h.event_id and item.cancelled_at is null)
  from public.delivery_rework_handoffs h
  join public.orders o on o.id = h.order_id
  where h.order_id = any(p_order_ids) and h.returned_to_delivery_at is null and h.cancelled_at is null
    and o.delivery_id = auth.uid() and (select public.current_profile_role()) = 'delivery';
$$;

revoke all on function public.get_delivery_corrections(uuid[]) from public, anon;
grant execute on function public.get_delivery_corrections(uuid[]) to authenticated, service_role;
revoke all on function public.deliver_order(uuid, timestamptz, text, text, text) from public, anon;
revoke all on function public.acknowledge_order_handover(uuid) from public, anon;
grant execute on function public.deliver_order(uuid, timestamptz, text, text, text) to authenticated, service_role;
grant execute on function public.acknowledge_order_handover(uuid) to authenticated, service_role;

-- 3. The notice, and the Caja of a Semi-Administrador -----------------------------------------------------------------------

-- Changes one line of a function that stays as it is, whatever line endings it was saved with. Stops if the line is not there
-- exactly once.
create function pg_temp.patch(p_function text, p_line text, p_new text) returns void language plpgsql as $$
declare v_def text := replace(pg_get_functiondef(p_function::regprocedure), chr(13), '');
begin
  if (length(v_def) - length(replace(v_def, p_line, ''))) / length(p_line) <> 1 then raise exception 'Could not patch %', p_function; end if;
  execute replace(v_def, p_line, p_new);
end $$;

select pg_temp.patch('public.handle_order_milestone_notification()', $s$    elsif new.status = 'in_Delivered' then$s$, $s$    elsif new.status = 'in_Delivered' then
      -- Entrega has to know that the order it was going to hand over is already gone.
      if v_actor is distinct from new.delivery_id then
        perform public.notify_many(
          v_delivery,
          'order_updated',
          'Ya entregaron una orden tuya',
          coalesce((select nullif(btrim(p.name), '') from public.profiles p where p.id = v_actor), 'Administración')
            || ' entregó la orden de ' || v_client || '.',
          new.id,
          v_meta || jsonb_build_object('event_kind', 'order_delivered_by_other')
        );
      end if;$s$);

-- Caja collects every invoice; a Semi-Administrador, the ones of the orders whose Caja they took.
create function private.can_collect_invoice(p_invoice_id uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select case private.invoice_actor_role()
    when 'quote' then true
    when 'semi_admin' then exists (
      select 1 from public.order_invoices i join public.orders o on o.id = i.order_id where i.id = p_invoice_id and o.quote_id = auth.uid())
    else false end;
$$;
revoke all on function private.can_collect_invoice(uuid) from public, anon, authenticated;

select pg_temp.patch('public.collect_order_invoice(uuid,integer,text,numeric,text,text,text,uuid)',
  $s$if private.invoice_actor_role() is distinct from 'quote' then$s$, $s$if private.can_collect_invoice(p_invoice_id) is not true then$s$);
select pg_temp.patch('public.collect_order_invoice(uuid,integer,text,numeric,text,text,text,uuid)',
  $s$  if p_mode = 'credit' and v_invoice.status = 'credit' then p_mode := 'partial'; end if;$s$,
  $s$  if p_mode = 'credit' and v_invoice.status = 'credit' then p_mode := 'partial'; end if;
  if p_mode = 'credit' and private.invoice_actor_role() = 'semi_admin' then raise exception 'El crédito lo autoriza Caja.'; end if;$s$);
select pg_temp.patch('public.return_order_invoice(uuid,integer,text)',
  $s$if private.invoice_actor_role() is distinct from 'quote' then$s$, $s$if private.can_collect_invoice(p_invoice_id) is not true then$s$);
select pg_temp.patch('public.change_invoice_billing_code(uuid,integer,text)',
  $s$if v_role is null or v_role not in ('quote', 'admin') then$s$,
  $s$if v_role is distinct from 'admin' and private.can_collect_invoice(p_invoice_id) is not true then$s$);

-- Taking a stage changes the responsible of the order, which the orders only accept from a command that says so. This one did
-- not, so it was always refused.
select pg_temp.patch('public.semi_admin_assign_stage_responsibility(uuid,text,uuid,timestamptz,text,text)', $s$  update public.orders
  set designer_id = case when p_stage$s$, $s$  perform set_config('app.neonprint_order_command', 'on', true);
  update public.orders
  set designer_id = case when p_stage$s$);

-- 4. A Semi-Administrador works the stage they have with the same screens as its section ---------------------------------------
-- Each command keeps asking for the stage to be theirs.

-- With Diseño: its files, its work and its voucher.
select pg_temp.patch(f, $s$p.role = 'designer'$s$, $s$p.role in ('designer', 'semi_admin')$s$) from unnest(array[
  'public.designer_mutate_order_file(uuid,text,uuid,uuid,text,text,uuid,text)',
  'public.designer_remove_unattached_order_file(uuid,uuid)',
  'public.designer_update_full_order(uuid,timestamptz,jsonb,jsonb,jsonb)'
]) f;
select pg_temp.patch('public.designer_configure_order_file(uuid,uuid,text,text,text,uuid,text)',
  $s$p.role='designer'$s$, $s$p.role in ('designer', 'semi_admin')$s$);

-- With Caja: sends an order back to be corrected. This command had lost its permission to change the order in
-- 20261205052358, so it was refused for everybody.
select pg_temp.patch('public.return_quote_order_for_correction(uuid,text)',
  $s$update public.orders set status = v_target_status,$s$,
  $s$perform set_config('app.neonprint_order_command', 'on', true);
  update public.orders set status = v_target_status,$s$);
select pg_temp.patch('public.return_quote_order_for_correction(uuid,text)',
  $s$if v_role not in ('quote', 'cashier', 'caja', 'cotizador') then$s$, $s$if v_role not in ('quote', 'cashier', 'caja', 'cotizador', 'semi_admin') then$s$);

-- Whoever has Diseño, or brought an order with its design, sends it to Producción, as a designer or Ventas do.
select pg_temp.patch('public.can_send_order_to_production(uuid,uuid)',
  $s$return public.semi_admin_can_operate_stage(p_order_id, 'quote', null);$s$,
  $s$return public.semi_admin_is_order_routing_responsible(p_order_id, v_actor) or public.semi_admin_can_operate_stage(p_order_id, 'quote', null);$s$);

-- With nobody in the stage these answered null instead of false, and whoever asked "if not" let the order through.
select pg_temp.patch('public.semi_admin_can_operate_stage(uuid,text,text)', f || ' = v_actor', f || ' is not distinct from v_actor')
  from unnest(array['v_order.designer_id', 'v_order.quote_id', 'v_order.delivery_id']) f;

-- An order that came back keeps no reason once it is sent again, as when Ventas sends it.
select pg_temp.patch('public.semi_admin_transition_order(uuid,text,uuid,text,timestamptz)',
  $s$    quote_id = case when p_action = 'send_to_quote' then p_target_user_id else quote_id end,$s$,
  $s$    quote_id = case when p_action = 'send_to_quote' then p_target_user_id else quote_id end,
    return_reason = null,
    returned_to_designer_at = null,$s$);

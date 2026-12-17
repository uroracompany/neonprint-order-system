-- Restore the Designer "Devolver a Ventas" command.
--
-- page-designer.jsx calls public.designer_return_order_to_sales for Sales orders assigned to the
-- Designer, but the function never reached staging or production: migrations
-- 20260926212705_designer_return_order_to_sales and
-- 20261012155451_prevent_designer_created_orders_return_to_sales are not recorded there and
-- supabase/baseline/ does not create it, so the button failed with "function not found".
--
-- The function is recreated from the latest repository definition (20261012155451): only the
-- assigned, active Designer can return an INTERNAL_DESING order in in_Design to Sales, never one
-- that Designer created; the order goes to Pending with designer_id cleared and the reason kept,
-- an order_events row is written and the Sales owner gets one notice with the reason.
--
-- Difference from the 20260926212705 trigger patch: that migration silenced the generic status
-- notice for every in_Design -> Pending INTERNAL transition with a new return_reason. The live
-- semi_admin_return_design_to_sales command produces that same transition and relies on the
-- generic notice to tell Sales, so a state-based exception would silence it too. The generic
-- notice is now skipped only while this command sets the transaction-local flag
-- app.neonprint_status_notice = 'designer_returned_to_sales', which it clears right after its
-- UPDATE. handle_order_change_notification is patched in place from its live definition; the
-- patch must match exactly once or the migration fails. Owner, SECURITY DEFINER and search_path
-- stay. No time-zone dependent logic is involved.

create or replace function public.designer_return_order_to_sales(
  p_order_id uuid,
  p_reason text,
  p_expected_updated_at timestamptz
)
returns public.orders
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_reason text := btrim(coalesce(p_reason, ''));
  v_order public.orders%rowtype;
  v_updated public.orders%rowtype;
  v_sales_recipient uuid;
begin
  if v_actor is null or not exists (
    select 1 from public.profiles p
    where p.id = v_actor and p.role = 'designer'
      and coalesce(p.employment_status, true) and p.deleted_at is null
  ) then
    raise exception 'Solo el diseñador activo asignado puede devolver la orden a Ventas.';
  end if;
  if v_reason = '' then
    raise exception 'Indica un motivo para devolver la orden.';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'La orden no existe.'; end if;
  if p_expected_updated_at is null or v_order.updated_at is distinct from p_expected_updated_at then
    raise exception 'ORDER_STALE';
  end if;
  if v_order.order_design_type is distinct from 'INTERNAL_DESING'
     or v_order.status is distinct from 'in_Design'
     or v_order.designer_id is distinct from v_actor
     or coalesce(v_order.is_archived, false)
     or v_order.operational_status is not distinct from 'blocked' then
    raise exception 'La orden no está disponible para devolver a Ventas.';
  end if;

  -- An order created by Design belongs to that Design workflow and must not
  -- be sent back to Sales. Orders created by Sales remain eligible.
  if v_order.created_by is not distinct from v_actor then
    raise exception 'Las órdenes creadas por Diseño no pueden devolverse a Ventas.';
  end if;

  -- Resolve exactly one current Sales owner before clearing the Design owner.
  -- seller_id takes precedence; created_by is the fallback only when it is an
  -- active Sales profile.
  select p.id into v_sales_recipient
  from public.profiles p
  where p.id = v_order.seller_id
    and p.role = 'seller'
    and coalesce(p.employment_status, true)
    and p.deleted_at is null;

  if v_sales_recipient is null then
    select p.id into v_sales_recipient
    from public.profiles p
    where p.id = v_order.created_by
      and p.role = 'seller'
      and coalesce(p.employment_status, true)
      and p.deleted_at is null;
  end if;

  perform set_config('app.neonprint_order_command', 'on', true);
  -- Only for this UPDATE: the generic "Estado actualizado" fan-out is replaced by
  -- the single Sales notice below.
  perform set_config('app.neonprint_status_notice', 'designer_returned_to_sales', true);
  update public.orders
     set status = 'Pending', designer_id = null, return_reason = v_reason,
         updated_at = now(), updated_by = v_actor
   where id = p_order_id
   returning * into v_updated;
  perform set_config('app.neonprint_status_notice', '', true);

  insert into public.order_events(order_id, actor_id, event_type, old_status, new_status, changes)
  values (p_order_id, v_actor, 'designer_returned_to_sales', v_order.status, v_updated.status,
    jsonb_build_object('reason', v_reason, 'previous_designer_id', v_actor));

  if v_sales_recipient is not null and v_sales_recipient is distinct from v_actor then
    perform public.notify_many(
      array[v_sales_recipient],
      'order_returned',
      'Orden devuelta desde Diseño',
      'La orden de ' || coalesce(nullif(btrim(v_order.client_name), ''), 'cliente')
        || ' fue devuelta a Ventas. Motivo: ' || v_reason,
      p_order_id,
      jsonb_build_object(
        'event_kind', 'designer_returned_to_sales',
        'variant', 'warning',
        'return_reason', v_reason,
        'previous_designer_id', v_actor,
        'recipient_id', v_sales_recipient,
        'status', v_updated.status,
        'previous_status', v_order.status,
        'client_name', v_order.client_name,
        'order_design_type', v_order.order_design_type
      )
    );
  end if;

  return v_updated;
end;
$$;

do $$
declare
  v_def text := pg_get_functiondef('public.handle_order_change_notification()'::regprocedure);
  v_old constant text :=
    'is distinct from ''delivery_rework'' and new.status is distinct from old.status';
  v_new constant text :=
    'is distinct from ''delivery_rework'''
    || ' and current_setting(''app.neonprint_status_notice'', true) is distinct from ''designer_returned_to_sales'''
    || ' and new.status is distinct from old.status';
begin
  if position('app.neonprint_status_notice' in v_def) > 0 then
    return;
  end if;
  if (length(v_def) - length(replace(v_def, v_old, ''))) <> length(v_old) then
    raise exception 'generic status branch not found exactly once in handle_order_change_notification';
  end if;
  execute replace(v_def, v_old, v_new);
end;
$$;

revoke all on function public.designer_return_order_to_sales(uuid, text, timestamptz) from public, anon;
grant execute on function public.designer_return_order_to_sales(uuid, text, timestamptz) to authenticated, service_role;
notify pgrst, 'reload schema';

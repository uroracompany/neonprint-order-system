-- Reverse of supabase/migrations/20261226140000_order_handover.sql.
-- Publish first the code from before it: the new screens call these functions. It loses who received each order; who handed it
-- over stays, with their name, and what a designer or a Semi-Administrador handed over is kept as "other person".
-- What it repaired stays too, because the code from before needs it as much: returning an order from Caja, taking a stage, a
-- stage with nobody in it, and the reason of a return that is forgotten when the order is sent again.
begin;

-- Changes one line of a function that stays as it is, whatever line endings it was saved with. Stops if the line is not there
-- exactly once.
create function pg_temp.patch(p_function text, p_line text, p_new text) returns void language plpgsql as $$
declare v_def text := replace(pg_get_functiondef(p_function::regprocedure), chr(13), '');
begin
  if (length(v_def) - length(replace(v_def, p_line, ''))) / length(p_line) <> 1 then raise exception 'Could not patch %', p_function; end if;
  execute replace(v_def, p_line, p_new);
end $$;

select pg_temp.patch('public.can_send_order_to_production(uuid,uuid)',
  $s$return public.semi_admin_is_order_routing_responsible(p_order_id, v_actor) or public.semi_admin_can_operate_stage(p_order_id, 'quote', null);$s$,
  $s$return public.semi_admin_can_operate_stage(p_order_id, 'quote', null);$s$);
select pg_temp.patch('public.return_quote_order_for_correction(uuid,text)',
  $s$if v_role not in ('quote', 'cashier', 'caja', 'cotizador', 'semi_admin') then$s$,
  $s$if v_role not in ('quote', 'cashier', 'caja', 'cotizador') then$s$);
select pg_temp.patch('public.designer_configure_order_file(uuid,uuid,text,text,text,uuid,text)',
  $s$p.role in ('designer', 'semi_admin')$s$,
  $s$p.role='designer'$s$);
select pg_temp.patch('public.change_invoice_billing_code(uuid,integer,text)',
  $s$if v_role is distinct from 'admin' and private.can_collect_invoice(p_invoice_id) is not true then$s$,
  $s$if v_role is null or v_role not in ('quote', 'admin') then$s$);
select pg_temp.patch('public.return_order_invoice(uuid,integer,text)',
  $s$if private.can_collect_invoice(p_invoice_id) is not true then$s$,
  $s$if private.invoice_actor_role() is distinct from 'quote' then$s$);
select pg_temp.patch('public.collect_order_invoice(uuid,integer,text,numeric,text,text,text,uuid)',
  $s$  if p_mode = 'credit' and v_invoice.status = 'credit' then p_mode := 'partial'; end if;
  if p_mode = 'credit' and private.invoice_actor_role() = 'semi_admin' then raise exception 'El crédito lo autoriza Caja.'; end if;$s$,
  $s$  if p_mode = 'credit' and v_invoice.status = 'credit' then p_mode := 'partial'; end if;$s$);
select pg_temp.patch('public.collect_order_invoice(uuid,integer,text,numeric,text,text,text,uuid)',
  $s$if private.can_collect_invoice(p_invoice_id) is not true then$s$,
  $s$if private.invoice_actor_role() is distinct from 'quote' then$s$);
select pg_temp.patch('public.handle_order_milestone_notification()',
  $s$    elsif new.status = 'in_Delivered' then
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
      end if;$s$,
  $s$    elsif new.status = 'in_Delivered' then$s$);
select pg_temp.patch(f, $s$p.role in ('designer', 'semi_admin')$s$, $s$p.role = 'designer'$s$) from unnest(array[
  'public.designer_mutate_order_file(uuid,text,uuid,uuid,text,text,uuid,text)',
  'public.designer_remove_unattached_order_file(uuid,uuid)',
  'public.designer_update_full_order(uuid,timestamptz,jsonb,jsonb,jsonb)'
]) f;

drop function public.deliver_order(uuid, timestamptz, text, text, text), public.acknowledge_order_handover(uuid),
  public.get_delivery_corrections(uuid[]), private.can_collect_invoice(uuid);

drop policy delivery_confirmations_select on public.delivery_confirmations;
create policy "delivery confirmations are visible to admin or assigned deliver" on public.delivery_confirmations for select to authenticated using (
  public.current_profile_is_admin()
  or exists (
    select 1 from public.orders o join public.profiles p on p.id = auth.uid()
    where o.id = delivery_confirmations.order_id and o.delivery_id = auth.uid()
      and p.role = 'delivery' and coalesce(p.employment_status, true) = true and p.deleted_at is null
  )
);
update public.delivery_confirmations set executor_type = 'other_person' where executor_type in ('designer', 'semi_admin');
alter table public.delivery_confirmations
  drop constraint delivery_confirmations_executor_type_check,
  add constraint delivery_confirmations_executor_type_check check (executor_type in ('assigned_delivery', 'other_person')),
  drop column receiver_type, drop column receiver_name, drop column acknowledged_at;

commit;

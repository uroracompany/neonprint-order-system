-- Caja hears that an invoice it returned came back corrected, the notice of what Administración changed says from what to what, and
-- Entrega sees how much an order still owes.
-- Reverse: supabase/rollback/20261227040000_invoice_notices_and_debts.sql

-- Changes the lines of a function that stays as it is, whatever line endings they were saved with. Stops if they are not there
-- exactly `p_times`.
create function pg_temp.patch(p_function text, p_line text, p_new text, p_times integer default 1) returns void language plpgsql as $$
declare v_def text := replace(pg_get_functiondef(p_function::regprocedure), chr(13), '');
begin
  p_line := replace(p_line, chr(13), '');
  p_new := replace(p_new, chr(13), '');
  if (length(v_def) - length(replace(v_def, p_line, ''))) / length(p_line) <> p_times then
    raise exception 'Could not patch %: %', p_function, left(p_line, 60);
  end if;
  execute replace(v_def, p_line, p_new);
end $$;

-- An invoice sent again said the same words as the first time, so public.notify_many took it for a repeated notice and kept quiet.
select pg_temp.patch('public.save_order_invoice(uuid,jsonb,integer,boolean)',
  $s$  v_correction boolean;
$s$,
  $s$  v_correction boolean;
  v_was_returned boolean := false;
$s$);
select pg_temp.patch('public.save_order_invoice(uuid,jsonb,integer,boolean)',
  $s$    v_old_total := v_invoice.total;
$s$,
  $s$    v_old_total := v_invoice.total;
    v_was_returned := v_invoice.status = 'returned';
$s$);
select pg_temp.patch('public.save_order_invoice(uuid,jsonb,integer,boolean)',
  $s$case when v_correction then 'Factura corregida' else 'Nueva factura por cobrar' end$s$,
  $s$case when v_correction or v_was_returned then 'Factura corregida' else 'Nueva factura por cobrar' end$s$);
select pg_temp.patch('public.save_order_invoice(uuid,jsonb,integer,boolean)',
  $s$case when v_correction then ': Administración la cambió.' else '.' end$s$,
  $s$case when v_correction then ': Administración la cambió.' when v_was_returned then ': ya corrigieron lo que devolviste.' else '.' end$s$);
select pg_temp.patch('public.save_order_invoice(uuid,jsonb,integer,boolean)',
  $s$'invoice_number', v_invoice.code, 'actor_id', v_actor)
  );$s$,
  $s$'invoice_number', v_invoice.code, 'actor_id', v_actor)
      || case when v_was_returned then jsonb_build_object('event_id', v_event) else '{}'::jsonb end
  );$s$);

-- One change of tell_admin_change, for a person: "Fecha de entrega: 30 dic → 29 dic". A long text or a file goes only by its name.
create function private.describe_change(p_change jsonb) returns text language sql immutable set search_path = '' as $$
  with v as (
    select p_change->>'label' as label, p_change->>'field' as field, nullif(btrim(p_change->>'old_value'), '') as before, nullif(btrim(p_change->>'new_value'), '') as after
  )
  select case
    when field in ('description', 'preview_image', 'order_file_url', 'reference_images') or length(concat(before, after)) > 80 then label
    when field = 'delivery_date' then label || ': ' || coalesce(private.short_day(before) || ' → ', '') || coalesce(private.short_day(after), 'sin definir')
    else label || ': ' || coalesce(before || ' → ', '') || coalesce(after, 'sin definir') end
  from v
$$;
revoke all on function private.describe_change(jsonb) from public, anon, authenticated;
select pg_temp.patch('private.tell_admin_change(uuid,orders,orders,jsonb)',
  $s$    select string_agg(lower(change->>'label'), ', ') into v_work from$s$,
  $s$    select string_agg(private.describe_change(change), '. ') into v_work from$s$);
select pg_temp.patch('private.tell_admin_change(uuid,orders,orders,jsonb)',
  $s$coalesce(nullif(p_new.client_name, ''), 'cliente') || ': ' || v_work || '.'$s$,
  $s$coalesce(nullif(p_new.client_name, ''), 'cliente') || '. ' || v_work || '.'$s$);

-- What the orders of Entrega still owe, so that whoever is with the client can say it. One on credit does not owe anything today.
create function public.get_delivery_debts(p_order_ids uuid[]) returns table(order_id uuid, code text, balance numeric)
language sql stable security definer set search_path = '' as $$
  select i.order_id, i.code, i.balance
  from public.order_invoices i join public.orders o on o.id = i.order_id
  where i.order_id = any(p_order_ids) and i.status not in ('draft', 'void') and i.balance > 0
    and o.payment_status not in ('pagado', 'credito')
    and o.delivery_id = auth.uid() and (select public.current_profile_role()) = 'delivery'
$$;
revoke all on function public.get_delivery_debts(uuid[]) from public, anon;
grant execute on function public.get_delivery_debts(uuid[]) to authenticated;

-- Reverse of supabase/migrations/20261227120000_cash_count_and_corrections.sql. It stops if a refund was already registered: the
-- table of before does not accept amounts below zero, and erasing one would leave its invoice wrong.
begin;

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

alter table public.order_invoice_payments drop constraint order_invoice_payments_amount_check;
alter table public.order_invoice_payments add constraint order_invoice_payments_amount_check check (amount > 0);
select pg_temp.patch('private.is_shared_credit_settlement(public.orders,public.orders)',
  $s$where p.id = auth.uid() and p.role in ('quote', 'admin')
$s$,
  $s$where p.id = auth.uid() and p.role = 'quote'
$s$);
select pg_temp.patch('private.settle_credit_orders_internal(uuid[],jsonb,text,text,boolean)',
  $s$select 1 from public.profiles p where p.id = v_actor and p.role in ('quote', 'admin')
$s$,
  $s$select 1 from public.profiles p where p.id = v_actor and p.role = 'quote'
$s$);
select pg_temp.patch('public.enforce_order_payment_lifecycle()',
  $s$      and not v_partial_resolution
      and not (current_setting('app.neonprint_invoice_correction', true) = old.id::text and public.current_profile_is_admin()) then
$s$,
  $s$      and not v_partial_resolution then
$s$);
select pg_temp.patch('public.save_order_invoice(uuid,jsonb,integer,boolean)',
  $s$  v_position integer := 0;
  v_subtotal numeric := 0;
$s$,
  $s$  v_item jsonb;
  v_position integer := 0;
  v_description text;
  v_quantity numeric;
  v_price numeric;
  v_subtotal numeric := 0;
$s$);
select pg_temp.patch('public.save_order_invoice(uuid,jsonb,integer,boolean)',
  $s$  select items.subtotal, items.lines into v_subtotal, v_position from private.write_invoice_items(v_invoice.id, v_items, p_send) items;
$s$,
  $s$  delete from public.order_invoice_items where invoice_id = v_invoice.id;
  for v_item in select value from jsonb_array_elements(v_items) loop
    v_description := btrim(coalesce(v_item->>'description', ''));
    begin
      v_quantity := round(coalesce(nullif(v_item->>'quantity', '')::numeric, 0), 2);
      v_price := round(coalesce(nullif(v_item->>'unit_price', '')::numeric, 0), 2);
    exception when others then
      raise exception 'Revisa las cantidades y los precios de la factura.';
    end;
    if v_quantity < 0 or v_price < 0 or v_quantity > 1000000 or v_price > 100000000 or char_length(v_description) > 300 then
      raise exception 'Revisa las cantidades y los precios de la factura.';
    end if;
    -- A line nobody filled is not saved.
    continue when v_description = '' and v_price = 0;
    if p_send and (v_description = '' or v_quantity = 0) then
      raise exception 'Cada línea de la factura necesita descripción y cantidad.';
    end if;
    v_position := v_position + 1;
    insert into public.order_invoice_items(invoice_id, position, description, quantity, unit_price)
    values (v_invoice.id, v_position, v_description, v_quantity, v_price);
    v_subtotal := v_subtotal + round(v_quantity * v_price, 2);
  end loop;
  if v_subtotal > 1000000000 then raise exception 'El total de la factura es demasiado alto.'; end if;
$s$);
drop function public.correct_collected_invoice(uuid, integer, jsonb, numeric, text, text);
drop function private.write_invoice_items(uuid, jsonb, boolean);
drop function public.get_cash_count(date);
commit;

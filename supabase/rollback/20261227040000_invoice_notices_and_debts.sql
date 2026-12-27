-- Reverse of supabase/migrations/20261227040000_invoice_notices_and_debts.sql. No data changes: the notices already sent stay as they were
-- written. The screen of Entrega stops saying how much is owed.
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

drop function public.get_delivery_debts(uuid[]);
select pg_temp.patch('private.tell_admin_change(uuid,orders,orders,jsonb)',
  $s$coalesce(nullif(p_new.client_name, ''), 'cliente') || '. ' || v_work || '.'$s$,
  $s$coalesce(nullif(p_new.client_name, ''), 'cliente') || ': ' || v_work || '.'$s$);
select pg_temp.patch('private.tell_admin_change(uuid,orders,orders,jsonb)',
  $s$    select string_agg(private.describe_change(change), '. ') into v_work from$s$,
  $s$    select string_agg(lower(change->>'label'), ', ') into v_work from$s$);
drop function private.describe_change(jsonb);
select pg_temp.patch('public.save_order_invoice(uuid,jsonb,integer,boolean)',
  $s$'invoice_number', v_invoice.code, 'actor_id', v_actor)
      || case when v_was_returned then jsonb_build_object('event_id', v_event) else '{}'::jsonb end
  );$s$,
  $s$'invoice_number', v_invoice.code, 'actor_id', v_actor)
  );$s$);
select pg_temp.patch('public.save_order_invoice(uuid,jsonb,integer,boolean)',
  $s$case when v_correction then ': Administración la cambió.' when v_was_returned then ': ya corrigieron lo que devolviste.' else '.' end$s$,
  $s$case when v_correction then ': Administración la cambió.' else '.' end$s$);
select pg_temp.patch('public.save_order_invoice(uuid,jsonb,integer,boolean)',
  $s$case when v_correction or v_was_returned then 'Factura corregida' else 'Nueva factura por cobrar' end$s$,
  $s$case when v_correction then 'Factura corregida' else 'Nueva factura por cobrar' end$s$);
select pg_temp.patch('public.save_order_invoice(uuid,jsonb,integer,boolean)',
  $s$    v_old_total := v_invoice.total;
    v_was_returned := v_invoice.status = 'returned';
$s$,
  $s$    v_old_total := v_invoice.total;
$s$);
select pg_temp.patch('public.save_order_invoice(uuid,jsonb,integer,boolean)',
  $s$  v_correction boolean;
  v_was_returned boolean := false;
$s$,
  $s$  v_correction boolean;
$s$);

commit;

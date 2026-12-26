-- A designer could not choose the area, the person or the name of a file when someone else had touched the order last (Caja
-- after a return or a payment, Ventas after sending it): "ORDER_PROTECTED_UPDATE: usa un comando autorizado de la orden".
-- designer_configure_order_file writes orders.updated_by, but it was the only designer command that did not say it is one.
-- Nothing else of the function changes.
do $$
declare
  v_sig constant text := 'public.designer_configure_order_file(uuid,uuid,text,text,text,uuid)';
  v_line constant text := 'update public.orders set updated_at=now(),updated_by=v_actor';
  v_def text;
begin
  if to_regprocedure(v_sig) is null then raise exception 'Function % not found', v_sig; end if;
  v_def := pg_get_functiondef(to_regprocedure(v_sig));
  if v_def like '%app.neonprint_order_command%' then return; end if;
  if (length(v_def) - length(replace(v_def, v_line, ''))) / length(v_line) <> 1 then
    raise exception 'Could not patch %', v_sig;
  end if;
  execute replace(v_def, v_line, 'perform set_config(''app.neonprint_order_command'',''on'',true);' || chr(10) || '  ' || v_line);
end;
$$;

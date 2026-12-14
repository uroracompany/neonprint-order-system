-- Designer file commands rejected every R2 upload with "El archivo subido no
-- pertenece a esta orden." because they required order_files.bucket = 'order-docs'.
-- For provider = 'r2' the stored bucket is the R2 bucket name (for example
-- neonprint-order-files-prod), so only Supabase Storage rows matched.
--
-- The ownership checks that matter stay untouched (order_id, category, status,
-- uploaded_by and the orders/<order_id>/ path prefix). Only the bucket test is
-- widened to: provider is R2, or the Supabase bucket is order-docs.
do $$
declare
  v_sig text;
  v_def text;
  v_new text;
  v_changed integer;
begin
  foreach v_sig in array array[
    'public.designer_mutate_order_file(uuid,text,uuid,uuid,text,text,uuid,text)',
    'public.designer_configure_order_file(uuid,uuid,text,text,text,uuid)',
    'public.designer_send_order_to_quote_with_files(uuid,uuid)'
  ] loop
    if to_regprocedure(v_sig) is null then
      raise exception 'Function % not found', v_sig;
    end if;
    v_def := pg_get_functiondef(to_regprocedure(v_sig));
    v_new := regexp_replace(
      v_def,
      'f\.bucket\s*=\s*''order-docs''',
      '(f.provider = ''r2'' or f.bucket = ''order-docs'')',
      'g'
    );
    if v_new = v_def then
      -- Already patched (re-run) or the definition changed: never fail silently
      -- when the old predicate is still there.
      if v_def ~ 'f\.bucket\s*=\s*''order-docs''' then
        raise exception 'Could not patch %', v_sig;
      end if;
      continue;
    end if;
    execute v_new;
  end loop;
end
$$;

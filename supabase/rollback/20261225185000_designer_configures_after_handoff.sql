-- Reverse of supabase/migrations/20261225185000_designer_configures_after_handoff.sql.
do $$
declare
  v_def text := pg_get_functiondef('public.designer_configure_order_file(uuid,uuid,text,text,text,uuid)'::regprocedure);
begin
  execute replace(v_def, 'perform set_config(''app.neonprint_order_command'',''on'',true);' || chr(10) || '  ', '');
end;
$$;

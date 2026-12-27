-- What is wrong with a file of Producción can be shown, not only written: photos or files go with the words (ADR 0018).
-- The function without files stays, for whoever has the screen of before open.
-- Reverse: supabase/rollback/20261227160000_problem_attachments.sql
alter table public.order_production_files
  -- They belong to `problem`: without it they mean nothing, and the next one replaces them.
  add column problem_file_ids uuid[] not null default '{}' check (cardinality(problem_file_ids) <= 4);

create function public.report_production_file_problem(p_file_id uuid, p_problem text, p_file_ids uuid[]) returns public.order_production_files
language plpgsql security definer set search_path = '' as $$
declare
  -- Checks who it is, the file and the words, and tells Diseño.
  v_file public.order_production_files := public.report_production_file_problem(p_file_id, p_problem);
  v_files uuid[] := case when v_file.problem is null then '{}' else coalesce(p_file_ids, '{}') end;
begin
  if cardinality(v_files) > 4 then raise exception 'Agrega hasta 4 archivos.'; end if;
  if (select count(*) from public.order_files f where f.id = any(v_files) and f.order_id = v_file.order_id and f.category = 'reference'
    and f.status = 'uploaded' and f.deleted_at is null and f.uploaded_by = auth.uid()) <> cardinality(v_files) then
    raise exception 'Uno de los archivos no terminó de subir. Quítalo y agrégalo otra vez.';
  end if;
  update public.order_production_files set problem_file_ids = v_files where id = p_file_id returning * into v_file;
  return v_file;
end $$;
revoke all on function public.report_production_file_problem(uuid, text, uuid[]) from public, anon;
grant execute on function public.report_production_file_problem(uuid, text, uuid[]) to authenticated;

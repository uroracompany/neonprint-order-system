-- Reverse of supabase/migrations/20261227110000_production_file_problems.sql. ERASES the problems that wait for an answer: those files
-- stay in "Por hacer". Publish the previous code first, because the lists read the new columns.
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

select pg_temp.patch('public.get_order_participation_timeline(uuid)',
  $s$      'metadata', jsonb_build_object(
        'reason', v_changes ->> 'reason',
        'filename', coalesce(v_changes ->> 'filename'$s$,
  $s$      'metadata', jsonb_build_object(
        'filename', coalesce(v_changes ->> 'filename'$s$);
select pg_temp.patch('public.get_order_participation_timeline(uuid)',
  $s$        WHEN 'designer_file_area_changed' THEN 'Cambió el área de un archivo'
        WHEN 'production_file_problem' THEN 'Producción devolvió un archivo'
        WHEN 'production_file_problem_solved' THEN 'Se resolvió un archivo devuelto'
$s$,
  $s$        WHEN 'designer_file_area_changed' THEN 'Cambió el área de un archivo'
$s$);
select pg_temp.patch('public.get_order_participation_timeline(uuid)',
  $s$        'designer_file_area_changed', 'production_file_status_changed', 'production_file_problem', 'production_file_problem_solved'
$s$,
  $s$        'designer_file_area_changed', 'production_file_status_changed'
$s$);
select pg_temp.patch('private.settle_production_file_work()',
  $s$  if tg_op = 'INSERT' then return new; end if;

  if old.problem is not null and new.problem is not null then
    -- Another file, or another area, is the answer of Diseño.
    if new.url is distinct from old.url then new.problem_answer := 'Cambió el archivo';
    elsif new.production_area_code is distinct from old.production_area_code then new.problem_answer := 'Cambió el departamento';
    elsif new.status <> 'pending' then raise exception 'Este archivo espera la respuesta de Diseño.'; end if;
    if new.problem_answer is not null then
      new.problem := null; new.problem_at := null; new.problem_by := null;
    end if;
  end if;
  if new.machine_started_at is not null or new.status not in ('pending', 'in_production') then new.problem_answer := null; end if;
$s$,
  $s$  if tg_op = 'INSERT' then return new; end if;
$s$);
drop function public.answer_production_file_problem(uuid, text);
drop function public.report_production_file_problem(uuid, text);
drop trigger trg_broadcast_production_file_problem on public.order_production_files;
drop trigger trg_tell_file_problem on public.order_production_files;
drop function private.tell_file_problem();
alter table public.order_production_files drop column problem_answer, drop column problem_by, drop column problem_at, drop column problem;
commit;

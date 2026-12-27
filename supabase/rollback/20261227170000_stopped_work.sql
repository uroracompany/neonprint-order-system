-- Reverse of supabase/migrations/20261227170000_stopped_work.sql. ERASES why each file was stopped: they go on in their step. Publish the
-- previous code first, because the lists read the new columns.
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
  $s$        WHEN 'production_file_problem_solved' THEN 'Se resolvió un archivo devuelto'
        WHEN 'production_work_stopped' THEN 'Producción paró un trabajo'
        WHEN 'production_work_resumed' THEN 'Producción siguió con el trabajo'
$s$,
  $s$        WHEN 'production_file_problem_solved' THEN 'Se resolvió un archivo devuelto'
$s$);
select pg_temp.patch('public.get_order_participation_timeline(uuid)',
  $s$'production_file_status_changed', 'production_file_problem', 'production_file_problem_solved',
        'production_work_stopped', 'production_work_resumed'
$s$,
  $s$'production_file_status_changed', 'production_file_problem', 'production_file_problem_solved'
$s$);
select pg_temp.patch('private.settle_production_file_work()',
  $s$  if new.machine_started_at is not null or new.status not in ('pending', 'in_production') then new.problem_answer := null; end if;

  if old.stop_reason is not null and new.stop_reason is not null then
    -- Another file, area, type or printer, or a problem for Diseño: what stopped it is not there any more.
    if new.problem is not null or new.url is distinct from old.url or new.production_area_code is distinct from old.production_area_code
      or new.print_type is distinct from old.print_type or new.printer_id is distinct from old.printer_id then
      new.stop_reason := null; new.stopped_at := null; new.stopped_by := null;
    -- It can go back a step, not forward.
    elsif (new.machine_started_at is not null and old.machine_started_at is null)
      or (new.status in ('in_termination', 'completed') and new.status is distinct from old.status) then
      raise exception 'Este trabajo está parado. Pulsa Seguir antes de avanzarlo.';
    end if;
  end if;
$s$,
  $s$  if new.machine_started_at is not null or new.status not in ('pending', 'in_production') then new.problem_answer := null; end if;
$s$);
drop function public.stop_production_files(uuid[], text);
drop trigger trg_broadcast_production_work_stopped on public.order_production_files;
alter table public.order_production_files drop column stopped_by, drop column stopped_at, drop column stop_reason;
commit;

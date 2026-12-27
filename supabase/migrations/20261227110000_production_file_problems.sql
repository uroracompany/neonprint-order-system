-- Producción says what is wrong with a file and Diseño answers, inside the system (ADR 0018). The order does not move: only that
-- file waits, and it goes back to "Por hacer" when Diseño changes it, moves it to another area or answers.
-- Reverse: supabase/rollback/20261227110000_production_file_problems.sql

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

alter table public.order_production_files
  add column problem text check (char_length(problem) between 1 and 500),
  add column problem_at timestamptz,
  add column problem_by uuid references public.profiles(id) on delete set null,
  -- What Diseño did about it, until somebody starts the file.
  add column problem_answer text check (char_length(problem_answer) between 1 and 500);
create index order_production_files_problem_idx on public.order_production_files(order_id) where problem is not null;
create index order_production_files_problem_by_idx on public.order_production_files(problem_by) where problem_by is not null;

select pg_temp.patch('private.settle_production_file_work()',
  $s$  if tg_op = 'INSERT' then return new; end if;
$s$,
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
$s$);

-- One notice for each side, and one line in the history of the order.
create function private.tell_file_problem() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders%rowtype;
  v_words text;
begin
  select * into v_order from public.orders where id = new.order_id;
  v_words := 'Orden de ' || coalesce(nullif(v_order.client_name, ''), 'cliente') || '. '
    || coalesce(nullif(btrim(new.public_label), ''), new.filename, 'Archivo') || ': ' || coalesce(new.problem, new.problem_answer, 'ya se puede hacer') || '.';
  insert into public.order_events(order_id, actor_id, event_type, changes)
  values (new.order_id, auth.uid(), case when new.problem is not null then 'production_file_problem' else 'production_file_problem_solved' end,
    jsonb_build_object('file_id', new.id, 'filename', new.filename, 'reason', coalesce(new.problem, new.problem_answer, 'Producción retiró el aviso')));
  perform public.notify_many(
    array(select distinct person.id from unnest(case
      when new.problem_answer is not null then array[new.assigned_to, old.problem_by]
      when v_order.designer_id is not null then array[v_order.designer_id]
      -- Ventas sent it without Diseño: its files can only be changed by Administración.
      else public.get_admin_user_ids() || coalesce(v_order.seller_id, v_order.created_by) end) as person(id)
      where person.id is not null and person.id is distinct from auth.uid()),
    'order_updated',
    case when new.problem is not null then 'Producción devolvió un archivo'
      when new.problem_answer is not null then 'Diseño respondió' else 'Producción retiró su aviso' end,
    v_words, new.order_id,
    jsonb_build_object('event_kind', case when new.problem is not null then 'production_file_problem' else 'production_file_problem_solved' end,
      'event_id', gen_random_uuid(), 'file_id', new.id, 'actor_id', auth.uid()));
  return null;
end $$;
revoke all on function private.tell_file_problem() from public, anon, authenticated;
create trigger trg_tell_file_problem after update on public.order_production_files
  for each row when ((old.problem is null) <> (new.problem is null)) execute function private.tell_file_problem();
create trigger trg_broadcast_production_file_problem after update on public.order_production_files
  for each row when (old.problem is distinct from new.problem) execute function public.broadcast_production_file_realtime_change();

-- Without words, whoever said it takes it back.
create function public.report_production_file_problem(p_file_id uuid, p_problem text) returns public.order_production_files
language plpgsql security definer set search_path = '' as $$
declare
  v_file public.order_production_files := private.lock_production_file(p_file_id, false);
  v_problem text := nullif(btrim(coalesce(p_problem, '')), '');
begin
  if v_problem is null and v_file.problem is null then return v_file; end if;
  if v_problem is not null and v_file.problem is not null then raise exception 'Este archivo ya espera la respuesta de Diseño.'; end if;
  if v_file.status = 'completed' then raise exception 'Este archivo ya está listo. Regrésalo a terminación para avisar un problema.'; end if;
  if char_length(v_problem) > 500 then raise exception 'Explícalo en 500 letras o menos.'; end if;
  perform set_config('app.neonprint_order_command', 'on', true);
  update public.order_production_files set problem = v_problem, problem_answer = null,
    problem_at = case when v_problem is not null then now() end, problem_by = case when v_problem is not null then auth.uid() end,
    status = 'pending', started_at = null, in_termination_at = null, updated_by = auth.uid()
  where id = p_file_id returning * into v_file;
  perform public.recalculate_order_production_status(v_file.order_id);
  return v_file;
end $$;

-- When nothing has to change, or it was explained in another way.
create function public.answer_production_file_problem(p_file_id uuid, p_answer text) returns public.order_production_files
language plpgsql security definer set search_path = '' as $$
declare
  v_file public.order_production_files;
  v_answer text := nullif(btrim(coalesce(p_answer, '')), '');
begin
  perform 1 from public.orders o join public.order_production_files f on f.order_id = o.id
  where f.id = p_file_id and private.works_for(o.designer_id) and public.current_profile_role() in ('designer', 'semi_admin', 'admin')
    and o.status in ('in_Production', 'in_Termination') and o.operational_status is distinct from 'blocked' for update of o;
  if not found then raise exception 'Solo quien lleva el diseño de la orden responde a Producción.'; end if;
  if v_answer is null then raise exception 'Escribe la respuesta para Producción.'; end if;
  if char_length(v_answer) > 500 then raise exception 'Responde en 500 letras o menos.'; end if;
  update public.order_production_files set problem = null, problem_at = null, problem_by = null, problem_answer = v_answer, updated_by = auth.uid()
  where id = p_file_id and problem is not null returning * into v_file;
  if v_file.id is null then raise exception 'Este archivo ya no tiene ningún problema pendiente.'; end if;
  return v_file;
end $$;
revoke all on function public.report_production_file_problem(uuid, text), public.answer_production_file_problem(uuid, text) from public, anon;
grant execute on function public.report_production_file_problem(uuid, text), public.answer_production_file_problem(uuid, text) to authenticated;

select pg_temp.patch('public.get_order_participation_timeline(uuid)',
  $s$        'designer_file_area_changed', 'production_file_status_changed'
$s$,
  $s$        'designer_file_area_changed', 'production_file_status_changed', 'production_file_problem', 'production_file_problem_solved'
$s$);
select pg_temp.patch('public.get_order_participation_timeline(uuid)',
  $s$        WHEN 'designer_file_area_changed' THEN 'Cambió el área de un archivo'
$s$,
  $s$        WHEN 'designer_file_area_changed' THEN 'Cambió el área de un archivo'
        WHEN 'production_file_problem' THEN 'Producción devolvió un archivo'
        WHEN 'production_file_problem_solved' THEN 'Se resolvió un archivo devuelto'
$s$);
select pg_temp.patch('public.get_order_participation_timeline(uuid)',
  $s$      'metadata', jsonb_build_object(
        'filename', coalesce(v_changes ->> 'filename'$s$,
  $s$      'metadata', jsonb_build_object(
        'reason', v_changes ->> 'reason',
        'filename', coalesce(v_changes ->> 'filename'$s$);

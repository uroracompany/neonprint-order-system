-- A file of Producción can be stopped where it is, with its reason: a broken machine, no material (ADR 0019). It stays in its step until
-- somebody presses "Seguir". One file or all the ones of a machine at once.
-- Reverse: supabase/rollback/20261227170000_stopped_work.sql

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
  add column stop_reason text check (char_length(stop_reason) between 1 and 200),
  add column stopped_at timestamptz,
  add column stopped_by uuid references public.profiles(id) on delete set null;
create index order_production_files_stopped_by_idx on public.order_production_files(stopped_by) where stopped_by is not null;

select pg_temp.patch('private.settle_production_file_work()',
  $s$  if new.machine_started_at is not null or new.status not in ('pending', 'in_production') then new.problem_answer := null; end if;
$s$,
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
$s$);

create trigger trg_broadcast_production_work_stopped after update on public.order_production_files
  for each row when (old.stop_reason is distinct from new.stop_reason) execute function public.broadcast_production_file_realtime_change();

-- With a reason it stops them; without one they go on. What changed meanwhile (already ready, or waiting for Diseño) is left as it is.
-- Whoever attends the client gets one notice for each order, however many files it has.
create function public.stop_production_files(p_file_ids uuid[], p_reason text) returns setof public.order_production_files
language plpgsql security definer set search_path = '' as $$
declare
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_file public.order_production_files;
  v_changed public.order_production_files[] := '{}';
  v_id uuid;
  v_order record;
begin
  if coalesce(cardinality(p_file_ids), 0) not between 1 and 300 then raise exception 'Elige los trabajos que se paran.'; end if;
  if char_length(v_reason) > 200 then raise exception 'Explícalo en 200 letras o menos.'; end if;
  for v_id in select distinct id from unnest(p_file_ids) as asked(id) order by id loop
    v_file := private.lock_production_file(v_id, false);
    continue when v_reason is null and v_file.stop_reason is null;
    continue when v_reason is not null and (v_file.stop_reason is not null or v_file.status = 'completed' or v_file.problem is not null);
    update public.order_production_files set stop_reason = v_reason, stopped_at = case when v_reason is not null then now() end,
      stopped_by = case when v_reason is not null then auth.uid() end, updated_by = auth.uid()
    where id = v_id returning * into v_file;
    v_changed := v_changed || v_file;
  end loop;
  if v_reason is not null and cardinality(v_changed) = 0 then raise exception 'Este trabajo ya cambió: no se puede parar.'; end if;

  for v_order in
    select o.id, coalesce(o.seller_id, o.created_by) as seller_id, coalesce(nullif(o.client_name, ''), 'cliente') as client,
      string_agg(coalesce(nullif(btrim(f.public_label), ''), f.filename, 'Archivo'), ', ' order by f.created_at, f.id) as names, count(*) as files, jsonb_agg(f.id) as ids
    from unnest(v_changed) f join public.orders o on o.id = f.order_id group by o.id
  loop
    insert into public.order_events(order_id, actor_id, event_type, changes)
    values (v_order.id, auth.uid(), case when v_reason is not null then 'production_work_stopped' else 'production_work_resumed' end,
      jsonb_build_object('file_ids', v_order.ids, 'filename', v_order.names, 'reason', v_reason));
    if v_order.seller_id is distinct from auth.uid() then
      perform public.notify_many(array[v_order.seller_id], 'order_updated',
        case when v_reason is null then 'Producción siguió con el trabajo' when v_order.files = 1 then 'Producción paró un trabajo' else 'Producción paró ' || v_order.files || ' trabajos' end,
        'Orden de ' || v_order.client || '. ' || v_order.names || ': ' || coalesce(v_reason, 'ya sigue') || '.', v_order.id,
        jsonb_build_object('event_kind', case when v_reason is not null then 'production_work_stopped' else 'production_work_resumed' end,
          'event_id', gen_random_uuid(), 'actor_id', auth.uid()));
    end if;
  end loop;
  return query select * from unnest(v_changed);
end $$;
revoke all on function public.stop_production_files(uuid[], text) from public, anon;
grant execute on function public.stop_production_files(uuid[], text) to authenticated;

select pg_temp.patch('public.get_order_participation_timeline(uuid)',
  $s$'production_file_status_changed', 'production_file_problem', 'production_file_problem_solved'
$s$,
  $s$'production_file_status_changed', 'production_file_problem', 'production_file_problem_solved',
        'production_work_stopped', 'production_work_resumed'
$s$);
select pg_temp.patch('public.get_order_participation_timeline(uuid)',
  $s$        WHEN 'production_file_problem_solved' THEN 'Se resolvió un archivo devuelto'
$s$,
  $s$        WHEN 'production_file_problem_solved' THEN 'Se resolvió un archivo devuelto'
        WHEN 'production_work_stopped' THEN 'Producción paró un trabajo'
        WHEN 'production_work_resumed' THEN 'Producción siguió con el trabajo'
$s$);

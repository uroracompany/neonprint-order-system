-- Productividad in Equipo of Administración (ADR 0020): besides its months, the answer brings the last weeks and the days of the last week,
-- so that there is a chart from the first days. Only the query changes: nothing that is stored is touched and `months` is the same.
-- Run it before publishing the code. The reverse step is supabase/rollback/20261227230000_team_history.sql.

/* What each one did from p_from until the day before p_to, and in the same part of the period before, that starts on p_before, as in
   admin_business_analytics. Times are in hours of work. A cancelled order does not count. A department is what was done, not the role
   of who did it: the sale of a designer is of Ventas. One object:
   now (the time in the shop), since and billed_since (the day of the first order and of the first invoice, or null),
   people: [{ id, name, role, department, now, before, waiting }], everybody who works now or did something, each period without its zeros:
     { done, hours, timed, judged, good, amount, paid, bills, fresh }. hours: of the `timed` ones. good: how many of the `judged` ones.
     sales: orders, what was billed (amount, bills), what is already paid of it and clients that had never ordered. No time.
     design: orders that left Diseño for good; good: Producción sent back no file of them, known since that can be told.
     quote: orders authorised, amount: what was received. production: files; good: Entrega sent none of them back.
     delivery: orders; hours: until somebody takes them; judged: the ones with a date; good: on time.
   waiting: { department: what is there to do now }, late: the orders of Entrega whose date passed,
   months, weeks, days: [[department, person, when it starts, done]] of the last six months, the last six weeks and each day of the last
     week, always until the end of the period,
   printers: [{ id, name, area, now, before }], each period { files, sold, hours, stopped, reason }; sold: the invoices of an order in equal
     parts for each of its files; hours: with a file in the machine; stopped: when it could not print, and reason: what stopped it the most,
   loose: [{ area, files, sold }], what was made in the period without saying in which printer. */
create or replace function public.admin_team_productivity(p_from date, p_to date, p_before date) returns jsonb
language plpgsql stable security definer set search_path = '' set jit = off as $$
declare
  v_zone constant text := 'America/Santo_Domingo';
  -- Since when Producción can say that a file is wrong.
  v_problems_since constant timestamp := '2026-12-27';
  v_now timestamp := now() at time zone v_zone;
  v_from timestamp := p_from;
  v_end timestamp := least(p_to::timestamp, v_now);
  v_before timestamp := p_before;
  v_before_end timestamp := case when p_to::timestamp > v_now then least(p_from::timestamp, p_before + (v_now - p_from)) else p_from end;
  v_last timestamp := v_end - interval '1 second';
  v_result jsonb;
begin
  if (select public.current_profile_role()) is distinct from 'admin' then raise exception 'Solo Administración puede ver estos números.'; end if;
  if p_before is null or not (p_before < p_from and p_from < p_to and p_from <= v_now) then raise exception 'El periodo no es válido.'; end if;

  with orders as materialized (
    select h.*, h.created_at at time zone v_zone as at, h.charged_at at time zone v_zone as charged, h.delivered_at at time zone v_zone as delivered,
      row_number() over (partition by coalesce(h.client_id::text, lower(btrim(h.client_name))) order by h.created_at, h.order_id) = 1 as is_first
    from private.order_history h where h.cancelled_at is null
  ),
  invoices as materialized (
    select i.order_id, i.total, i.paid, i.sent_at at time zone v_zone as at, case when o.id is null then i.sold_by else coalesce(o.seller_id, o.created_by) end as person
    from public.order_invoices i left join public.orders o on o.id = i.order_id where i.status in ('sent', 'partial', 'paid', 'credit')
  ),
  visits as materialized (
    select s.order_id, s.stage, s.entered_at at time zone v_zone as entered, s.left_at at time zone v_zone as gone from private.order_history_stages s
  ),
  works as materialized (
    select w.*, w.finished_at at time zone v_zone as at, coalesce(w.machine_at, w.started_at) at time zone v_zone as began, w.machine_at at time zone v_zone as machine
    from private.order_history_works w join orders o on o.order_id = w.order_id
  ),
  stops as materialized (
    select s.file_id, s.printer_id, s.reason, tsrange(s.stopped_at at time zone v_zone, coalesce(s.resumed_at at time zone v_zone, v_now)) as time
    from private.order_history_stops s join works w on w.file_id = s.file_id where s.stopped_at <= coalesce(s.resumed_at, now())
  ),
  pauses as materialized (select file_id, range_agg(time) as time from stops group by 1),
  facts as materialized (
    select 'sales' as department, o.seller_id as person, o.at, 1 as done, null::double precision as hours, 0 as judged, 0 as good, 0::numeric as amount, 0::numeric as paid, 0 as bills, o.is_first::int as fresh
    from orders o
    union all select 'sales', i.person, i.at, 0, null, 0, 0, i.total, i.paid, 1, 0 from invoices i
    union all
    select 'design', o.designer_id, d.gone, 1, d.hours, (d.gone >= v_problems_since)::int,
      (d.gone >= v_problems_since and o.order_id not in (select w.order_id from works w where w.problems > 0))::int, 0, 0, 0, 0
    from orders o join (select v.order_id, max(v.gone) as gone, sum(private.work_hours(v.entered, v.gone)) as hours from visits v where v.stage = 'in_Design'
      group by 1 having bool_and(v.gone is not null)) d on d.order_id = o.order_id
    union all
    -- From when it reached Caja, the last time, until Caja authorised it.
    select 'quote', o.charged_by, o.charged, 1, private.work_hours(max(v.entered), o.charged), 0, 0, 0, 0, 0, 0
    from orders o left join visits v on v.order_id = o.order_id and v.stage = 'in_Quote' and v.entered <= o.charged
    where o.charged is not null group by o.order_id, o.charged_by, o.charged
    union all
    select 'quote', p.received_by, p.received_at at time zone v_zone, 0, null, 0, 0, p.amount, 0, 0, 0
    from public.order_invoice_payments p join public.order_invoices i on i.id = p.invoice_id and i.status <> 'void'
    union all
    select 'production', w.person_id, w.at, 1, case when w.began <= w.at then private.work_hours(w.began, w.at) - coalesce(p.hours, 0) end, 1, (w.repeats = 0)::int, 0, 0, 0, 0
    from works w left join (select w.file_id, sum(private.work_hours(greatest(lower(s.time), w.began), least(upper(s.time), w.at))) as hours
      from stops s join works w on w.file_id = s.file_id group by 1) p on p.file_id = w.file_id
    where w.at is not null
    union all
    select 'delivery', o.delivered_by, o.delivered, 1, d.hours, (o.due_on is not null)::int, coalesce(o.delivered::date <= o.due_on, false)::int, 0, 0, 0, 0
    from orders o left join (select v.order_id, sum(private.work_hours(v.entered, v.gone)) as hours from visits v where v.stage = 'in_Completed' group by 1) d on d.order_id = o.order_id
    where o.delivered is not null
  ),
  periods as (select 'now' as key, v_from as low, v_end as high union all select 'before', v_before, v_before_end),
  tallies as materialized (
    select p.key, f.department, f.person, jsonb_strip_nulls(jsonb_build_object('done', nullif(sum(f.done), 0), 'hours', round(sum(f.hours)::numeric, 2), 'timed', nullif(count(f.hours), 0),
      'judged', nullif(sum(f.judged), 0), 'good', nullif(sum(f.good), 0), 'amount', nullif(sum(f.amount), 0), 'paid', nullif(sum(f.paid), 0), 'bills', nullif(sum(f.bills), 0),
      'fresh', nullif(sum(f.fresh), 0))) as tally
    from periods p join facts f on f.at >= p.low and f.at < p.high where f.person is not null group by 1, 2, 3
  ),
  -- What there is to do now, and whose it is. In Caja whoever is free takes the next one.
  tasks as materialized (
    select case o.status when 'Pending' then 'sales' when 'in_Design' then 'design' when 'in_Quote' then 'quote' else 'delivery' end as department,
      case o.status when 'Pending' then coalesce(o.seller_id, o.created_by) when 'in_Design' then o.designer_id when 'in_Completed' then o.delivery_id end as person,
      o.status = 'in_Completed' and private.to_day(o.delivery_date) < v_now::date as is_late
    from public.orders o where o.status in ('Pending', 'in_Design', 'in_Completed') or (o.status = 'in_Quote' and o.production_authorized_at is null)
    union all
    select 'production', f.assigned_to, false from public.order_production_files f join public.orders o on o.id = f.order_id
    where o.status = 'in_Production' and f.status in ('pending', 'in_production') and f.production_area_code is not null and f.design_asset_role is distinct from 'reference'
  ),
  members as (
    select t.department, t.person from tallies t
    union
    select r.department, p.id from public.profiles p join (values ('seller', 'sales'), ('designer', 'design'), ('quote', 'quote'), ('digital_producer', 'production'), ('dtf_producer', 'production'),
      ('ploteo_producer', 'production'), ('printer', 'production'), ('delivery', 'delivery')) r(role, department) on r.role = p.role
    where p.deleted_at is null and coalesce(p.employment_status, true)
  ),
  -- What each one finished in the last six months, in the last six weeks and in each day of the last week.
  history as materialized (
    select g.key, jsonb_agg(jsonb_build_array(g.department, g.person, g.start, g.done) order by g.start) as lines from (
      select s.key, f.department, f.person, date_trunc(s.key, f.at)::date as start, sum(f.done) as done
      from (values ('month', date_trunc('month', v_last) - interval '5 months'), ('week', date_trunc('week', v_last) - interval '5 weeks'), ('day', date_trunc('week', v_last))) s(key, low)
      join facts f on f.at >= s.low and f.at < v_end and f.person is not null group by 1, 2, 3, 4 having sum(f.done) > 0) g
    group by g.key
  ),
  -- The money of an order, in equal parts for each of its files.
  parts as materialized (
    select w.file_id, w.area, w.printer_id, w.at, coalesce(o.billed, b.total, 0) / count(*) over (partition by w.order_id) as sold
    from works w join orders o on o.order_id = w.order_id left join (select order_id, sum(total) as total from invoices where order_id is not null group by 1) b on b.order_id = w.order_id
  ),
  -- When each printer had a file in the machine, and when it had one that could not go on. While another one is being printed it is not
  -- stopped, and the answer of a client does not stop a machine.
  runs as materialized (
    select w.printer_id, range_agg(r) as time from works w left join pauses p on p.file_id = w.file_id
    cross join lateral unnest(tsmultirange(tsrange(w.machine, coalesce(w.at, v_now))) - coalesce(p.time, '{}')) r
    where w.printer_id is not null and w.machine <= coalesce(w.at, v_now) group by 1
  ),
  halts as materialized (
    select s.printer_id, s.reason, range_agg(s.time) - coalesce((select r.time from runs r where r.printer_id = s.printer_id), '{}') as time
    from stops s where s.printer_id is not null and s.reason <> 'Espera respuesta del cliente' group by 1, 2
  )
  select jsonb_build_object(
    'now', to_char(v_now, 'YYYY-MM-DD"T"HH24:MI:SS'),
    'since', (select min(at)::date from orders), 'billed_since', (select min(at)::date from invoices),
    'people', (select coalesce(jsonb_agg(jsonb_build_object('id', m.person, 'name', p.name, 'role', p.role, 'department', m.department,
        'now', coalesce(n.tally, '{}'), 'before', coalesce(b.tally, '{}'), 'waiting', (select count(*) from tasks t where t.department = m.department and t.person = m.person)) order by p.name, m.person), '[]')
      from members m join public.profiles p on p.id = m.person
      left join tallies n on n.key = 'now' and n.department = m.department and n.person = m.person
      left join tallies b on b.key = 'before' and b.department = m.department and b.person = m.person),
    'waiting', (select coalesce(jsonb_object_agg(department, tasks), '{}') from (select department, count(*) as tasks from tasks group by 1) t),
    'late', (select count(*) from tasks where is_late),
    'months', coalesce((select lines from history where key = 'month'), '[]'),
    'weeks', coalesce((select lines from history where key = 'week'), '[]'),
    'days', coalesce((select lines from history where key = 'day'), '[]'),
    'printers', (select coalesce(jsonb_agg(x.line order by x.name), '[]') from (
      select r.name, jsonb_build_object('id', r.id, 'name', r.name, 'area', private.print_type_area(r.print_type)) || (
        select jsonb_object_agg(p.key, jsonb_build_object('files', f.files, 'sold', round(f.sold, 2),
          'hours', round(private.work_hours(coalesce((select time from runs where printer_id = r.id), '{}') * tsmultirange(tsrange(p.low, p.high)))::numeric, 1),
          'stopped', round(private.work_hours(coalesce(h.time, '{}') * tsmultirange(tsrange(p.low, p.high)))::numeric, 1), 'reason', h.reason))
        from periods p
        cross join lateral (select count(*) as files, coalesce(sum(x.sold), 0) as sold from parts x where x.printer_id = r.id and x.at >= p.low and x.at < p.high) f
        cross join lateral (select range_agg(t) as time, (select y.reason from halts y where y.printer_id = r.id
            order by private.work_hours(y.time * tsmultirange(tsrange(p.low, p.high))) desc, y.reason limit 1) as reason
          from halts y cross join lateral unnest(y.time) t where y.printer_id = r.id) h) as line
      from public.production_printers r where r.is_active or exists (select 1 from parts x where x.printer_id = r.id and x.at >= v_from and x.at < v_end)) x),
    'loose', (select coalesce(jsonb_agg(jsonb_build_object('area', area, 'files', files, 'sold', sold) order by area), '[]') from (
      select area, count(*) as files, round(sum(sold), 2) as sold from parts where printer_id is null and at >= v_from and at < v_end group by 1) x)
  ) into v_result;
  return v_result;
end;
$$;

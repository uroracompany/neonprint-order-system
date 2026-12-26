-- Analítica for the owner of the business (ADR 0014): what stays of every order, what the owner pays each month, and the query that
-- adds everything up. Everything here is new; no function, table or trigger of the other sections changes.
-- Run it before publishing the code. The reverse step is supabase/rollback/20261226210000_business_analytics.sql.

-- 1. What stays of every order -----------------------------------------------------------------------------------------------
-- The cleanup deletes the orders closed more than three months ago, with their events and files. These lines stay, so that a year
-- can be compared with the one before. They have no description, file or price, nobody reads them but the query below, and they
-- have no foreign keys, so that nothing takes them away.

create table private.order_history (
  order_id uuid primary key,
  client_id uuid,
  client_name text not null,
  designer_id uuid,
  created_at timestamptz not null,
  due_on date,
  delivered_at timestamptz,
  cancelled_at timestamptz
);
create index on private.order_history (created_at);

-- Every time that an order was in a stage. The last ones, delivered and cancelled, are in the line above.
create table private.order_history_stages (
  order_id uuid not null,
  stage text not null,
  entered_at timestamptz not null,
  left_at timestamptz,
  primary key (order_id, stage, entered_at)
);
create index on private.order_history_stages (left_at);

-- Every file that somebody makes: its area, its type, its printer and who has it.
create table private.order_history_works (
  file_id uuid primary key,
  order_id uuid not null,
  area text not null,
  print_type text,
  printer_id uuid,
  person_id uuid,
  started_at timestamptz,
  finished_at timestamptz
);
create index on private.order_history_works (finished_at);

alter table private.order_history enable row level security;
alter table private.order_history_stages enable row level security;
alter table private.order_history_works enable row level security;
revoke all on private.order_history, private.order_history_stages, private.order_history_works from public, anon, authenticated;

create function private.is_stage(p_status text) returns boolean language sql immutable set search_path = '' as $$
  select p_status not in ('in_Delivered', 'cancelled')
$$;
create function private.to_day(p_text text) returns date language sql immutable set search_path = '' as $$
  select case when p_text ~ '^\d{4}-\d{2}-\d{2}' then left(p_text, 10)::date end
$$;

create function private.keep_order_history() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into private.order_history as h (order_id, client_id, client_name, designer_id, created_at, due_on, delivered_at, cancelled_at)
  values (new.id, new.client_id, new.client_name, new.designer_id, new.created_at, private.to_day(new.delivery_date),
    case when new.status = 'in_Delivered' then coalesce(new.delivered_at, now()) end, case when new.status = 'cancelled' then coalesce(new.cancelled_at, now()) end)
  on conflict (order_id) do update set client_id = excluded.client_id, client_name = excluded.client_name, designer_id = excluded.designer_id,
    due_on = excluded.due_on, delivered_at = excluded.delivered_at, cancelled_at = excluded.cancelled_at;
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    update private.order_history_stages set left_at = now() where order_id = new.id and left_at is null;
    if private.is_stage(new.status) then
      insert into private.order_history_stages(order_id, stage, entered_at) values (new.id, new.status, case when tg_op = 'INSERT' then new.created_at else now() end)
      on conflict (order_id, stage, entered_at) do update set left_at = null;
    end if;
  end if;
  return null;
end;
$$;
create trigger trg_z_keep_order_history after insert or update of status, client_id, client_name, designer_id, delivery_date, delivered_at on public.orders
  for each row execute function private.keep_order_history();

create function private.keep_work_history() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- A file that somebody took away was not made. One that goes with its order, in the cleanup, stays.
  if tg_op = 'DELETE' then
    delete from private.order_history_works w where w.file_id = old.id and exists (select 1 from public.orders o where o.id = old.order_id);
  elsif new.production_area_code is null or new.design_asset_role = 'reference' then
    delete from private.order_history_works w where w.file_id = new.id;
  else
    insert into private.order_history_works (file_id, order_id, area, print_type, printer_id, person_id, started_at, finished_at)
    values (new.id, new.order_id, new.production_area_code, new.print_type, new.printer_id, new.assigned_to, new.started_at, coalesce(new.in_termination_at, new.completed_at))
    on conflict (file_id) do update set area = excluded.area, print_type = excluded.print_type, printer_id = excluded.printer_id,
      person_id = excluded.person_id, started_at = excluded.started_at, finished_at = excluded.finished_at;
  end if;
  return null;
end;
$$;
create trigger trg_z_keep_work_history after insert or delete or update of status, production_area_code, design_asset_role, print_type, printer_id, assigned_to,
  started_at, in_termination_at, completed_at on public.order_production_files for each row execute function private.keep_work_history();

-- The orders that already exist, with the changes of stage that their events kept.
insert into private.order_history (order_id, client_id, client_name, designer_id, created_at, due_on, delivered_at, cancelled_at)
select o.id, o.client_id, o.client_name, o.designer_id, o.created_at, private.to_day(o.delivery_date),
  case when o.status = 'in_Delivered' then coalesce(o.delivered_at, o.status_changed_at) end,
  case when o.status = 'cancelled' then coalesce(o.cancelled_at, o.status_changed_at) end
from public.orders o;

with steps as (
  select o.id as order_id, o.created_at as at, coalesce(first.stage, o.status) as stage
  from public.orders o left join lateral (
    select coalesce(e.old_status, e.new_status) as stage from public.order_events e
    where e.order_id = o.id and e.new_status is not null and e.event_type in ('order_created', 'order_updated') order by e.created_at limit 1) first on true
  union all
  select e.order_id, e.created_at, e.new_status from public.order_events e
  where e.event_type = 'order_updated' and e.new_status is distinct from e.old_status and e.new_status is not null
  union all
  -- An order whose last change has no event.
  select o.id, o.status_changed_at, o.status from public.orders o
), changes as (
  select *, lag(stage) over (partition by order_id order by at) as before from steps
), visits as (
  select order_id, stage, at, lead(at) over (partition by order_id order by at) as next from changes where stage is distinct from before
)
insert into private.order_history_stages (order_id, stage, entered_at, left_at)
select order_id, stage, at, next from visits where private.is_stage(stage) on conflict do nothing;

insert into private.order_history_works (file_id, order_id, area, print_type, printer_id, person_id, started_at, finished_at)
select f.id, f.order_id, f.production_area_code, f.print_type, f.printer_id, f.assigned_to, f.started_at, coalesce(f.in_termination_at, f.completed_at)
from public.order_production_files f where f.production_area_code is not null and f.design_asset_role is distinct from 'reference';

-- 2. What the owner pays each month ------------------------------------------------------------------------------------------
-- From the month in which they are written until they are written again.

create table public.business_costs (
  month date primary key check (month = date_trunc('month', month)::date),
  payroll numeric(12, 2) not null check (payroll >= 0),
  rent numeric(12, 2) not null check (rent >= 0),
  power numeric(12, 2) not null check (power >= 0),
  other numeric(12, 2) not null check (other >= 0),
  -- Of each peso that is sold, how much goes in materials.
  materials_share numeric(4, 3) not null check (materials_share >= 0 and materials_share < 0.95),
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.business_costs enable row level security;
revoke all on public.business_costs from public, anon, authenticated;

create function public.admin_set_business_costs(p_payroll numeric, p_rent numeric, p_power numeric, p_other numeric, p_materials_share numeric) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if (select public.current_profile_role()) is distinct from 'admin' then raise exception 'Solo Administración puede escribir los gastos.'; end if;
  if least(p_payroll, p_rent, p_power, p_other) < 0 or coalesce(p_payroll + p_rent + p_power + p_other, 0) <= 0 then raise exception 'Escribe los gastos del mes.'; end if;
  if p_materials_share is null or p_materials_share < 0 or p_materials_share >= 0.95 then raise exception 'Escribe cuánto se va en materiales, entre 0 y 94.'; end if;
  insert into public.business_costs(month, payroll, rent, power, other, materials_share, updated_by)
  values (date_trunc('month', now() at time zone 'America/Santo_Domingo')::date, p_payroll, p_rent, p_power, p_other, p_materials_share, auth.uid())
  on conflict (month) do update set payroll = excluded.payroll, rent = excluded.rent, power = excluded.power, other = excluded.other,
    materials_share = excluded.materials_share, updated_by = excluded.updated_by, updated_at = now();
end;
$$;

-- 3. The numbers of Analítica ------------------------------------------------------------------------------------------------

/* What a period had, from p_from until the day before p_to, and the same part of the one before, that starts on p_before. The part
   of now is until this moment. Times are in days and the days are the ones of Santo Domingo. A cancelled order does not count.
   One object:
   now (the time in the shop), since and billed_since (the day of the first order and of the first invoice, or null),
   days: every day with something [[day, orders, invoices, billed, collected]], costs: what was written each month,
   same_hour: the days that are compared with today, a week, a month, a quarter and a year before, only until this hour,
   methods: what was collected in the period [{ method, amount }],
   work: { now, before }, each one { lead, delivered, dated, on_time, finished, repeated }, dated: the ones delivered that had a date,
   open, late: the orders that were in the shop at the end of the period,
   stages: [{ stage, time, usual, waiting }], usual: the nine months until two months before the period,
   lead_weeks: the last sixteen weeks [{ week, half, most }], half and most: in how many days left the half and 9 of every 10,
   busy: the orders of the last four months [[day of the week from 1, hour, orders]],
   printers: [{ name, area, weeks }], how many files in each of the last 26 weeks, { 0: the newest one }, without the empty ones; an
     area without printers is one of them. areas: the same of the last 52 weeks until today [{ area, weeks }],
   people: [{ name, area, done, before, time }], area: null in Diseño,
   buyers: { now, before }, each one { total, fresh }, client_months: the last twelve [{ month, total, fresh }],
   year: { clients, orders, amount, top, first_3, first_10 } of the twelve months until the end of the period, top: [{ name, amount, orders }],
   groups: [{ key, clients, amount, orders }], cohorts: the clients whose first order was in each of the six months before
     [{ month, clients, back_30, back_60, back_90 }], how many came back, null where that time has not passed. */
-- Compiling the query takes several times longer than running it, so it does not.
create function public.admin_business_analytics(p_from date, p_to date, p_before date) returns jsonb
language plpgsql stable security definer set search_path = '' set jit = off as $$
declare
  v_zone constant text := 'America/Santo_Domingo';
  v_now timestamp := now() at time zone v_zone;
  v_from timestamp := p_from;
  v_end timestamp := least(p_to::timestamp, v_now);
  v_before timestamp := p_before;
  v_before_end timestamp := case when p_to::timestamp > v_now then least(p_from::timestamp, p_before + (v_now - p_from)) else p_from end;
  v_month timestamp := date_trunc('month', v_end - interval '1 second');
  v_result jsonb;
begin
  if (select public.current_profile_role()) is distinct from 'admin' then raise exception 'Solo Administración puede ver estos números.'; end if;
  if p_before is null or not (p_before < p_from and p_from < p_to and p_from <= v_now) then raise exception 'El periodo no es válido.'; end if;

  with orders as materialized (
    select h.order_id, h.designer_id, h.due_on, h.created_at at time zone v_zone as at, h.delivered_at at time zone v_zone as delivered_at,
      coalesce(h.client_id::text, lower(btrim(h.client_name))) as client, h.client_name,
      extract(epoch from h.delivered_at - h.created_at) / 86400 as lead
    from private.order_history h where h.cancelled_at is null
  ),
  invoices as materialized (
    select i.id, i.total, i.sent_at at time zone v_zone as at, coalesce(i.client_id::text, lower(btrim(i.client_name))) as client, i.client_name
    from public.order_invoices i where i.status in ('sent', 'partial', 'paid', 'credit')
  ),
  payments as materialized (
    select p.amount, p.method, p.received_at at time zone v_zone as at
    from public.order_invoice_payments p join public.order_invoices i on i.id = p.invoice_id and i.status <> 'void'
  ),
  visits as materialized (
    select s.order_id, s.stage, s.entered_at at time zone v_zone as entered_at, s.left_at at time zone v_zone as left_at,
      row_number() over (partition by s.order_id, s.stage order by s.entered_at) as turn
    from private.order_history_stages s join orders o on o.order_id = s.order_id
  ),
  works as materialized (
    select w.area, w.person_id, coalesce(r.name, a.label) as printer, w.finished_at at time zone v_zone as at,
      extract(epoch from w.finished_at - w.started_at) / 86400 as time
    from private.order_history_works w join orders o on o.order_id = w.order_id
    left join public.production_printers r on r.id = w.printer_id
    -- An area with printers says which one; a file without it is not of any.
    left join public.production_areas a on a.code = w.area and not exists (
      select 1 from public.production_printers x where private.print_type_area(x.print_type) = w.area)
    where w.finished_at is not null
  ),
  periods as (
    select 'now' as key, v_from as low, v_end as high union all select 'before', v_before, v_before_end
  ),
  firsts as materialized (select client, min(at) as at from orders group by 1),
  -- What each client did in the year.
  bought as materialized (
    select o.client, max(o.client_name) as name, count(*) as orders, max(o.at) as last_at, min(f.at) as first_at,
      coalesce(max(i.amount), 0) as amount
    from orders o join firsts f on f.client = o.client
    left join (select client, sum(total) as amount from invoices where at > v_end - interval '1 year' and at < v_end group by 1) i on i.client = o.client
    where o.at > v_end - interval '1 year' and o.at < v_end group by 1
  ),
  ranked as (select *, row_number() over (order by amount desc, orders desc, name) as place from bought),
  grouped as (
    select case when orders >= 3 then case when v_end - last_at > interval '45 days' then 'leaving' else 'often' end
      when v_end - first_at < interval '45 days' then 'fresh' else 'sometimes' end as key, amount, orders from bought
  )
  select jsonb_build_object(
    'now', to_char(v_now, 'YYYY-MM-DD"T"HH24:MI:SS'),
    'since', (select min(at)::date from orders), 'billed_since', (select min(at)::date from invoices),
    'days', (
      select coalesce(jsonb_agg(jsonb_build_array(day, orders, invoices, billed, collected) order by day), '[]'::jsonb) from (
        select day, sum(orders) as orders, sum(invoices) as invoices, sum(billed) as billed, sum(collected) as collected from (
          select at::date as day, count(*) as orders, 0 as invoices, 0::numeric as billed, 0::numeric as collected from orders group by 1
          union all select at::date, 0, count(*), sum(total), 0 from invoices group by 1
          union all select at::date, 0, 0, 0, sum(amount) from payments group by 1) x group by 1) d),
    'same_hour', (
      select jsonb_agg(jsonb_build_array(d.day, o.orders, i.invoices, i.billed, p.collected) order by d.day)
      from (select distinct (date_trunc(k.name, v_now) - k.size)::date + (v_now::date - date_trunc(k.name, v_now)::date) as day
        from (values ('week', interval '7 days'), ('month', interval '1 month'), ('quarter', interval '3 months'), ('year', interval '1 year')) k(name, size)) d
      cross join lateral (select count(*) as orders from orders where at >= d.day and at < d.day + v_now::time) o
      cross join lateral (select count(*) as invoices, coalesce(sum(total), 0) as billed from invoices where at >= d.day and at < d.day + v_now::time) i
      cross join lateral (select coalesce(sum(amount), 0) as collected from payments where at >= d.day and at < d.day + v_now::time) p),
    'costs', (select coalesce(jsonb_agg(jsonb_build_object('month', c.month, 'payroll', c.payroll, 'rent', c.rent, 'power', c.power, 'other', c.other,
      'materials_share', c.materials_share) order by c.month), '[]'::jsonb) from public.business_costs c),
    'methods', (select coalesce(jsonb_agg(jsonb_build_object('method', method, 'amount', amount)), '[]'::jsonb)
      from (select method, sum(amount) as amount from payments where at >= v_from and at < v_end group by 1) m),
    'work', (
      select jsonb_object_agg(p.key, jsonb_build_object('lead', d.lead, 'delivered', d.delivered, 'dated', d.dated, 'on_time', d.on_time, 'finished', f.finished, 'repeated', f.repeated))
      from periods p
      cross join lateral (select avg(o.lead) as lead, count(*) as delivered, count(o.due_on) as dated, count(*) filter (where o.delivered_at::date <= o.due_on) as on_time
        from orders o where o.delivered_at >= p.low and o.delivered_at < p.high) d
      -- The ones that Producción finished, and how many of them came back to it.
      cross join lateral (select count(distinct order_id) as finished, count(distinct order_id) filter (where turn > 1) as repeated
        from visits where stage = 'in_Production' and left_at >= p.low and left_at < p.high) f),
    'open', (select count(*) from orders where at < v_end and (delivered_at is null or delivered_at >= v_end)),
    'late', (select count(*) from orders where at < v_end and (delivered_at is null or delivered_at >= v_end) and due_on < v_end::date),
    'stages', (
      select jsonb_agg(jsonb_build_object('stage', s.stage, 'time', t.now, 'usual', t.usual, 'waiting', w.waiting) order by s.place)
      from unnest(array['Pending', 'in_Design', 'in_Quote', 'in_Production', 'in_Termination', 'in_Completed']) with ordinality s(stage, place)
      cross join lateral (
        select avg(time) filter (where left_at >= v_from) as now, avg(time) filter (where left_at < v_from) as usual from (
          -- All the times that the order was there, once it left for good.
          select v.order_id, max(v.left_at) as left_at, extract(epoch from sum(v.left_at - v.entered_at)) / 86400 as time
          from visits v where v.stage = s.stage and v.left_at < v_end group by 1) x
        where left_at >= v_from or (left_at >= v_from - interval '270 days' and left_at < v_from - interval '60 days')) t
      cross join lateral (select count(*) as waiting from visits v where v.stage = s.stage and v.entered_at < v_end and (v.left_at is null or v.left_at >= v_end)) w),
    'lead_weeks', (
      select jsonb_agg(jsonb_build_object('week', w::date, 'half', x.half, 'most', x.most) order by w)
      from generate_series(date_trunc('week', v_end - interval '1 second') - interval '15 weeks', v_end - interval '1 second', interval '7 days') w
      cross join lateral (select percentile_cont(0.5) within group (order by lead) as half, percentile_cont(0.9) within group (order by lead) as most
        from orders where delivered_at >= w and delivered_at < least(w + interval '7 days', v_end)) x),
    'busy', (select coalesce(jsonb_agg(jsonb_build_array(day, hour, orders) order by day, hour), '[]'::jsonb) from (
      select extract(isodow from at)::int as day, extract(hour from at)::int as hour, count(*) as orders
      from orders where at >= v_end - interval '120 days' and at < v_end group by 1, 2) x),
    'printers', (select coalesce(jsonb_agg(jsonb_build_object('name', printer, 'area', area, 'weeks', weeks) order by printer), '[]'::jsonb) from (
      select printer, area, jsonb_object_agg(week, files) as weeks from (
        select printer, area, floor(extract(epoch from v_end - at) / 604800)::int as week, count(*) as files
        from works where printer is not null and at < v_end and at > v_end - interval '182 days' group by 1, 2, 3) y group by 1, 2) x),
    'areas', (select coalesce(jsonb_agg(jsonb_build_object('area', area, 'weeks', weeks) order by area), '[]'::jsonb) from (
      select area, jsonb_object_agg(week, files) as weeks from (
        select area, floor(extract(epoch from v_now - at) / 604800)::int as week, count(*) as files
        from works where at > v_now - interval '364 days' group by 1, 2) y group by 1) x),
    'people', (
      select coalesce(jsonb_agg(jsonb_build_object('name', p.name, 'area', x.area, 'done', x.done, 'before', x.before, 'time', x.time) order by x.area nulls first, p.name), '[]'::jsonb)
      from (
        select person, area, count(*) filter (where at >= v_from and at < v_end) as done, count(*) filter (where at >= v_before and at < v_before_end) as before,
          avg(time) filter (where at >= v_from and at < v_end) as time
        from (
          select w.person_id as person, w.area, w.at, w.time from works w
          union all
          -- The orders that somebody designed, when they left Diseño for good.
          select o.designer_id, null, max(v.left_at), extract(epoch from sum(v.left_at - v.entered_at)) / 86400
          from visits v join orders o on o.order_id = v.order_id where v.stage = 'in_Design' and v.left_at < v_end group by o.order_id, o.designer_id) y
        where at >= v_before group by 1, 2) x
      join public.profiles p on p.id = x.person where x.done + x.before > 0),
    'buyers', (
      select jsonb_object_agg(p.key, (select jsonb_build_object('total', count(distinct o.client), 'fresh', count(distinct o.client) filter (where f.at >= p.low))
        from orders o join firsts f on f.client = o.client where o.at >= p.low and o.at < p.high)) from periods p),
    'client_months', (
      select jsonb_agg(jsonb_build_object('month', m::date, 'total', x.total, 'fresh', x.fresh) order by m)
      from generate_series(v_month - interval '11 months', v_month, interval '1 month') m
      cross join lateral (select count(distinct o.client) as total, count(distinct o.client) filter (where f.at >= m) as fresh
        from orders o join firsts f on f.client = o.client where o.at >= m and o.at < m + interval '1 month') x),
    'year', (select jsonb_build_object('clients', count(*), 'orders', coalesce(sum(orders), 0), 'amount', coalesce(sum(amount), 0),
      'top', coalesce(jsonb_agg(jsonb_build_object('name', name, 'amount', amount, 'orders', orders) order by place) filter (where place <= 5), '[]'::jsonb),
      'first_3', jsonb_build_object('amount', coalesce(sum(amount) filter (where place <= 3), 0), 'orders', coalesce(sum(orders) filter (where place <= 3), 0)),
      'first_10', jsonb_build_object('amount', coalesce(sum(amount) filter (where place <= 10), 0), 'orders', coalesce(sum(orders) filter (where place <= 10), 0))) from ranked),
    'groups', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from (
      select key, count(*) as clients, sum(amount) as amount, sum(orders) as orders from grouped group by 1) x),
    'cohorts', (
      select jsonb_agg(jsonb_build_object('month', m::date, 'clients', x.clients, 'back_30', x.b30, 'back_60', x.b60, 'back_90', x.b90) order by m)
      from generate_series(v_month - interval '6 months', v_month - interval '1 month', interval '1 month') m
      cross join lateral (
        select count(*) as clients,
          case when m + interval '1 month 30 days' <= v_end then count(*) filter (where n.at <= f.at + interval '30 days') end as b30,
          case when m + interval '1 month 60 days' <= v_end then count(*) filter (where n.at <= f.at + interval '60 days') end as b60,
          case when m + interval '1 month 90 days' <= v_end then count(*) filter (where n.at <= f.at + interval '90 days') end as b90
        -- Their next order, at least a day after: two in the same visit are not coming back.
        from firsts f cross join lateral (select min(o.at) as at from orders o where o.client = f.client and o.at > f.at + interval '1 day') n
        where f.at >= m and f.at < m + interval '1 month') x)
  ) into v_result;
  return v_result;
end;
$$;

revoke all on function private.is_stage(text), private.to_day(text), private.keep_order_history(), private.keep_work_history() from public, anon, authenticated;
revoke all on function public.admin_set_business_costs(numeric, numeric, numeric, numeric, numeric), public.admin_business_analytics(date, date, date) from public, anon;
grant execute on function public.admin_set_business_costs(numeric, numeric, numeric, numeric, numeric), public.admin_business_analytics(date, date, date) to authenticated, service_role;

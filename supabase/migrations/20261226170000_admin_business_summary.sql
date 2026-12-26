-- Administración for the owner of the business (ADR 0012): the goal of each month and the numbers of Inicio, Clientes, Equipo and
-- Taller. Everything here is new and only Administración reads it; no function, table or trigger of the other sections changes.
-- Run it before publishing the code. The reverse step is supabase/rollback/20261226170000_admin_business_summary.sql.
--
-- Money comes from the invoices (ADR 0009), so it starts the day they are turned on: billed is what was sent to Caja and is not
-- void, on the day it was sent; collected is what Caja registered, on the day it was received. The days are the ones of Santo Domingo.

-- 1. The goal of each month --------------------------------------------------------------------------------------------------

create table public.business_goals (
  month date primary key check (month = date_trunc('month', month)::date),
  -- Empty when the goal was taken away.
  amount numeric(12, 2) check (amount > 0),
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.business_goals enable row level security;
revoke all on public.business_goals from public, anon, authenticated;

-- Without an amount, the month has no goal.
create function public.admin_set_business_goal(p_month date, p_amount numeric) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_month date := date_trunc('month', p_month)::date;
begin
  if (select public.current_profile_role()) is distinct from 'admin' then raise exception 'Solo Administración puede poner la meta.'; end if;
  if v_month is null then raise exception 'Falta el mes de la meta.'; end if;
  if p_amount <= 0 or p_amount > 9999999999 then raise exception 'Escribe una meta mayor que cero.'; end if;
  insert into public.business_goals(month, amount, updated_by) values (v_month, p_amount, auth.uid())
  on conflict (month) do update set amount = excluded.amount, updated_by = excluded.updated_by, updated_at = now();
end;
$$;

-- 2. What an invoice keeps of its order --------------------------------------------------------------------------------------
-- The cleanup deletes the orders closed more than three months ago and their invoices stay. Who sold it and what kind of work it
-- was are only in the order, so they are written in the invoice just before the order goes.

alter table public.order_invoices
  add column sold_by uuid references public.profiles(id) on delete set null,
  add column works text[];
comment on column public.order_invoices.sold_by is 'Who sold the order. Only when the cleanup deleted it; before, orders.seller_id.';
comment on column public.order_invoices.works is 'One value for each file of the order: its area, or dtf_textil and dtf_uv. Only when the cleanup deleted it.';

create function private.order_works(p_order_id uuid) returns text[]
language sql stable security definer set search_path = '' as $$
  select array_agg(case when f.production_area_code = 'dtf' and f.print_type is not null then 'dtf_' || f.print_type else f.production_area_code end)
  from public.order_production_files f
  where f.order_id = p_order_id and f.production_area_code is not null and f.design_asset_role is distinct from 'reference';
$$;

create function private.keep_order_facts_in_invoice() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.order_invoices set sold_by = coalesce(old.seller_id, old.created_by), works = private.order_works(old.id)
  where order_id = old.id;
  return old;
end;
$$;
-- After the ones that can refuse it, which go first by their name.
create trigger trg_z_keep_order_facts_in_invoice before delete on public.orders
  for each row execute function private.keep_order_facts_in_invoice();

revoke all on function private.order_works(uuid), private.keep_order_facts_in_invoice() from public, anon, authenticated;

-- 3. The numbers of Inicio ---------------------------------------------------------------------------------------------------

/* One object:
   today, since (the day of the first invoice, or null), month (the one asked for), days_to_collect (or null),
   months: the last six since then [{ month, billed, billed_to_date, sales, collected, goal, delivered, on_time, new_clients, clients }],
     where billed_to_date is what had been billed on the same day of that month, and delivered counts only the orders with a date,
   ages: what is owed today by the days since the invoice [{ from, amount, invoices }], oldest: { client_name, days },
   by_client, by_work, by_seller: where the month asked for came from [{ key, name, amount, before }], before: the month before it,
   gone: the clients with three orders or more and none in the last 45 days [{ id, name, phone, orders, days }],
   weeks: the orders created in each of the last twelve weeks [{ week, orders }]. */
create function public.admin_business_summary(p_month date default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_zone constant text := 'America/Santo_Domingo';
  v_today date := (now() at time zone v_zone)::date;
  v_this date := date_trunc('month', v_today)::date;
  v_since date;
  v_month date;
  v_first date;
  v_days integer;
  v_result jsonb;
begin
  if (select public.current_profile_role()) is distinct from 'admin' then raise exception 'Solo Administración puede ver estos números.'; end if;

  select min((sent_at at time zone v_zone)::date) into v_since
  from public.order_invoices where status in ('sent', 'partial', 'paid', 'credit');
  v_first := greatest(date_trunc('month', coalesce(v_since, v_today))::date, (v_this - interval '5 months')::date);
  v_month := greatest(v_first, least(v_this, date_trunc('month', coalesce(p_month, v_today))::date));
  v_days := least(90, v_today - v_since + 1);

  with billed as materialized (
    select i.id, i.client_id, i.client_name, i.total, i.balance, i.status, (i.sent_at at time zone v_zone)::date as day,
      date_trunc('month', i.sent_at at time zone v_zone)::date as month,
      case when o.id is null then i.sold_by else coalesce(o.seller_id, o.created_by) end as seller_id,
      case when o.id is null then i.works else private.order_works(o.id) end as works
    from public.order_invoices i left join public.orders o on o.id = i.order_id
    where i.status in ('sent', 'partial', 'paid', 'credit')
  ),
  -- The month asked for and the one before it.
  sales as (
    select b.*, (b.month = v_month) as is_now from billed b where b.month in (v_month, (v_month - interval '1 month')::date)
  ),
  by_client as (
    select coalesce(client_id::text, lower(client_name)) as key, max(client_name) as name,
      coalesce(sum(total) filter (where is_now), 0) as amount, coalesce(sum(total) filter (where not is_now), 0) as before
    from sales group by 1
  ),
  -- An invoice with files of several areas is shared among them.
  by_work as (
    select work as key, coalesce(sum(part) filter (where is_now), 0) as amount, coalesce(sum(part) filter (where not is_now), 0) as before
    from (select s.is_now, w.work, s.total / greatest(cardinality(s.works), 1) as part
      from sales s cross join lateral unnest(coalesce(s.works, array[null::text])) w(work)) shared
    group by 1
  ),
  by_seller as (
    select s.seller_id::text as key, max(p.name) as name,
      coalesce(sum(s.total) filter (where s.is_now), 0) as amount, coalesce(sum(s.total) filter (where not s.is_now), 0) as before
    from sales s left join public.profiles p on p.id = s.seller_id group by 1
  ),
  months as (
    select m::date as month from generate_series(v_first::timestamp, v_this::timestamp, interval '1 month') m
  ),
  owed as (
    select client_name, balance, v_today - day as days from billed where balance > 0
  ),
  -- Every purchase of each client: their orders, and the invoices of the ones that the cleanup deleted.
  purchases as (
    select client_id, created_at from public.orders where client_id is not null and status <> 'cancelled'
    union all
    select client_id, sent_at from public.order_invoices
    where client_id is not null and order_id is null and status in ('sent', 'partial', 'paid', 'credit')
  ),
  gone as (
    select c.id, c.name, c.phone, count(*) as orders, v_today - (max(p.created_at) at time zone v_zone)::date as days
    from purchases p join public.clients c on c.id = p.client_id and c.deleted_at is null
    group by c.id having count(*) >= 3 and v_today - (max(p.created_at) at time zone v_zone)::date > 45
  )
  select jsonb_build_object(
    'today', v_today, 'since', v_since, 'month', v_month,
    -- What is owed against what is billed in a day, over the last three months. With less than a month there is nothing to say.
    'days_to_collect', case when v_days >= 30 then (
      select round((select coalesce(sum(balance), 0) from owed) * v_days / nullif(sum(total), 0)) from billed where day > v_today - 90) end,
    'months', (
      select jsonb_agg(jsonb_build_object('month', m.month, 'goal', g.amount,
        'billed', s.billed, 'billed_to_date', s.billed_to_date, 'sales', s.sales, 'collected', p.collected,
        'delivered', d.delivered, 'on_time', d.on_time, 'clients', s.clients, 'new_clients', s.new_clients) order by m.month)
      from months m
      left join public.business_goals g on g.month = m.month
      cross join lateral (
        select coalesce(sum(b.total), 0) as billed, count(*) as sales,
          coalesce(sum(b.total) filter (where extract(day from b.day) <= extract(day from v_today)), 0) as billed_to_date,
          count(distinct b.client_id) as clients,
          count(distinct b.client_id) filter (where date_trunc('month', c.created_at at time zone v_zone)::date = m.month) as new_clients
        from billed b left join public.clients c on c.id = b.client_id where b.month = m.month
      ) s
      cross join lateral (
        select coalesce(sum(y.amount), 0) as collected
        from public.order_invoice_payments y join public.order_invoices i on i.id = y.invoice_id and i.status <> 'void'
        where date_trunc('month', y.received_at at time zone v_zone)::date = m.month
      ) p
      cross join lateral (
        select count(*) as delivered, count(*) filter (where (o.delivered_at at time zone v_zone)::date <= left(o.delivery_date, 10)::date) as on_time
        from public.orders o
        where o.status = 'in_Delivered' and o.delivery_date ~ '^\d{4}-\d{2}-\d{2}'
          and date_trunc('month', o.delivered_at at time zone v_zone)::date = m.month
      ) d),
    'ages', (
      select jsonb_agg(jsonb_build_object('from', a.low, 'amount', x.amount, 'invoices', x.invoices) order by a.low)
      from (values (0, 30), (31, 60), (61, 90), (91, null)) a(low, high)
      cross join lateral (select coalesce(sum(balance), 0) as amount, count(*) as invoices from owed
        where days >= a.low and (a.high is null or days <= a.high)) x),
    'oldest', (select jsonb_build_object('client_name', client_name, 'days', days) from owed order by days desc, balance desc limit 1),
    'by_client', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from (select * from by_client where amount > 0 order by amount desc, name limit 5) x),
    'by_work', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from (select * from by_work where amount > 0 order by amount desc) x),
    'by_seller', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from (select * from by_seller where amount > 0 order by amount desc, name limit 5) x),
    'gone', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from (select * from gone order by orders desc, days) x),
    'weeks', (
      select jsonb_agg(jsonb_build_object('week', w::date, 'orders', (select count(*) from public.orders o
        where o.created_at >= (w at time zone v_zone) and o.created_at < ((w + interval '7 days') at time zone v_zone))) order by w)
      from generate_series(date_trunc('week', v_today::timestamp) - interval '11 weeks', date_trunc('week', v_today::timestamp), interval '7 days') w)
  ) into v_result;
  return v_result;
end;
$$;

-- 4. Clientes, Equipo and Taller ---------------------------------------------------------------------------------------------

-- Every client with what they bought in the last six months, what they owe and their last order. `credits`: orders on credit from
-- before the invoices, which have no amount.
create function public.admin_list_client_accounts() returns table (
  id uuid, name text, phone text, email text, address text, notes text, created_at timestamptz, updated_at timestamptz, deleted_at timestamptz,
  bought numeric, owed numeric, credits bigint, orders bigint, last_order_at timestamptz
) language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_from timestamptz := (date_trunc('month', now() at time zone 'America/Santo_Domingo') - interval '5 months') at time zone 'America/Santo_Domingo';
begin
  if (select public.current_profile_role()) is distinct from 'admin' then raise exception 'Solo Administración puede ver estas cuentas.'; end if;
  return query
  select c.id, c.name, c.phone, c.email, c.address, c.notes, c.created_at, c.updated_at, c.deleted_at,
    coalesce(i.bought, 0), coalesce(i.owed, 0), coalesce(r.credits, 0), coalesce(o.orders, 0) + coalesce(i.orphans, 0),
    greatest(o.last_at, i.last_at)
  from public.clients c
  left join (
    select client_id, sum(total) filter (where sent_at >= v_from) as bought, sum(balance) as owed,
      count(*) filter (where order_id is null) as orphans, max(sent_at) filter (where order_id is null) as last_at
    from public.order_invoices where status in ('sent', 'partial', 'paid', 'credit') group by client_id
  ) i on i.client_id = c.id
  left join (
    select client_id, count(*) as orders, max(created_at) as last_at from public.orders where status <> 'cancelled' group by client_id
  ) o on o.client_id = c.id
  left join (
    select a.client_id, count(*) as credits from public.accounts_receivable a
    where a.status = 'open' and not exists (
      select 1 from public.order_invoices x where x.order_id = a.order_id and x.status in ('sent', 'partial', 'paid', 'credit'))
    group by a.client_id
  ) r on r.client_id = c.id
  order by coalesce(i.bought, 0) desc, greatest(o.last_at, i.last_at) desc nulls last, c.name;
end;
$$;

-- What each person did in this month and the two before: what they sold, the orders they designed, authorized in Caja or
-- delivered, and the files they printed. Before that the cleanup may have deleted orders, so it would not be right.
create function public.admin_list_team_work() returns table (person_id uuid, kind text, month date, value numeric)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_zone constant text := 'America/Santo_Domingo';
  v_from timestamptz := (date_trunc('month', now() at time zone v_zone) - interval '2 months') at time zone v_zone;
begin
  if (select public.current_profile_role()) is distinct from 'admin' then raise exception 'Solo Administración puede ver el trabajo del equipo.'; end if;
  return query
  select w.person, w.kind, date_trunc('month', w.at at time zone v_zone)::date, case when w.kind = 'sold' then sum(w.amount) else count(distinct w.item)::numeric end
  from (
    select case when o.id is null then i.sold_by else coalesce(o.seller_id, o.created_by) end as person, 'sold' as kind, i.sent_at as at, i.total as amount, i.id as item
    from public.order_invoices i left join public.orders o on o.id = i.order_id
    where i.status in ('sent', 'partial', 'paid', 'credit') and i.sent_at >= v_from
    union all
    select f.uploaded_by, 'designed', f.created_at, 0, f.order_id from public.order_files f
    where f.category = 'design' and f.status = 'uploaded' and f.deleted_at is null and f.created_at >= v_from
    union all
    select o.production_authorized_by, 'charged', o.production_authorized_at, 0, o.id from public.orders o where o.production_authorized_at >= v_from
    union all
    select f.assigned_to, 'printed', coalesce(f.in_termination_at, f.completed_at), 0, f.id from public.order_production_files f
    where coalesce(f.in_termination_at, f.completed_at) >= v_from
    union all
    select d.confirmed_by, 'delivered', d.confirmed_at, 0, d.order_id from public.delivery_confirmations d where d.confirmed_at >= v_from
  ) w
  where w.person is not null
  group by 1, 2, 3;
end;
$$;

-- In how many orders of this month each material and each finish was used.
create function public.admin_list_workshop_use() returns table (kind text, name text, orders bigint)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_from timestamptz := date_trunc('month', now() at time zone 'America/Santo_Domingo') at time zone 'America/Santo_Domingo';
begin
  if (select public.current_profile_role()) is distinct from 'admin' then raise exception 'Solo Administración puede ver el uso del taller.'; end if;
  return query
  select 'material', m.material, count(distinct f.order_id)
  from public.order_production_files f cross join lateral unnest(f.material_names) m(material)
  where f.created_at >= v_from group by 2
  union all
  select 'termination', f.termination_name, count(distinct f.order_id)
  from public.order_production_files f
  where f.created_at >= v_from and nullif(btrim(f.termination_name), '') is not null group by 2;
end;
$$;

revoke all on function public.admin_set_business_goal(date, numeric), public.admin_business_summary(date),
  public.admin_list_client_accounts(), public.admin_list_team_work(), public.admin_list_workshop_use() from public, anon;
grant execute on function public.admin_set_business_goal(date, numeric), public.admin_business_summary(date),
  public.admin_list_client_accounts(), public.admin_list_team_work(), public.admin_list_workshop_use() to authenticated, service_role;

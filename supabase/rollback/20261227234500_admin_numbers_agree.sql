-- Inicio counts again as before supabase/migrations/20261227234500_admin_numbers_agree.sql. Publish the code of before first.

/* One object:
   today, since (the day of the first invoice, or null), month (the one asked for), days_to_collect (or null),
   months: the last six since then [{ month, billed, billed_to_date, sales, collected, goal, delivered, on_time, new_clients, clients }],
     where billed_to_date is what had been billed on the same day of that month, and delivered counts only the orders with a date,
   ages: what is owed today by the days since the invoice [{ from, amount, invoices }], oldest: { client_name, days },
   by_client, by_work, by_seller: where the month asked for came from [{ key, name, amount, before }], before: the month before it,
   gone: the clients with three orders or more and none in the last 45 days [{ id, name, phone, orders, days }],
   weeks: the orders created in each of the last twelve weeks [{ week, orders }]. */
create or replace function public.admin_business_summary(p_month date default null) returns jsonb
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

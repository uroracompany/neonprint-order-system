-- The sections of Administración say the same (ADR 0021): Inicio, Clientes, Analítica and Equipo add up the same data, each one with its own
-- function, and here they are compared with each other over whatever the database has. It only reads, inside a transaction that ends with a
-- rollback. Run it in staging or in a local copy after changing any of them. Ends with "admin numbers agree: all checks passed".
begin;

create function pg_temp.same(p_name text, p_one numeric, p_other numeric) returns void language plpgsql as $$
begin if p_one is distinct from p_other then raise exception 'FAILED: % (% and %)', p_name, p_one, p_other; end if; end $$;

do $$
declare
  v_today date := (now() at time zone 'America/Santo_Domingo')::date;
  v_this date := date_trunc('month', v_today)::date;
  v_next date := (v_this + interval '1 month')::date;
  v_last date := (v_this - interval '1 month')::date;
  v_week date := date_trunc('week', v_today)::date;
  h jsonb; m jsonb; l jsonb; a jsonb; w jsonb; t jsonb;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', (select id from public.profiles where role = 'admin' and deleted_at is null limit 1), 'role', 'authenticated')::text, true);
  h := public.admin_business_summary();
  a := public.admin_business_analytics(v_this, v_next, v_last);
  w := public.admin_business_analytics(v_week, v_week + 7, v_week - 7);
  t := public.admin_team_productivity(v_this, v_next, v_last);
  m := h->'months'->-1;
  l := h->'months'->-2;

  -- The days of Analítica: [day, orders, invoices, billed, collected].
  perform pg_temp.same('invoices of the month', (m->>'sales')::numeric, (select coalesce(sum((d->>2)::numeric), 0) from jsonb_array_elements(a->'days') d where (d->>0)::date >= v_this));
  perform pg_temp.same('billed in the month', (m->>'billed')::numeric, (select coalesce(sum((d->>3)::numeric), 0) from jsonb_array_elements(a->'days') d where (d->>0)::date >= v_this));
  perform pg_temp.same('collected in the month', (m->>'collected')::numeric, (select coalesce(sum((d->>4)::numeric), 0) from jsonb_array_elements(a->'days') d where (d->>0)::date >= v_this));
  perform pg_temp.same('orders of the week', (h->'weeks'->-1->>'orders')::numeric, (select coalesce(sum((d->>1)::numeric), 0) from jsonb_array_elements(w->'days') d where (d->>0)::date >= v_week));
  perform pg_temp.same('delivered with a date', (m->>'delivered')::numeric, (a->'work'->'now'->>'dated')::numeric);
  perform pg_temp.same('delivered on time', (m->>'on_time')::numeric, (a->'work'->'now'->>'on_time')::numeric);
  if l is not null then
    perform pg_temp.same('on time until this day of the month before', (l->>'on_time_to_date')::numeric, (a->'work'->'before'->>'on_time')::numeric);
  end if;

  perform pg_temp.same('what is owed', (select sum((x->>'amount')::numeric) from jsonb_array_elements(h->'ages') x), (select coalesce(sum(owed), 0) from public.admin_list_client_accounts())
    + (select coalesce(sum(balance), 0) from public.order_invoices where client_id is null and status in ('sent', 'partial', 'paid', 'credit')));
  perform pg_temp.same('credits without an amount', (h->>'credits')::numeric, (select coalesce(sum(credits), 0) from public.admin_list_client_accounts()));

  perform pg_temp.same('sold by the team', (m->>'billed')::numeric, (select coalesce(sum((p->'now'->>'amount')::numeric), 0) from jsonb_array_elements(t->'people') p where p->>'department' = 'sales')
    + (select coalesce(sum(i.total), 0) from public.order_invoices i left join public.orders o on o.id = i.order_id where i.status in ('sent', 'partial', 'paid', 'credit')
      and i.sent_at >= v_this::timestamp at time zone 'America/Santo_Domingo' and case when o.id is null then i.sold_by else coalesce(o.seller_id, o.created_by) end is null));
  -- Every order that somebody has to move waits for a department; what is in the machines is counted by file.
  perform pg_temp.same('orders that wait', (select coalesce(sum(x.value::numeric), 0) from jsonb_each_text(t->'waiting') x where x.key <> 'production'),
    (select count(*) from public.orders where status in ('Pending', 'in_Design', 'in_Quote', 'in_Completed')));
  raise notice 'admin numbers agree: all checks passed';
end $$;
rollback;

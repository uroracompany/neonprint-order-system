-- Two counts of Administración that did not say the same as the rest. "Diseñó" counted the orders with a design file, also the ones
-- that were still in Diseño, and Analítica the ones that left it. And a material written with other capitals counted apart, so the
-- shop saw only a part of its use. Nothing is deleted. Run it before publishing the code.
-- The reverse step is supabase/rollback/20261227180000_team_and_shop_counts.sql.

create or replace function public.admin_list_team_work() returns table (person_id uuid, kind text, month date, value numeric)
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
    -- An order is designed when it leaves Diseño for good, the same as in Analítica.
    select h.designer_id, 'designed', max(s.left_at), 0, h.order_id
    from private.order_history h join private.order_history_stages s on s.order_id = h.order_id and s.stage = 'in_Design'
    where h.cancelled_at is null group by h.order_id having bool_and(s.left_at is not null) and max(s.left_at) >= v_from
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

-- In how many orders of this month each material and each finish was used. "Vinil" and "vinil" are the same one.
create or replace function public.admin_list_workshop_use() returns table (kind text, name text, orders bigint)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_from timestamptz := date_trunc('month', now() at time zone 'America/Santo_Domingo') at time zone 'America/Santo_Domingo';
begin
  if (select public.current_profile_role()) is distinct from 'admin' then raise exception 'Solo Administración puede ver el uso del taller.'; end if;
  return query
  select 'material', min(btrim(m.material)), count(distinct f.order_id)
  from public.order_production_files f cross join lateral unnest(f.material_names) m(material)
  where f.created_at >= v_from and nullif(btrim(m.material), '') is not null group by lower(btrim(m.material))
  union all
  select 'termination', min(btrim(f.termination_name)), count(distinct f.order_id)
  from public.order_production_files f
  where f.created_at >= v_from and nullif(btrim(f.termination_name), '') is not null group by lower(btrim(f.termination_name));
end;
$$;

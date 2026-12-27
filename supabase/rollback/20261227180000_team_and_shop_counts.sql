-- Reverse of supabase/migrations/20261227180000_team_and_shop_counts.sql: the two counts as they were.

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
create or replace function public.admin_list_workshop_use() returns table (kind text, name text, orders bigint)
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

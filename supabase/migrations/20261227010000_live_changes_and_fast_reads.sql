-- ADR 0016: the live changes reach everybody they concern, and reading the orders costs the same with 15 as with 1.500.
-- Before the code. What people can see does not change.

-- 1. Who is told that an order changed: also Semi-administración, that follows all of them ------------------------------------
create or replace function public.order_realtime_recipient_ids(p_old public.orders, p_new public.orders) returns uuid[]
language sql stable security definer set search_path = '' as $$
  with order_versions as (
    select p_old as order_row where (p_old).id is not null
    union all select p_new as order_row where (p_new).id is not null
  ), candidate_recipients as (
    select unnest(public.get_admin_user_ids()) as recipient_id
    union all
    select person.id from public.profiles person where person.role = 'semi_admin'
    union all
    select unnest(array[(order_row).created_by, (order_row).seller_id, (order_row).designer_id, (order_row).quote_id, (order_row).production_id, (order_row).delivery_id]) from order_versions
    union all select unnest(public.admin_order_edit_production_recipients(order_row)) from order_versions
    union all
    select person.id from order_versions
    join public.order_production_files file on file.order_id = (order_row).id
    join public.production_areas area on area.code = file.production_area_code and area.is_active and area.leader_id is not null
    join public.profiles person on person.role = area.producer_role
    where (order_row).status in ('in_Production', 'in_Termination', 'in_Completed', 'in_Delivered')
  )
  select coalesce(array_agg(distinct candidate.recipient_id), array[]::uuid[])
  from candidate_recipients candidate join public.profiles profile on profile.id = candidate.recipient_id
  where candidate.recipient_id is not null and coalesce(profile.employment_status, true) and profile.deleted_at is null;
$$;

-- 2. A file of an order changed: also the ones that are not of Producción, and whoever no longer has it -----------------------
create or replace function public.broadcast_production_file_realtime_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_order_id uuid := case when tg_op = 'DELETE' then old.order_id else new.order_id end;
  v_order public.orders;
  v_recipients uuid[];
  v_recipient uuid;
begin
  select o.* into v_order from public.orders o where o.id = v_order_id;
  if v_order.id is null then return null; end if;

  v_recipients := public.order_realtime_recipient_ids(v_order, v_order);
  if tg_table_name = 'order_production_files' and tg_op <> 'INSERT' then
    if old.assigned_to is not null and not old.assigned_to = any(v_recipients) then
      v_recipients := v_recipients || old.assigned_to;
    end if;
  end if;

  foreach v_recipient in array v_recipients loop
    begin
      perform realtime.send(
        jsonb_build_object('order_id', v_order_id, 'operation', 'UPDATE', 'changed_at', clock_timestamp()),
        'order_changed', 'orders:user:' || v_recipient::text, true
      );
    exception when others then
      raise warning 'Could not broadcast a file change of order % to user %: %', v_order_id, v_recipient, sqlerrm;
    end;
  end loop;
  return null;
end;
$$;

create trigger trg_broadcast_order_file_realtime_change after insert or delete or update of status, deleted_at, category, object_key
  on public.order_files for each row execute function public.broadcast_production_file_realtime_change();

-- 3. The orders that somebody of Producción can see, found once for each reading and not once for each order ------------------
create index idx_order_production_files_assigned_to on public.order_production_files(assigned_to) where assigned_to is not null;

create function public.my_production_orders() returns setof uuid
language sql stable security definer set search_path = '' as $$
  with me as (
    select person.id, area.code from public.profiles person
    join public.production_areas area on area.producer_role = person.role and area.is_active
    where person.id = (select auth.uid()) and person.deleted_at is null and coalesce(person.employment_status, true)
  )
  select file.order_id from me join public.order_production_files file on file.assigned_to = me.id and file.production_area_code = me.code
  -- The room sees the orders of its area once they are in Producción.
  union
  select file.order_id from public.order_production_files file join public.orders room_order on room_order.id = file.order_id
  where file.production_area_code = (select public.my_production_room())
    and room_order.status in ('in_Production', 'in_Termination', 'in_Completed', 'in_Delivered')
  -- What Entrega sent back to them.
  union
  select handoff.order_id from me
  join public.delivery_rework_event_items item on item.recipient_id = me.id and item.production_area_code = me.code and item.cancelled_at is null
  join public.delivery_rework_handoffs handoff on handoff.event_id = item.event_id and handoff.returned_to_delivery_at is null and handoff.cancelled_at is null;
$$;
revoke all on function public.my_production_orders() from public, anon;
grant execute on function public.my_production_orders() to authenticated;

create or replace function public.producer_can_access_order(p_order_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(p_order_id in (select public.my_production_orders()), false);
$$;

-- 4. The rules to read say the same, but who is asking is found once for each reading ------------------------------------------
do $$
declare
  v_policy record;
  v_rule text;
begin
  for v_policy in select tablename, policyname, qual from pg_policies where schemaname = 'public' and cmd = 'SELECT' loop
    v_rule := regexp_replace(v_policy.qual, '(?<!SELECT )(auth\.uid|(?:public\.)?current_profile_\w+)\(\)', '(select \1())', 'g');
    v_rule := regexp_replace(v_rule, '(?:public\.)?producer_can_access_order\((o\.id|id|order_id)\)', '(\1 in (select public.my_production_orders()))', 'g');
    if v_rule <> v_policy.qual then
      execute format('alter policy %I on public.%I using (%s)', v_policy.policyname, v_policy.tablename, v_rule);
    end if;
  end loop;
end;
$$;

notify pgrst, 'reload schema';

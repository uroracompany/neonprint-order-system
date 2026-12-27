-- Reverse of supabase/migrations/20261227010000_live_changes_and_fast_reads.sql.
-- Publish first the code from before it: the new screens have no other notice of a change than these messages. The rules to read
-- (part 4) mean the same as before, so they stay as they are, and so do the functions they use.
begin;

drop trigger trg_broadcast_order_file_realtime_change on public.order_files;

CREATE OR REPLACE FUNCTION public.order_realtime_recipient_ids(p_old orders, p_new orders)
 RETURNS uuid[]
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with order_versions as (
    select p_old as order_row where (p_old).id is not null
    union all select p_new as order_row where (p_new).id is not null
  ), candidate_recipients as (
    select unnest(public.get_admin_user_ids()) as recipient_id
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
$function$
;

CREATE OR REPLACE FUNCTION public.broadcast_production_file_realtime_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_order_id uuid := case when tg_op = 'DELETE' then old.order_id else new.order_id end;
  v_order public.orders;
  v_recipient uuid;
  v_changed_at timestamptz := clock_timestamp();
begin
  select o.* into v_order from public.orders o where o.id = v_order_id;

  if v_order.id is not null then
    foreach v_recipient in array public.order_realtime_recipient_ids(v_order, v_order)
    loop
      begin
        perform realtime.send(
          jsonb_build_object(
            'order_id', v_order_id,
            'operation', 'UPDATE',
            'changed_at', v_changed_at
          ),
          'order_changed',
          'orders:user:' || v_recipient::text,
          true
        );
      exception
        when others then
          raise warning 'Could not broadcast production file change of order % to user %: %', v_order_id, v_recipient, sqlerrm;
      end;
    end loop;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$function$
;

commit;

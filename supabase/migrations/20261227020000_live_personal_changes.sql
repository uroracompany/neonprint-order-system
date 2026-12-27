-- ADR 0016: notifications, reviews, assignments, returns and the own profile are told in the private channel of each person, the
-- one of the orders. Before, the database checked every change against every open window (postgres_changes). Before the code.

-- The row goes only to its owner, and only where the screen shows it as it comes; the rest is read again.
create function public.broadcast_personal_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_row jsonb := to_jsonb(new);
  v_payload jsonb;
  v_person uuid;
begin
  v_payload := jsonb_build_object('table', tg_table_name, 'operation', tg_op, 'order_id', v_row -> 'order_id')
    || case when tg_table_name in ('notifications', 'profiles') then jsonb_build_object('row', v_row) else '{}'::jsonb end;

  for v_person in
    select distinct person.id::uuid from (values
      (v_row ->> 'user_id'), (v_row ->> 'cashier_id'), (v_row ->> 'recipient_id'),
      (case when tg_table_name = 'profiles' then v_row ->> 'id' end)
    ) as person(id) where person.id is not null
  loop
    begin
      perform realtime.send(v_payload, 'row_changed', 'orders:user:' || v_person::text, true);
    exception when others then
      raise warning 'Could not broadcast a change of % to user %: %', tg_table_name, v_person, sqlerrm;
    end;
  end loop;
  return null;
end;
$$;
revoke all on function public.broadcast_personal_change() from public, anon, authenticated;

create trigger trg_broadcast_personal_change after insert or update on public.notifications
  for each row execute function public.broadcast_personal_change();
create trigger trg_broadcast_personal_change after insert or update on public.order_event_reviews
  for each row execute function public.broadcast_personal_change();
create trigger trg_broadcast_personal_change after insert or update on public.order_assignment_receipts
  for each row execute function public.broadcast_personal_change();
create trigger trg_broadcast_personal_change after insert or update on public.order_return_handoffs
  for each row execute function public.broadcast_personal_change();
create trigger trg_broadcast_personal_change after update on public.profiles
  for each row when (old.* is distinct from new.*) execute function public.broadcast_personal_change();

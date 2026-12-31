-- Behaviour of the close of Ventas (ADR 0022) and of its way back, against a local copy with all the migrations BEFORE
-- 20261231170000_close_sales.sql. It runs that migration inside a transaction and ends with a rollback: nothing is saved. With psql:
-- it needs the files next to it. Ends with "close sales: all checks passed".
begin;

create function pg_temp.ok(p_name text, p_value boolean) returns void language plpgsql as $$
begin if p_value is not true then raise exception 'FAILED: %', p_name; end if; end $$;
create function pg_temp.person(p_role text, p_place integer default 0) returns uuid language sql as $$
  select p.id from public.profiles p where p.role = p_role and coalesce(p.employment_status, true) and p.deleted_at is null
  order by p.id offset p_place limit 1 $$;
create temp table cases(name text primary key, id uuid, attendant uuid);
create temp table before_closing as select o.id, to_jsonb(o) - array['updated_at', 'updated_by'] as row from public.orders o;

-- The orders are put as they would already be: what each trigger does when an order arrives there is not what this checks.
set local session_replication_role = replica;
create function pg_temp.new_order(p_name text, p_attendant uuid, p_status text, p_kind text, p_designer uuid default null) returns void language plpgsql as $$
declare v_id uuid;
begin
  insert into public.orders(client_id, client_name, client_contact, material, status, payment_status, order_type, order_design_type,
    invoice_assignment_mode, seller_id, created_by, designer_id, description)
  select c.id, c.name, c.phone, '', p_status, 'Pending_Payment', 'orden normal', p_kind, 'cashier', p_attendant, p_attendant, p_designer, p_name
  from public.clients c where c.deleted_at is null limit 1 returning id into v_id;
  insert into cases values (p_name, v_id, p_attendant);
end $$;
do $$
declare
  seller uuid := pg_temp.person('seller'); semi uuid := pg_temp.person('semi_admin'); admin uuid := pg_temp.person('admin');
begin
  perform pg_temp.new_order('waiting', seller, 'Pending', 'INTERNAL_DESING');
  perform pg_temp.new_order('came back', seller, 'Pending', 'INTERNAL_DESING', pg_temp.person('designer', 1));
  perform pg_temp.new_order('blocked', seller, 'Pending', 'INTERNAL_DESING');
  perform pg_temp.new_order('own design in Caja', seller, 'in_Quote', 'EXTERNAL_DESING');
  perform pg_temp.new_order('in Diseño', seller, 'in_Design', 'INTERNAL_DESING', pg_temp.person('designer'));
  perform pg_temp.new_order('delivered', seller, 'in_Delivered', 'EXTERNAL_DESING');
  perform pg_temp.new_order('of Semi', semi, 'Pending', 'INTERNAL_DESING');
  update public.orders set operational_status = 'blocked', blocked_at = now(), blocked_by = admin, blocked_owner_id = admin,
    blocked_reason_detail = 'Falta el material', blocked_expected_resolution_at = now() where id = (select id from cases where name = 'blocked');
  insert into public.order_invoices(order_id, client_id, client_name, status, owner_id, number, total)
  select o.id, o.client_id, o.client_name, 'sent', o.seller_id, 900001, 500 from public.orders o join cases c on c.id = o.id where c.name = 'own design in Caja';
  insert into before_closing select o.id, to_jsonb(o) - array['updated_at', 'updated_by'] from public.orders o join cases c on c.id = o.id;
end $$;
set local session_replication_role = origin;

\ir ../migrations/20261231170000_close_sales.sql

create function pg_temp.of_case(p_name text) returns public.orders language sql as $$
  select o from public.orders o join cases c on c.id = o.id where c.name = p_name $$;
do $$
declare
  seller uuid := (select attendant from cases where name = 'waiting'); second uuid := pg_temp.person('designer', 1); o public.orders; i public.order_invoices;
begin
  perform pg_temp.ok('nobody is left in Ventas', not exists (select 1 from public.profiles where role = 'seller'));
  perform pg_temp.ok('same account, now in Control', (select role from public.profiles where id = seller) = 'billing');
  o := pg_temp.of_case('waiting');
  perform pg_temp.ok('what waited goes to a designer', o.status = 'in_Design' and (select role from public.profiles where id = o.designer_id) = 'designer');
  perform pg_temp.ok('who sold it stays', o.seller_id = seller and o.created_by = seller);
  perform pg_temp.ok('the designer hears of it', exists (select 1 from public.notifications n where n.user_id = o.designer_id and n.order_id = o.id));
  perform pg_temp.ok('who designed it goes on', (pg_temp.of_case('came back')).designer_id = second);
  o := pg_temp.of_case('blocked');
  perform pg_temp.ok('a blocked one goes too, still blocked', o.status = 'in_Design' and o.designer_id is not null and o.operational_status = 'blocked');
  o := pg_temp.of_case('own design in Caja');
  select * into i from public.order_invoices where order_id = o.id;
  perform pg_temp.ok('in Caja stays in Caja, with a designer', o.status = 'in_Quote' and o.designer_id is not null and i.owner_id = o.designer_id and i.status = 'sent');
  perform pg_temp.ok('the rest is not touched', not exists (
    select 1 from before_closing b join public.orders w on w.id = b.id join cases c on c.id = b.id
    where c.name in ('in Diseño', 'delivered', 'of Semi') and to_jsonb(w) - array['updated_at', 'updated_by'] <> b.row));
end $$;

\ir ../rollback/20261231170000_close_sales.sql

do $$ begin
  perform pg_temp.ok('back: the roles', (select role from public.profiles where id = (select attendant from cases where name = 'waiting')) = 'seller');
  perform pg_temp.ok('back: the orders', not exists (
    select 1 from before_closing b join public.orders w on w.id = b.id
    where (w.status, w.designer_id, w.seller_id) is distinct from (b.row->>'status', (b.row->>'designer_id')::uuid, (b.row->>'seller_id')::uuid)));
  perform pg_temp.ok('back: the invoice', (select i.owner_id from public.order_invoices i join cases c on c.id = i.order_id) = (select attendant from cases where name = 'waiting'));
end $$;

rollback;
\echo 'close sales: all checks passed'

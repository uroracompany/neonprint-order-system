-- Invoices of an order (ADR 0009): the designer creates the invoice, Caja collects it and that authorizes Producción.
--
-- Part 1 of 3: the tables and who reads them. Everything in the three parts is NEW: no function, trigger or table of the
-- current flow is changed. The switch of
-- invoice_flow_changes starts off (no rows), so applying this migration changes nothing for the users.
-- The reverse step is supabase/rollback/20261225190000_order_invoices.sql.

-- ---------------------------------------------------------------------------------------------------------------------
-- The switch "Trabajar con facturas". Append only: the last row is the current state and the rest is its history.
-- ---------------------------------------------------------------------------------------------------------------------
create table public.invoice_flow_changes (
  id bigint generated always as identity primary key,
  enabled boolean not null,
  changed_by uuid references public.profiles(id) on delete set null,
  changed_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------------------------------------------------
create table public.order_invoices (
  id uuid primary key default gen_random_uuid(),
  -- The purge of old orders keeps their invoices.
  order_id uuid references public.orders(id) on delete set null,
  -- A draft has no number yet: Caja gets numbers without gaps.
  number integer unique check (number > 0),
  code text generated always as ('F-' || number::text) stored,
  status text not null default 'draft' check (status in ('draft', 'sent', 'partial', 'paid', 'credit', 'returned', 'void')),
  version integer not null default 1,
  -- Whoever has the order when the invoice is written, and who gets it back.
  owner_id uuid references public.profiles(id) on delete set null,
  client_id uuid references public.clients(id) on delete set null,
  client_name text not null default '',
  client_phone text,
  discount numeric(12, 2) not null default 0 check (discount >= 0),
  total numeric(12, 2) not null default 0 check (total >= 0),
  paid numeric(12, 2) not null default 0 check (paid >= 0),
  balance numeric(12, 2) generated always as (total - paid) stored check (balance >= 0),
  -- What was agreed with the client; Caja decides in the end.
  payment_plan text not null default 'full' check (payment_plan in ('full', 'partial', 'credit')),
  planned_amount numeric(12, 2) check (planned_amount >= 0),
  client_location text not null default 'shop' check (client_location in ('shop', 'whatsapp')),
  note text check (char_length(note) <= 1000),
  receipt_file_id uuid references public.order_files(id) on delete set null,
  fiscal_number text check (char_length(fiscal_number) <= 40),
  -- The code the order had before this invoice, to give it back if the invoice is voided.
  previous_order_code text not null default '',
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  sent_by uuid references public.profiles(id) on delete set null,
  sent_at timestamptz,
  authorized_by uuid references public.profiles(id) on delete set null,
  authorized_at timestamptz,
  returned_by uuid references public.profiles(id) on delete set null,
  returned_at timestamptz,
  return_reason text,
  voided_by uuid references public.profiles(id) on delete set null,
  voided_at timestamptz,
  void_reason text,
  check (status in ('draft', 'returned', 'void') or (number is not null and total > 0))
);

create table public.order_invoice_items (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.order_invoices(id) on delete cascade,
  position integer not null,
  description text not null default '' check (char_length(description) <= 300),
  quantity numeric(10, 2) not null default 1 check (quantity >= 0),
  unit_price numeric(12, 2) not null default 0 check (unit_price >= 0),
  amount numeric(12, 2) generated always as (round(quantity * unit_price, 2)) stored,
  unique (invoice_id, position)
);

create table public.order_invoice_payments (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.order_invoices(id) on delete cascade,
  amount numeric(12, 2) not null check (amount > 0),
  -- 'other': registered outside the invoice (Créditos, or a payment completed from the order).
  method text not null check (method in ('cash', 'card', 'transfer', 'other')),
  reference text check (char_length(reference) <= 120),
  received_by uuid references public.profiles(id) on delete set null,
  received_at timestamptz not null default now()
);

-- One active invoice for each order.
create unique index order_invoices_one_active_idx on public.order_invoices(order_id) where status <> 'void';
create index order_invoices_order_idx on public.order_invoices(order_id);
create index order_invoices_status_idx on public.order_invoices(status, sent_at desc);
create index order_invoices_client_idx on public.order_invoices(client_id);
create index order_invoices_receipt_idx on public.order_invoices(receipt_file_id) where receipt_file_id is not null;
create index order_invoice_payments_invoice_idx on public.order_invoice_payments(invoice_id);
create index order_invoice_payments_received_idx on public.order_invoice_payments(received_at desc);

-- ---------------------------------------------------------------------------------------------------------------------
-- Who reads. Nobody writes the tables: only the functions below do.
-- Producción and Entrega have no policy, so they never read an amount.
-- ---------------------------------------------------------------------------------------------------------------------
alter table public.invoice_flow_changes enable row level security;
alter table public.order_invoices enable row level security;
alter table public.order_invoice_items enable row level security;
alter table public.order_invoice_payments enable row level security;

revoke all on public.invoice_flow_changes, public.order_invoices, public.order_invoice_items, public.order_invoice_payments
  from public, anon, authenticated;
grant select on public.invoice_flow_changes, public.order_invoices, public.order_invoice_items, public.order_invoice_payments
  to authenticated;
-- The server of files asks whether an order has an invoice in Caja.
grant select on public.order_invoices to service_role;

create policy invoice_flow_changes_select_admin on public.invoice_flow_changes for select to authenticated
  using ((select public.current_profile_is_admin()));

create policy order_invoices_select on public.order_invoices for select to authenticated
  using (
    (select public.current_profile_role()) in ('admin', 'semi_admin')
    or ((select public.current_profile_role()) = 'quote' and status <> 'draft')
    or (
      (select public.current_profile_role()) in ('designer', 'seller')
      and exists (
        select 1 from public.orders o
        where o.id = order_invoices.order_id
          and (select auth.uid()) in (o.created_by, o.seller_id, o.designer_id)
      )
    )
  );

-- These follow the invoice: its own policy decides.
create policy order_invoice_items_select on public.order_invoice_items for select to authenticated
  using (exists (select 1 from public.order_invoices i where i.id = order_invoice_items.invoice_id));
create policy order_invoice_payments_select on public.order_invoice_payments for select to authenticated
  using (exists (select 1 from public.order_invoices i where i.id = order_invoice_payments.invoice_id));

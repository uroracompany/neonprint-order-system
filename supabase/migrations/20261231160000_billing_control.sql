-- Control de facturación (ADR 0022): between Diseño and Caja somebody reviews each invoice, registers it in the billing system of
-- the company and writes its billing code. Off until Administración turns it on, so applying this changes nothing for the users.
-- Reverse: supabase/rollback/20261231160000_billing_control.sql

-- Changes the lines of a function that stays as it is, whatever line endings they were saved with. Stops if they are not there
-- exactly `p_times`.
create function pg_temp.patch(p_function text, p_line text, p_new text, p_times integer default 1) returns void language plpgsql as $$
declare v_def text := replace(pg_get_functiondef(p_function::regprocedure), chr(13), '');
begin
  p_line := replace(p_line, chr(13), '');
  p_new := replace(p_new, chr(13), '');
  if (length(v_def) - length(replace(v_def, p_line, ''))) / length(p_line) <> p_times then
    raise exception 'Could not patch %: %', p_function, left(p_line, 60);
  end if;
  execute replace(v_def, p_line, p_new);
end $$;

-- ---------------------------------------------------------------------------------------------------------------------
-- The role, the switch and what is kept of a review
-- ---------------------------------------------------------------------------------------------------------------------
alter table public.profiles drop constraint profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('admin', 'semi_admin', 'seller', 'designer', 'quote',
  'billing', 'printer', 'digital_producer', 'dtf_producer', 'ploteo_producer', 'delivery')) not valid;

create table public.billing_control_changes (
  id bigint generated always as identity primary key,
  enabled boolean not null,
  changed_by uuid references public.profiles(id) on delete set null,
  changed_at timestamptz not null default now()
);
create index billing_control_changes_changed_by_idx on public.billing_control_changes(changed_by);
alter table public.billing_control_changes enable row level security;
revoke all on public.billing_control_changes from public, anon, authenticated;
grant select on public.billing_control_changes to authenticated;
create policy billing_control_changes_select_admin on public.billing_control_changes for select to authenticated
  using ((select public.current_profile_is_admin()));

-- needs_review: Caja cannot collect it yet. In a returned one it says that Control sent it back, and not Caja.
-- reviewing_*: who has it open now, only to tell the others.
alter table public.order_invoices
  add column needs_review boolean not null default false,
  add column reviewed_by uuid references public.profiles(id) on delete set null,
  add column reviewed_at timestamptz,
  add column reviewing_by uuid references public.profiles(id) on delete set null,
  add column reviewing_at timestamptz;
create index order_invoices_reviewed_by_idx on public.order_invoices(reviewed_by) where reviewed_by is not null;
create index order_invoices_reviewing_by_idx on public.order_invoices(reviewing_by) where reviewing_by is not null;

create function public.billing_control_enabled() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select c.enabled from public.billing_control_changes c order by c.id desc limit 1), false);
$$;

create function public.set_billing_control(p_enabled boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_recipient uuid;
begin
  if private.invoice_actor_role() is distinct from 'admin' then
    raise exception 'Solo Administración puede cambiar la forma de trabajar.';
  end if;
  if p_enabled is null then raise exception 'Indica si se revisan las facturas.'; end if;
  if p_enabled = public.billing_control_enabled() then return p_enabled; end if;
  insert into public.billing_control_changes(enabled, changed_by) values (p_enabled, auth.uid());
  -- What was waiting for its review goes on to Caja, which writes the code as before.
  if not p_enabled then
    update public.order_invoices set needs_review = false, reviewing_by = null, reviewing_at = null, version = version + 1, updated_at = now()
    where status = 'sent' and needs_review;
  end if;

  -- The open screens read it again.
  for v_recipient in
    select p.id from public.profiles p
    where p.role in ('admin', 'semi_admin', 'quote', 'billing') and coalesce(p.employment_status, true) and p.deleted_at is null
  loop
    begin
      perform realtime.send(jsonb_build_object('operation', 'RECONCILE', 'changed_at', clock_timestamp()),
        'order_changed', 'orders:user:' || v_recipient::text, true);
    exception when others then
      raise warning 'Could not broadcast the switch of Control: %', sqlerrm;
    end;
  end loop;
  return p_enabled;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- The review
-- ---------------------------------------------------------------------------------------------------------------------
-- Control, and whoever collects it: when nobody is in Control, Caja does not stop.
create function private.can_review_invoice(p_invoice_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(private.invoice_actor_role() = 'billing', false) or coalesce(private.can_collect_invoice(p_invoice_id), false);
$$;

create function private.active_people(p_role text) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(p.id), '{}'::uuid[]) from public.profiles p
  where p.role = p_role and coalesce(p.employment_status, true) and p.deleted_at is null;
$$;

-- The order is always locked before its invoice, as in the other commands. Answers with the invoice, or stops.
create function private.lock_sent_invoice(p_invoice_id uuid, p_expected_version integer) returns public.order_invoices
language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders%rowtype;
  v_invoice public.order_invoices%rowtype;
begin
  if not private.can_review_invoice(p_invoice_id) then raise exception 'Solo Control de facturación, Caja o Administración revisa las facturas.'; end if;
  select o.* into v_order from public.orders o join public.order_invoices i on i.order_id = o.id where i.id = p_invoice_id for update of o;
  if not found then raise exception 'La orden de esta factura ya no existe.'; end if;
  select * into v_invoice from public.order_invoices where id = p_invoice_id for update;
  if v_invoice.version is distinct from p_expected_version then raise exception 'INVOICE_STALE'; end if;
  if v_invoice.status <> 'sent' or v_order.status <> 'in_Quote' or not private.invoice_order_is_open(v_order) then
    raise exception 'Esta factura ya no se puede revisar.';
  end if;
  return v_invoice;
end;
$$;

-- Writes the code of the billing system and lets Caja collect it. Until then it can be called again, to correct the code.
create function public.review_order_invoice(p_invoice_id uuid, p_expected_version integer, p_code text) returns public.order_invoices
language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_code text := nullif(btrim(coalesce(p_code, '')), '');
  v_old public.order_invoices%rowtype;
  v_invoice public.order_invoices%rowtype;
begin
  v_old := private.lock_sent_invoice(p_invoice_id, p_expected_version);
  if v_code is null then raise exception 'Escribe el código de facturación.'; end if;
  if char_length(v_code) > 40 then raise exception 'El código de facturación es demasiado largo.'; end if;
  if not v_old.needs_review and v_code is not distinct from v_old.billing_code then return v_old; end if;

  update public.order_invoices set billing_code = v_code, needs_review = false, reviewing_by = null, reviewing_at = null,
    reviewed_by = case when v_old.needs_review then v_actor else reviewed_by end,
    reviewed_at = case when v_old.needs_review then now() else reviewed_at end,
    version = version + 1, updated_at = now()
  where id = p_invoice_id returning * into v_invoice;

  if not v_old.needs_review then
    perform private.log_invoice_event(v_invoice.order_id, 'invoice_code_changed', jsonb_strip_nulls(jsonb_build_object(
      'invoice_id', v_invoice.id, 'invoice_number', v_invoice.code, 'billing_code', v_code, 'previous_billing_code', v_old.billing_code)));
    return v_invoice;
  end if;
  perform private.log_invoice_event(v_invoice.order_id, 'invoice_reviewed',
    jsonb_build_object('invoice_id', v_invoice.id, 'invoice_number', v_invoice.code, 'billing_code', v_code));
  perform public.notify_many(array_remove(private.active_people('quote'), v_actor), 'order_assigned', 'Nueva factura por cobrar',
    'Factura ' || v_invoice.code || ' de ' || coalesce(nullif(v_invoice.client_name, ''), 'cliente') || '. Código ' || v_code || '.',
    v_invoice.order_id,
    jsonb_build_object('event_kind', 'quote_assigned', 'event_id', gen_random_uuid(), 'invoice_id', v_invoice.id,
      'invoice_number', v_invoice.code, 'actor_id', v_actor));
  return v_invoice;
end;
$$;

-- A wrong price that the client has not paid yet. The designer hears what changed; what was already paid by WhatsApp is returned instead.
create function public.correct_invoice_in_review(p_invoice_id uuid, p_expected_version integer, p_items jsonb, p_discount numeric, p_reason text)
returns public.order_invoices
language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_discount numeric := round(coalesce(p_discount, 0), 2);
  v_subtotal numeric;
  v_old public.order_invoices%rowtype;
  v_invoice public.order_invoices%rowtype;
  v_change text;
begin
  v_old := private.lock_sent_invoice(p_invoice_id, p_expected_version);
  if not v_old.needs_review then raise exception 'Esta factura ya se revisó: devuélvela para corregirla.'; end if;
  if v_old.client_location = 'whatsapp' and v_old.payment_plan <> 'credit' then
    raise exception 'El cliente ya pagó por WhatsApp: devuelve la factura a Diseño.';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) > 60 then raise exception 'La factura no es válida.'; end if;
  if v_reason is null then raise exception 'Escribe por qué se corrige la factura.'; end if;
  if char_length(v_reason) > 500 then raise exception 'Explícalo en 500 letras o menos.'; end if;

  select items.subtotal into v_subtotal from private.write_invoice_items(p_invoice_id, p_items, true) items;
  if v_discount < 0 or v_discount > v_subtotal then raise exception 'El descuento no puede ser mayor que los productos.'; end if;
  if v_subtotal - v_discount <= 0 then raise exception 'Agrega al menos un producto con su precio.'; end if;
  update public.order_invoices set discount = v_discount, total = v_subtotal - v_discount, version = version + 1, updated_at = now()
  where id = p_invoice_id returning * into v_invoice;

  v_change := v_reason || ' (RD$ ' || to_char(v_old.total, 'FM999,999,999,990.00') || ' → RD$ ' || to_char(v_invoice.total, 'FM999,999,999,990.00') || ')';
  perform private.log_invoice_event(v_invoice.order_id, 'invoice_corrected',
    jsonb_build_object('invoice_id', v_invoice.id, 'invoice_number', v_invoice.code, 'reason', v_change, 'in_review', true));
  perform public.notify_many(array_remove(array[v_invoice.owner_id], null), 'order_updated', 'Factura corregida',
    'Control de facturación corrigió la factura ' || v_invoice.code || ' de ' || coalesce(nullif(v_invoice.client_name, ''), 'cliente') || ': ' || v_change || '.',
    v_invoice.order_id,
    jsonb_build_object('event_kind', 'invoice_corrected', 'event_id', gen_random_uuid(), 'invoice_id', v_invoice.id,
      'invoice_number', v_invoice.code, 'actor_id', v_actor));
  return v_invoice;
end;
$$;

-- "La revisa Ana", for the others who share the list. It stops nobody, and ends by itself if the page was closed without saying so.
create function public.take_invoice_review(p_invoice_id uuid, p_taken boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
begin
  if not private.can_review_invoice(p_invoice_id) then raise exception 'Solo Control de facturación, Caja o Administración revisa las facturas.'; end if;
  if p_taken then
    update public.order_invoices set reviewing_by = v_actor, reviewing_at = now()
    where id = p_invoice_id and status = 'sent' and needs_review
      and (reviewing_by is null or reviewing_by = v_actor or reviewing_at < now() - interval '10 minutes');
  else
    update public.order_invoices set reviewing_by = null, reviewing_at = null where id = p_invoice_id and reviewing_by = v_actor;
  end if;
end;
$$;

-- An invoice that Control had already registered in the billing system and that no longer counts: it has to be voided there too.
create function private.tell_registered_invoice_void() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.notify_many(private.active_people('billing'), 'order_updated', 'Factura anulada',
    'La factura ' || new.code || ' de ' || coalesce(nullif(new.client_name, ''), 'cliente') || ' se anuló. Anula también el código ' || new.billing_code || '.',
    new.order_id, jsonb_build_object('event_kind', 'registered_invoice_voided', 'invoice_id', new.id, 'invoice_number', new.code));
  return null;
end;
$$;
create trigger trg_tell_registered_invoice_void after update of status on public.order_invoices
  for each row when (new.status = 'void' and old.status <> 'void' and new.reviewed_by is not null and new.billing_code is not null)
  execute function private.tell_registered_invoice_void();

-- ---------------------------------------------------------------------------------------------------------------------
-- The commands of always, with the stop in the middle
-- ---------------------------------------------------------------------------------------------------------------------
select pg_temp.patch('public.save_order_invoice(uuid,jsonb,integer,boolean)',
  $s$  v_was_returned boolean := false;
$s$,
  $s$  v_was_returned boolean := false;
  -- Whatever is sent, also again, is reviewed: it may charge something else.
  v_review boolean := p_send and public.billing_control_enabled();
$s$);
select pg_temp.patch('public.save_order_invoice(uuid,jsonb,integer,boolean)',
  $s$    sent_by = case when p_send then v_actor else sent_by end,$s$,
  $s$    needs_review = case when p_send then v_review else needs_review end,
    reviewing_by = null,
    reviewing_at = null,
    sent_by = case when p_send then v_actor else sent_by end,$s$);
select pg_temp.patch('public.save_order_invoice(uuid,jsonb,integer,boolean)',
  $s$    (select coalesce(array_agg(p.id), '{}'::uuid[]) from public.profiles p
      where p.role = 'quote' and coalesce(p.employment_status, true) and p.deleted_at is null),$s$,
  $s$    private.active_people(case when v_review then 'billing' else 'quote' end),$s$);
select pg_temp.patch('public.save_order_invoice(uuid,jsonb,integer,boolean)',
  $s$'Factura corregida' else 'Nueva factura por cobrar' end$s$,
  $s$'Factura corregida' when v_review then 'Nueva factura por revisar' else 'Nueva factura por cobrar' end$s$);
select pg_temp.patch('public.save_order_invoice(uuid,jsonb,integer,boolean)',
  $s$jsonb_build_object('event_kind', 'quote_assigned', 'invoice_id', v_invoice.id,$s$,
  $s$jsonb_build_object('event_kind', case when v_review then 'invoice_to_review' else 'quote_assigned' end, 'invoice_id', v_invoice.id,$s$);

select pg_temp.patch('public.collect_order_invoice(uuid,integer,text,numeric,text,text,text,uuid)',
  $s$  if v_order.operational_status = 'blocked' then raise exception 'La orden está bloqueada.'; end if;
$s$,
  $s$  if v_order.operational_status = 'blocked' then raise exception 'La orden está bloqueada.'; end if;
  if v_invoice.status = 'sent' and v_invoice.needs_review then raise exception 'Control de facturación todavía no revisa esta factura.'; end if;
$s$);
select pg_temp.patch('public.collect_order_invoice(uuid,integer,text,numeric,text,text,text,uuid)',
  $s$when v_first then nullif(btrim(coalesce(p_billing_code, '')), '') else$s$,
  $s$when v_first then coalesce(nullif(btrim(coalesce(p_billing_code, '')), ''), v_invoice.billing_code) else$s$);

select pg_temp.patch('public.return_order_invoice(uuid,integer,text)',
  $s$  if private.can_collect_invoice(p_invoice_id) is not true then raise exception 'Solo Caja puede devolver facturas.'; end if;$s$,
  $s$  if not private.can_review_invoice(p_invoice_id) then raise exception 'Solo Caja o Control de facturación puede devolver facturas.'; end if;$s$);
select pg_temp.patch('public.return_order_invoice(uuid,integer,text)',
  $s$returned_by = v_actor, returned_at = now(),$s$,
  $s$returned_by = v_actor, returned_at = now(), reviewing_by = null, reviewing_at = null,$s$);

-- Control wrote the code, so it also corrects it after Caja collected.
select pg_temp.patch('public.change_invoice_billing_code(uuid,integer,text)',
  $s$  if v_role is distinct from 'admin' and private.can_collect_invoice(p_invoice_id) is not true then
    raise exception 'Solo Caja o$s$,
  $s$  if coalesce(v_role, '') not in ('admin', 'billing') and private.can_collect_invoice(p_invoice_id) is not true then
    raise exception 'Solo Control de facturación, Caja o$s$);
select pg_temp.patch('public.cashier_paid_without_receipt_is_current(uuid,text,timestamptz)', $s$actor.role in ('quote', 'admin', 'semi_admin')$s$, $s$actor.role in ('quote', 'admin', 'semi_admin', 'billing')$s$);

-- Who made a correction.
select pg_temp.patch('public.get_order_invoice_timeline(uuid)',
  $s$' corregida por Administración'$s$,
  $s$case when e.changes ? 'in_review' then ' corregida al revisarla' else ' corregida por Administración' end
        when 'invoice_reviewed' then 'Factura ' || (e.changes->>'invoice_number') || ' revisada, código ' || (e.changes->>'billing_code')$s$);
select pg_temp.patch('public.get_order_invoice_timeline(uuid)',
  $s$          'invoice_code_changed')$s$,
  $s$          'invoice_code_changed', 'invoice_reviewed')$s$);

-- What nobody opened yet is new: in Control the ones to review, in Caja the ones it can already collect.
alter table public.order_assignment_receipts drop constraint order_assignment_receipts_assignment_module_check;
alter table public.order_assignment_receipts add constraint order_assignment_receipts_assignment_module_check check (assignment_module in ('sales', 'design', 'billing', 'quote', 'production', 'delivery'));
select pg_temp.patch('public.mark_order_assignment_receipts_seen(uuid,text)', $s$p_assignment_module not in ('sales', 'design', 'quote', 'production', 'delivery')$s$, $s$p_assignment_module not in ('sales', 'design', 'billing', 'quote', 'production', 'delivery')$s$);
create or replace function private.record_new_invoice_receipts() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_module text := case when new.needs_review then 'billing' else 'quote' end;
begin
  if tg_op = 'UPDATE' and old.status = 'sent' and old.needs_review = new.needs_review then return null; end if;
  insert into public.order_assignment_receipts (order_id, user_id, assignment_module, assignment_source, source_assignment_id)
  select new.order_id, person, v_module, 'order_invoices.status', new.id from unnest(private.active_people(v_module)) person;
  return null;
end;
$$;
drop trigger order_invoices_new_receipts on public.order_invoices;
create trigger order_invoices_new_receipts after insert or update of status, needs_review on public.order_invoices
  for each row when (new.status = 'sent') execute function private.record_new_invoice_receipts();

-- ---------------------------------------------------------------------------------------------------------------------
-- What Control reads
-- ---------------------------------------------------------------------------------------------------------------------
alter policy order_invoices_select on public.order_invoices using (
  (select public.current_profile_role()) in ('admin', 'semi_admin')
  or ((select public.current_profile_role()) in ('quote', 'billing') and status <> 'draft')
  or (
    (select public.current_profile_role()) in ('designer', 'seller')
    and exists (
      select 1 from public.orders o
      where o.id = order_invoices.order_id
        and (select auth.uid()) in (o.created_by, o.seller_id, o.designer_id)
    )
  )
);
select pg_temp.patch('private.broadcast_order_invoice()', $s$p.role = 'quote' and$s$, $s$p.role in ('quote', 'billing') and$s$);

select pg_temp.patch('public.list_order_invoices(text,uuid)', $s$v_role not in ('quote', 'admin', 'semi_admin')$s$, $s$v_role not in ('quote', 'billing', 'admin', 'semi_admin')$s$);
select pg_temp.patch('public.list_order_invoices(text,uuid)', $s$v_role <> 'quote')$s$, $s$v_role not in ('quote', 'billing'))$s$);
select pg_temp.patch('public.list_order_invoices(text,uuid)',
  $s$        'voided_by_name', voider.name,$s$,
  $s$        'voided_by_name', voider.name,
        'reviewed_by_name', reviewer.name,
        'reviewing_by_name', case when i.reviewing_at > now() - interval '10 minutes' then opener.name end,$s$);
select pg_temp.patch('public.list_order_invoices(text,uuid)',
  $s$      left join public.profiles voider on voider.id = i.voided_by
$s$,
  $s$      left join public.profiles voider on voider.id = i.voided_by
      left join public.profiles reviewer on reviewer.id = i.reviewed_by
      left join public.profiles opener on opener.id = i.reviewing_by
$s$);
-- What the invoice is compared with. The long texts travel only while somebody has to read them.
select pg_temp.patch('public.list_order_invoices(text,uuid)',
  $s$'seller_name', seller.name, 'express', o.express,$s$,
  $s$'seller_name', seller.name, 'description', case when i.needs_review then o.description end,
          'preview_image', case when i.needs_review then o.preview_image end, 'express', o.express,$s$);

-- Its numbers in Equipo, and the hours of Caja, which start when the invoice can be collected.
select pg_temp.patch('public.admin_team_productivity(date,date,date)',
  $s$    select 'quote', o.charged_by, o.charged, 1, private.work_hours(max(v.entered), o.charged), 0, 0, 0, 0, 0, 0
    from orders o left join visits v on v.order_id = o.order_id and v.stage = 'in_Quote' and v.entered <= o.charged$s$,
  $s$    select 'quote', o.charged_by, o.charged, 1, private.work_hours(greatest(max(v.entered), max(i.reviewed_at at time zone v_zone)), o.charged), 0, 0, 0, 0, 0, 0
    from orders o left join visits v on v.order_id = o.order_id and v.stage = 'in_Quote' and v.entered <= o.charged
    left join public.order_invoices i on i.order_id = o.order_id and i.status <> 'void'$s$);
select pg_temp.patch('public.admin_team_productivity(date,date,date)',
  $s$    union all
    select 'production', w.person_id,$s$,
  $s$    union all
    -- Control: from when the invoice was sent until it had its code.
    select 'billing', i.reviewed_by, i.reviewed_at at time zone v_zone, 1, private.work_hours(i.sent_at at time zone v_zone, i.reviewed_at at time zone v_zone), 0, 0, 0, 0, 0, 0
    from public.order_invoices i where i.reviewed_at >= i.sent_at
    union all
    select 'production', w.person_id,$s$);
select pg_temp.patch('public.admin_team_productivity(date,date,date)',
  $s$when 'in_Quote' then 'quote' else 'delivery' end as department,$s$,
  $s$when 'in_Quote' then 'quote' when 'review' then 'billing' else 'delivery' end as department,$s$);
select pg_temp.patch('public.admin_team_productivity(date,date,date)',
  $s$lateral (select case when o.status <> 'in_Quote'$s$,
  $s$lateral (select case when o.status = 'in_Quote' and exists (select 1 from public.order_invoices i where i.order_id = o.id and i.status = 'sent' and i.needs_review) then 'review'
      when o.status <> 'in_Quote'$s$);
select pg_temp.patch('public.admin_team_productivity(date,date,date)',
  $s$when o.order_design_type = 'EXTERNAL_DESING' then 'Pending'$s$,
  $s$when o.order_design_type = 'EXTERNAL_DESING' and o.designer_id is null then 'Pending'$s$);
select pg_temp.patch('public.admin_team_productivity(date,date,date)', $s$('quote', 'quote'),$s$, $s$('quote', 'quote'), ('billing', 'billing'),$s$);

-- ---------------------------------------------------------------------------------------------------------------------
-- The designer attends the client
-- ---------------------------------------------------------------------------------------------------------------------
create or replace function private.attends_order(p_order public.orders) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p where p.id = auth.uid() and coalesce(p.employment_status, true) and p.deleted_at is null
      and (p.role in ('admin', 'semi_admin') or p.id in (p_order.seller_id, p_order.created_by)
        or (p.role = 'designer' and p.id = p_order.designer_id))
  );
$$;

-- Whoever carries the order: the designer, or whoever created it when the client brought the design and nobody designs it.
create or replace function private.invoice_order_owner(p_order public.orders) returns uuid
language sql stable set search_path = '' as $$
  select case
    when p_order.order_design_type = 'EXTERNAL_DESING' and p_order.designer_id is null then coalesce(p_order.seller_id, p_order.created_by)
    else p_order.designer_id
  end;
$$;

-- The designer who has the order, as long as it did not reach Producción.
create function private.lock_designer_order(p_order_id uuid, p_expected_updated_at timestamptz) returns public.orders
language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders%rowtype;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if v_order.id is null or v_order.designer_id is distinct from auth.uid() or private.invoice_actor_role() is distinct from 'designer' then
    raise exception 'Solo quien lleva la orden en Diseño puede hacer esto.';
  end if;
  if p_expected_updated_at is null or v_order.updated_at is distinct from p_expected_updated_at then raise exception 'ORDER_STALE'; end if;
  if v_order.status not in ('in_Design', 'in_Quote') or not private.invoice_order_is_open(v_order) then
    raise exception 'La orden ya no está en Diseño ni en Caja.';
  end if;
  return v_order;
end;
$$;

create function public.designer_cancel_order(p_order_id uuid, p_reason text, p_expected_updated_at timestamptz) returns public.orders
language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders%rowtype := private.lock_designer_order(p_order_id, p_expected_updated_at);
  v_reason text := left(btrim(coalesce(p_reason, '')), 1000);
begin
  if v_order.payment_status <> 'Pending_Payment' then raise exception 'La orden ya tiene un pago: solo Administración puede cancelarla.'; end if;
  if v_reason = '' then raise exception 'Escribe por qué se cancela la orden.'; end if;
  perform set_config('app.neonprint_order_command', 'on', true);
  update public.orders set status = 'cancelled', cancellation_reason = v_reason, updated_at = clock_timestamp(), updated_by = auth.uid()
  where id = p_order_id returning * into v_order;
  return v_order;
end;
$$;

-- To another designer, with its files and its invoice. Whoever created it is still who sold it.
create function public.designer_pass_order(p_order_id uuid, p_designer_id uuid, p_note text, p_expected_updated_at timestamptz) returns public.orders
language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_order public.orders%rowtype := private.lock_designer_order(p_order_id, p_expected_updated_at);
  v_note text := left(btrim(coalesce(p_note, '')), 500);
  v_from text;
begin
  if p_designer_id = v_actor or p_designer_id is null or p_designer_id <> all (private.active_people('designer')) then
    raise exception 'Elige a otro diseñador.';
  end if;
  select p.name into v_from from public.profiles p where p.id = v_actor;
  perform set_config('app.neonprint_order_command', 'on', true);
  update public.order_invoices set owner_id = p_designer_id, version = version + 1, updated_at = now()
  where order_id = p_order_id and status <> 'void';
  update public.order_return_handoffs set recipient_id = p_designer_id
  where order_id = p_order_id and recipient_id = v_actor and responded_at is null and acknowledged_at is null;
  update public.orders set designer_id = p_designer_id, updated_at = clock_timestamp(), updated_by = v_actor
  where id = p_order_id returning * into v_order;
  if v_note <> '' then
    perform public.notify_many(array[p_designer_id], 'order_updated', coalesce(v_from, 'Diseño') || ' te dejó una nota',
      'Orden de ' || coalesce(nullif(v_order.client_name, ''), 'cliente') || ': ' || v_note, p_order_id,
      jsonb_build_object('event_kind', 'order_passed', 'event_id', gen_random_uuid(), 'actor_id', v_actor));
  end if;
  return v_order;
end;
$$;

-- With the client's own design, the designer who has it is also who sends it, although another person created it.
select pg_temp.patch('public.can_send_order_to_production(uuid,uuid)',
  $s$    return v_order.designer_id = v_actor
      and (v_order.order_design_type = 'INTERNAL_DESING'
        or (v_order.order_design_type = 'EXTERNAL_DESING' and v_order.created_by = v_actor));
$s$,
  $s$    return v_order.designer_id = v_actor;
$s$);
select pg_temp.patch('public.authorize_order_for_production(uuid,timestamptz)',
  $s$v_updated.created_by = v_updated.designer_id) then$s$,
  $s$v_updated.designer_id is not null) then$s$);
select pg_temp.patch('public.authorize_order_for_production(uuid,timestamptz)',
  $s$v_updated.created_by is distinct from v_updated.designer_id then$s$,
  $s$v_updated.designer_id is null then$s$);
select pg_temp.patch('public.return_quote_order_for_correction(uuid,text)',
  $s$     and v_order.created_by = v_order.designer_id
     and v_order.designer_id is not null then$s$,
  $s$     and v_order.designer_id is not null then$s$);

-- What comes back reaches the designer who has it, also when the client brought the design, and says why.
select pg_temp.patch('public.handle_order_change_notification()',
  $s$        or (coalesce(new.order_design_type, '') <> 'EXTERNAL_DESING' and new.status = 'in_Design')$s$,
  $s$        or new.status = 'in_Design'$s$);
select pg_temp.patch('public.handle_order_change_notification()',
  $s$when new.order_design_type = 'EXTERNAL_DESING' then$s$, $s$when new.order_design_type = 'EXTERNAL_DESING' and new.designer_id is null then$s$, 3);
select pg_temp.patch('public.handle_order_change_notification()',
  $s$    if new.order_design_type = 'EXTERNAL_DESING' then$s$, $s$    if new.order_design_type = 'EXTERNAL_DESING' and new.designer_id is null then$s$);
select pg_temp.patch('public.handle_order_change_notification()',
  $s$        'Orden devuelta desde cotizacion',
        'La orden fue devuelta desde Cotizacion y requiere revision.',$s$,
  $s$        'Te devolvieron una orden',
        'Orden de ' || coalesce(nullif(new.client_name, ''), 'cliente') || ': ' || coalesce(nullif(btrim(new.return_reason), ''), 'revísala.'),$s$, 2);

-- An order that Semi-Administración or Administración created also goes back to them, and never to somebody who no longer attends clients.
select pg_temp.patch('public.designer_return_order_to_sales(uuid,text,timestamptz)', $s$and p.role = 'seller'$s$, $s$and p.role in ('seller', 'semi_admin', 'admin')$s$, 2);
select pg_temp.patch('public.designer_return_order_to_sales(uuid,text,timestamptz)',
  $s$      and p.deleted_at is null;
  end if;
$s$,
  $s$      and p.deleted_at is null;
  end if;
  if v_sales_recipient is null then raise exception 'Esta orden no se puede devolver a quien la creó. Pásala a otro diseñador.'; end if;
$s$);

-- What people read no longer speaks of Ventas.
select pg_temp.patch('public.handle_order_change_notification()', $s$Nueva orden de Ventas: agrega la descripción del trabajo y el voucher.$s$, $s$Nueva orden: agrega la descripción del trabajo y el voucher.$s$);
select pg_temp.patch('public.handle_order_change_notification()', $s$then 'Orden devuelta a Ventas'$s$, $s$then 'Orden devuelta a quien la creó'$s$);
select pg_temp.patch('public.handle_order_change_notification()', $s$La orden fue devuelta a Ventas.$s$, $s$La orden fue devuelta a quien la creó.$s$);
select pg_temp.patch('public.designer_return_order_to_sales(uuid,text,timestamptz)', $s$no está disponible para devolver a Ventas.$s$, $s$no está disponible para devolverla.$s$);
select pg_temp.patch('public.designer_return_order_to_sales(uuid,text,timestamptz)', $s$puede devolver la orden a Ventas.$s$, $s$puede devolver la orden.$s$);
select pg_temp.patch('public.designer_return_order_to_sales(uuid,text,timestamptz)', $s$|| ' fue devuelta a Ventas. Motivo: '$s$, $s$|| ' volvió de Diseño. Motivo: '$s$);
select pg_temp.patch('public.designer_update_full_order(uuid,timestamptz,jsonb,jsonb,jsonb)', $s$una orden de Ventas no se cambia desde Diseño.$s$, $s$una orden que creó otra persona no se cambia desde Diseño.$s$);
select pg_temp.patch('public.save_order_invoice(uuid,jsonb,integer,boolean)', $s$Solo Diseño o Ventas puede crear facturas.$s$, $s$Solo Diseño puede crear facturas.$s$);

-- ---------------------------------------------------------------------------------------------------------------------
revoke all on function private.can_review_invoice(uuid), private.active_people(text), private.lock_sent_invoice(uuid, integer),
  private.tell_registered_invoice_void(), private.lock_designer_order(uuid, timestamptz) from public, anon, authenticated;
revoke all on function public.billing_control_enabled(), public.set_billing_control(boolean),
  public.review_order_invoice(uuid, integer, text), public.correct_invoice_in_review(uuid, integer, jsonb, numeric, text),
  public.take_invoice_review(uuid, boolean), public.designer_cancel_order(uuid, text, timestamptz),
  public.designer_pass_order(uuid, uuid, text, timestamptz) from public, anon;
grant execute on function public.billing_control_enabled(), public.set_billing_control(boolean),
  public.review_order_invoice(uuid, integer, text), public.correct_invoice_in_review(uuid, integer, jsonb, numeric, text),
  public.take_invoice_review(uuid, boolean), public.designer_cancel_order(uuid, text, timestamptz),
  public.designer_pass_order(uuid, uuid, text, timestamptz) to authenticated;

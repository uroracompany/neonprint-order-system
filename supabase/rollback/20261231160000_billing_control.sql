-- Reverse of 20261231160000_billing_control.sql. Publish first the version of the code from before: the new one asks for these columns.
-- Whoever has the role `billing` must get another one before, or this stops.
begin;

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

do $$ begin
  if exists (select 1 from public.profiles where role = 'billing') then raise exception 'Somebody still has the role billing.'; end if;
end $$;
alter table public.profiles drop constraint profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('admin', 'semi_admin', 'seller', 'designer', 'quote',
  'printer', 'digital_producer', 'dtf_producer', 'ploteo_producer', 'delivery')) not valid;

select pg_temp.patch('public.designer_return_order_to_sales(uuid,text,timestamptz)',
  $s$      and p.deleted_at is null;
  end if;
  if v_sales_recipient is null then raise exception 'Quien creó la orden ya no atiende clientes. Pásala a otro diseñador.'; end if;
$s$,
  $s$      and p.deleted_at is null;
  end if;
$s$);
select pg_temp.patch('public.designer_return_order_to_sales(uuid,text,timestamptz)',
  $s$and p.role in ('seller', 'semi_admin', 'admin')$s$,
  $s$and p.role = 'seller'$s$, 2);
select pg_temp.patch('public.handle_order_change_notification()',
  $s$        'Te devolvieron una orden',
        'Orden de ' || coalesce(nullif(new.client_name, ''), 'cliente') || ': ' || coalesce(nullif(btrim(new.return_reason), ''), 'revísala.'),$s$,
  $s$        'Orden devuelta desde cotizacion',
        'La orden fue devuelta desde Cotizacion y requiere revision.',$s$, 2);
select pg_temp.patch('public.handle_order_change_notification()',
  $s$    if new.order_design_type = 'EXTERNAL_DESING' and new.designer_id is null then$s$,
  $s$    if new.order_design_type = 'EXTERNAL_DESING' then$s$);
select pg_temp.patch('public.handle_order_change_notification()',
  $s$when new.order_design_type = 'EXTERNAL_DESING' and new.designer_id is null then$s$,
  $s$when new.order_design_type = 'EXTERNAL_DESING' then$s$, 3);
select pg_temp.patch('public.handle_order_change_notification()',
  $s$        or new.status = 'in_Design'$s$,
  $s$        or (coalesce(new.order_design_type, '') <> 'EXTERNAL_DESING' and new.status = 'in_Design')$s$);
select pg_temp.patch('public.admin_team_productivity(date,date,date)',
  $s$('quote', 'quote'), ('billing', 'billing'),$s$,
  $s$('quote', 'quote'),$s$);
select pg_temp.patch('public.admin_team_productivity(date,date,date)',
  $s$when o.order_design_type = 'EXTERNAL_DESING' and o.designer_id is null then 'Pending'$s$,
  $s$when o.order_design_type = 'EXTERNAL_DESING' then 'Pending'$s$);
select pg_temp.patch('public.admin_team_productivity(date,date,date)',
  $s$lateral (select case when o.status = 'in_Quote' and exists (select 1 from public.order_invoices i where i.order_id = o.id and i.status = 'sent' and i.needs_review) then 'review'
      when o.status <> 'in_Quote'$s$,
  $s$lateral (select case when o.status <> 'in_Quote'$s$);
select pg_temp.patch('public.admin_team_productivity(date,date,date)',
  $s$when 'in_Quote' then 'quote' when 'review' then 'billing' else 'delivery' end as department,$s$,
  $s$when 'in_Quote' then 'quote' else 'delivery' end as department,$s$);
select pg_temp.patch('public.admin_team_productivity(date,date,date)',
  $s$    union all
    -- Control: from when the invoice was sent until it had its code.
    select 'billing', i.reviewed_by, i.reviewed_at at time zone v_zone, 1, private.work_hours(i.sent_at at time zone v_zone, i.reviewed_at at time zone v_zone), 0, 0, 0, 0, 0, 0
    from public.order_invoices i where i.reviewed_at >= i.sent_at
    union all
    select 'production', w.person_id,$s$,
  $s$    union all
    select 'production', w.person_id,$s$);
select pg_temp.patch('public.admin_team_productivity(date,date,date)',
  $s$    select 'quote', o.charged_by, o.charged, 1, private.work_hours(greatest(max(v.entered), max(i.reviewed_at at time zone v_zone)), o.charged), 0, 0, 0, 0, 0, 0
    from orders o left join visits v on v.order_id = o.order_id and v.stage = 'in_Quote' and v.entered <= o.charged
    left join public.order_invoices i on i.order_id = o.order_id and i.status <> 'void'$s$,
  $s$    select 'quote', o.charged_by, o.charged, 1, private.work_hours(max(v.entered), o.charged), 0, 0, 0, 0, 0, 0
    from orders o left join visits v on v.order_id = o.order_id and v.stage = 'in_Quote' and v.entered <= o.charged$s$);
select pg_temp.patch('public.list_order_invoices(text,uuid)',
  $s$'seller_name', seller.name, 'description', case when i.needs_review then o.description end,
          'preview_image', case when i.needs_review then o.preview_image end, 'express', o.express,$s$,
  $s$'seller_name', seller.name, 'express', o.express,$s$);
select pg_temp.patch('public.list_order_invoices(text,uuid)',
  $s$      left join public.profiles voider on voider.id = i.voided_by
      left join public.profiles reviewer on reviewer.id = i.reviewed_by
      left join public.profiles opener on opener.id = i.reviewing_by
$s$,
  $s$      left join public.profiles voider on voider.id = i.voided_by
$s$);
select pg_temp.patch('public.list_order_invoices(text,uuid)',
  $s$        'voided_by_name', voider.name,
        'reviewed_by_name', reviewer.name,
        'reviewing_by_name', case when i.reviewing_at > now() - interval '10 minutes' then opener.name end,$s$,
  $s$        'voided_by_name', voider.name,$s$);
select pg_temp.patch('public.list_order_invoices(text,uuid)',
  $s$v_role not in ('quote', 'billing'))$s$,
  $s$v_role <> 'quote')$s$);
select pg_temp.patch('public.list_order_invoices(text,uuid)',
  $s$v_role not in ('quote', 'billing', 'admin', 'semi_admin')$s$,
  $s$v_role not in ('quote', 'admin', 'semi_admin')$s$);
select pg_temp.patch('private.broadcast_order_invoice()',
  $s$p.role in ('quote', 'billing') and$s$,
  $s$p.role = 'quote' and$s$);
select pg_temp.patch('public.get_order_invoice_timeline(uuid)',
  $s$          'invoice_code_changed', 'invoice_reviewed')$s$,
  $s$          'invoice_code_changed')$s$);
select pg_temp.patch('public.get_order_invoice_timeline(uuid)',
  $s$case when e.changes ? 'in_review' then ' corregida al revisarla' else ' corregida por Administración' end
        when 'invoice_reviewed' then 'Factura ' || (e.changes->>'invoice_number') || ' revisada, código ' || (e.changes->>'billing_code')$s$,
  $s$' corregida por Administración'$s$);
select pg_temp.patch('public.return_order_invoice(uuid,integer,text)',
  $s$returned_by = v_actor, returned_at = now(), reviewing_by = null, reviewing_at = null,$s$,
  $s$returned_by = v_actor, returned_at = now(),$s$);
select pg_temp.patch('public.return_order_invoice(uuid,integer,text)',
  $s$  if not private.can_review_invoice(p_invoice_id) then raise exception 'Solo Caja o Control de facturación puede devolver facturas.'; end if;$s$,
  $s$  if private.can_collect_invoice(p_invoice_id) is not true then raise exception 'Solo Caja puede devolver facturas.'; end if;$s$);
select pg_temp.patch('public.collect_order_invoice(uuid,integer,text,numeric,text,text,text,uuid)',
  $s$when v_first then coalesce(nullif(btrim(coalesce(p_billing_code, '')), ''), v_invoice.billing_code) else$s$,
  $s$when v_first then nullif(btrim(coalesce(p_billing_code, '')), '') else$s$);
select pg_temp.patch('public.collect_order_invoice(uuid,integer,text,numeric,text,text,text,uuid)',
  $s$  if v_order.operational_status = 'blocked' then raise exception 'La orden está bloqueada.'; end if;
  if v_invoice.status = 'sent' and v_invoice.needs_review then raise exception 'Control de facturación todavía no revisa esta factura.'; end if;
$s$,
  $s$  if v_order.operational_status = 'blocked' then raise exception 'La orden está bloqueada.'; end if;
$s$);
select pg_temp.patch('public.save_order_invoice(uuid,jsonb,integer,boolean)',
  $s$jsonb_build_object('event_kind', case when v_review then 'invoice_to_review' else 'quote_assigned' end, 'invoice_id', v_invoice.id,$s$,
  $s$jsonb_build_object('event_kind', 'quote_assigned', 'invoice_id', v_invoice.id,$s$);
select pg_temp.patch('public.save_order_invoice(uuid,jsonb,integer,boolean)',
  $s$'Factura corregida' when v_review then 'Nueva factura por revisar' else 'Nueva factura por cobrar' end$s$,
  $s$'Factura corregida' else 'Nueva factura por cobrar' end$s$);
select pg_temp.patch('public.save_order_invoice(uuid,jsonb,integer,boolean)',
  $s$    private.active_people(case when v_review then 'billing' else 'quote' end),$s$,
  $s$    (select coalesce(array_agg(p.id), '{}'::uuid[]) from public.profiles p
      where p.role = 'quote' and coalesce(p.employment_status, true) and p.deleted_at is null),$s$);
select pg_temp.patch('public.save_order_invoice(uuid,jsonb,integer,boolean)',
  $s$    needs_review = case when p_send then v_review else needs_review end,
    reviewing_by = null,
    reviewing_at = null,
    sent_by = case when p_send then v_actor else sent_by end,$s$,
  $s$    sent_by = case when p_send then v_actor else sent_by end,$s$);
select pg_temp.patch('public.save_order_invoice(uuid,jsonb,integer,boolean)',
  $s$  v_was_returned boolean := false;
  -- Whatever is sent, also again, is reviewed: it may charge something else.
  v_review boolean := p_send and public.billing_control_enabled();
$s$,
  $s$  v_was_returned boolean := false;
$s$);

create or replace function private.record_new_invoice_receipts() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and old.status = 'sent' then return null; end if;
  insert into public.order_assignment_receipts (order_id, user_id, assignment_module, assignment_source, source_assignment_id)
  select new.order_id, p.id, 'quote', 'order_invoices.status', new.id
  from public.profiles p
  where p.role = 'quote' and coalesce(p.employment_status, true) and p.deleted_at is null;
  return null;
end;
$$;
drop trigger order_invoices_new_receipts on public.order_invoices;
create trigger order_invoices_new_receipts after insert or update of status on public.order_invoices
  for each row when (new.status = 'sent') execute function private.record_new_invoice_receipts();

create or replace function private.attends_order(p_order public.orders) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p where p.id = auth.uid() and coalesce(p.employment_status, true) and p.deleted_at is null
      and (p.role in ('admin', 'semi_admin') or p.id in (p_order.seller_id, p_order.created_by))
  );
$$;
create or replace function private.invoice_order_owner(p_order public.orders) returns uuid
language sql stable set search_path = '' as $$
  select case
    when p_order.order_design_type = 'EXTERNAL_DESING' and p_order.created_by is distinct from p_order.designer_id
      then coalesce(p_order.seller_id, p_order.created_by)
    else p_order.designer_id
  end;
$$;
alter policy order_invoices_select on public.order_invoices using (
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

drop trigger trg_tell_registered_invoice_void on public.order_invoices;
drop function private.tell_registered_invoice_void(), public.designer_pass_order(uuid, uuid, text, timestamptz),
  public.designer_cancel_order(uuid, text, timestamptz), private.lock_designer_order(uuid, timestamptz),
  public.take_invoice_review(uuid, boolean), public.correct_invoice_in_review(uuid, integer, jsonb, numeric, text),
  public.review_order_invoice(uuid, integer, text), private.lock_sent_invoice(uuid, integer), private.active_people(text),
  private.can_review_invoice(uuid), public.set_billing_control(boolean), public.billing_control_enabled();
alter table public.order_invoices drop column needs_review, drop column reviewed_by, drop column reviewed_at,
  drop column reviewing_by, drop column reviewing_at;
drop table public.billing_control_changes;

commit;

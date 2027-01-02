-- Control de caja (ADR 0023): one post receives the order complete, registers it in the billing system of the company, writes its
-- code and confirms the payment. With that, the order goes by itself to Producción. It replaces Control de facturación and Caja as two
-- stops (ADR 0022) and both switches. The role of Caja, `quote`, is the one of this post.
-- Reverse: supabase/rollback/20270102100000_cash_control.sql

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

-- What was there before, so that it can be undone: every function with who calls it, and the orders that move today.
create table private.before_cash_control (
  kind text not null check (kind in ('function', 'new_function', 'order', 'profile')),
  name text not null,
  before jsonb not null default '{}',
  primary key (kind, name)
);
alter table private.before_cash_control enable row level security;
revoke all on private.before_cash_control from public, anon, authenticated;
create function pg_temp.functions() returns table(name text, before jsonb) language sql as $$
  select p.oid::regprocedure::text, jsonb_build_object('definition', pg_get_functiondef(p.oid), 'callers', coalesce((
    -- Nobody in particular is everybody.
    select jsonb_agg(distinct coalesce(r.rolname, 'public')) from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
    left join pg_roles r on r.oid = a.grantee where a.privilege_type = 'EXECUTE' and a.grantee <> p.proowner), '[]'::jsonb))
  from pg_proc p where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace) and p.prokind = 'f'
    and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e') $$;
insert into private.before_cash_control(kind, name, before) select 'function', f.name, f.before from pg_temp.functions() f;

-- ---------------------------------------------------------------------------------------------------------------------
-- What an invoice keeps
-- ---------------------------------------------------------------------------------------------------------------------
-- reviewed_by, reviewed_at: who registered it in the billing system. Empty with a code: it changed after it was registered.
-- free_reason: a warranty or a gift. It charges nothing, and Administración approves it.
-- official_file_id: the invoice of the billing system, for the designer.
alter table public.order_invoices
  add column free_reason text check (char_length(free_reason) <= 300),
  add column official_file_id uuid references public.order_files(id) on delete set null;
create index order_invoices_official_file_id_idx on public.order_invoices(official_file_id) where official_file_id is not null;
alter table public.order_invoices drop constraint order_invoices_check;
alter table public.order_invoices add constraint order_invoices_check
  check (status in ('draft', 'returned', 'void') or (number is not null and (total > 0 or free_reason is not null)));

-- ---------------------------------------------------------------------------------------------------------------------
-- What an order needs to leave Diseño, and how it gets to Producción
-- ---------------------------------------------------------------------------------------------------------------------
-- Whoever works in the area; a Semi-Administrador, only in the orders they design.
create function private.can_produce(p_person uuid, p_area text, p_designer uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p join public.production_areas a on a.code = p_area and a.is_active
    where p.id = p_person and coalesce(p.employment_status, true) and p.deleted_at is null
      and (p.role = a.producer_role or (p.role = 'semi_admin' and p.id = p_designer))
  );
$$;

-- The same list decides what the screen of Diseño asks for (src/utils/orderRequirements.js).
create function private.order_missing(p_order public.orders) returns text[]
language sql stable security definer set search_path = '' as $$
  select array_remove(array[
    case when nullif(btrim(coalesce(p_order.description, '')), '') is null then 'description' end,
    case when p_order.express is null and nullif(btrim(coalesce(p_order.preview_image, '')), '') is null then 'voucher' end,
    case when not exists (
      select 1 from public.order_production_files f where f.order_id = p_order.id
        and f.design_asset_role = case when p_order.order_design_type = 'EXTERNAL_DESING' then 'client_source' else 'internal_deliverable' end
    ) or exists (
      select 1 from jsonb_array_elements(coalesce(p_order.express, '[]'::jsonb)) product
      where not exists (select 1 from public.order_production_files f where f.order_id = p_order.id and f.id::text = product->>'file')
    ) then 'files' end,
    case when exists (
      select 1 from public.order_production_files f left join public.production_areas a on a.code = f.production_area_code and a.is_active
      where f.order_id = p_order.id and (a.code is null or nullif(btrim(coalesce(f.public_label, '')), '') is null
        or (f.production_area_code in ('dtf', 'ploteo') and f.print_type is null))
    ) then 'file_details' end,
    case when exists (
      select 1 from public.order_production_files f join public.production_areas a on a.code = f.production_area_code and a.is_active
      where f.order_id = p_order.id and not exists (
        select 1 from public.order_production_assignments opa where opa.order_id = f.order_id and opa.production_area_code = f.production_area_code
          and private.can_produce(opa.assigned_to, opa.production_area_code, p_order.designer_id))
    ) then 'people' end
  ], null);
$$;

create function private.missing_words(p_missing text[]) returns text
language sql immutable set search_path = '' as $$
  select string_agg(case key when 'client' then 'el cliente registrado' when 'description' then 'lo que pidió el cliente'
    when 'voucher' then 'el voucher' when 'files' then 'el archivo final'
    when 'file_details' then 'el nombre, el área o el tipo de un archivo' when 'people' then 'quién lo produce' end, ', ' order by position)
  from unnest(p_missing) with ordinality t(key, position);
$$;

-- A paid order whose people left gets whoever leads the area, or the only one who is there.
create function private.repair_order_people(p_order public.orders) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_area record;
  v_person uuid;
begin
  for v_area in
    select distinct a.code, a.producer_role, a.leader_id from public.order_production_files f
    join public.production_areas a on a.code = f.production_area_code and a.is_active
    where f.order_id = p_order.id and not exists (
      select 1 from public.order_production_assignments opa where opa.order_id = f.order_id and opa.production_area_code = f.production_area_code
        and private.can_produce(opa.assigned_to, opa.production_area_code, p_order.designer_id))
  loop
    select case when private.can_produce(v_area.leader_id, v_area.code, null) then v_area.leader_id when count(*) = 1 then (array_agg(person))[1] end
      into v_person from unnest(private.active_people(v_area.producer_role)) person;
    continue when v_person is null;
    insert into public.order_production_assignments(order_id, production_area_code, assigned_to, assigned_by)
    values (p_order.id, v_area.code, v_person, coalesce(auth.uid(), p_order.production_authorized_by))
    on conflict (order_id, production_area_code) do update set assigned_to = excluded.assigned_to, assigned_by = excluded.assigned_by, updated_at = now();
  end loop;
end;
$$;

-- A confirmed order goes to Producción when nothing is missing. Whatever stops it, the payment is already saved.
create function private.release_order(p_order_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders%rowtype;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if v_order.id is null or v_order.status <> 'in_Quote' or v_order.payment_status not in ('pagado', 'parcial', 'credito')
     or v_order.production_authorized_at is null or not private.invoice_order_is_open(v_order) then return false; end if;
  perform private.repair_order_people(v_order);
  if private.order_missing(v_order) <> '{}' then return false; end if;
  begin
    perform set_config('app.neonprint_status_notice', 'quiet', true);
    perform private.route_order_to_production(v_order, (
      select jsonb_object_agg(opa.production_area_code, opa.assigned_to) from public.order_production_assignments opa
      where opa.order_id = p_order_id and exists (
        select 1 from public.order_production_files f where f.order_id = p_order_id and f.production_area_code = opa.production_area_code)
    ), coalesce(auth.uid(), v_order.production_authorized_by));
    perform set_config('app.neonprint_status_notice', '', true);
    return true;
  exception when others then
    -- The block puts the order back as it was.
    perform public.notify_many(public.get_admin_user_ids(), 'order_updated', 'Una orden pagada no pudo pasar',
      'Orden de ' || coalesce(nullif(v_order.client_name, ''), 'cliente') || ': ' || sqlerrm, p_order_id,
      jsonb_build_object('event_kind', 'release_failed', 'event_id', gen_random_uuid()));
    return false;
  end;
end;
$$;

-- Tells how a confirmed order is: in Producción, or what it waits for and who solves it.
create function private.tell_confirmed(p_order_id uuid, p_released boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders%rowtype;
  v_missing text[];
begin
  select * into v_order from public.orders where id = p_order_id;
  v_missing := case when p_released then '{}' else private.order_missing(v_order) end;
  perform public.notify_many(
    array(select distinct person.id from unnest(array[private.invoice_order_owner(v_order), v_order.seller_id]) as person(id)
      where person.id is not null and person.id is distinct from auth.uid()),
    'order_assigned', case when p_released then 'Pago confirmado: ya está en Producción' else 'Pago confirmado: falta algo' end,
    'Orden de ' || coalesce(nullif(v_order.client_name, ''), 'cliente')
      || case when p_released then '.' else '. Falta ' || coalesce(private.missing_words(v_missing), 'que Administración la revise') || ' para pasar a Producción.' end,
    p_order_id, jsonb_build_object('event_kind', 'production_authorized', 'event_id', gen_random_uuid(), 'missing', to_jsonb(v_missing)));
  if 'people' = any (v_missing) then
    perform public.notify_many(public.get_admin_user_ids(), 'order_updated', 'Una orden pagada no tiene quién la produzca',
      'Orden de ' || coalesce(nullif(v_order.client_name, ''), 'cliente') || ': elige a una persona y termina de pasarla.', p_order_id,
      jsonb_build_object('event_kind', 'paid_without_producer', 'event_id', gen_random_uuid()));
  end if;
end;
$$;

-- After Diseño changes the work of an order that left: an unpaid one has to stay complete, and a paid one may already go.
create function private.after_work_change(p_order_id uuid) returns public.orders
language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders%rowtype;
  v_missing text[];
begin
  select * into v_order from public.orders where id = p_order_id;
  if v_order.status <> 'in_Quote' or current_setting('app.neonprint_work_in_steps', true) = 'on' then return v_order; end if;
  if v_order.payment_status = 'Pending_Payment' then
    v_missing := private.order_missing(v_order);
    if v_missing <> '{}' then
      raise exception 'La orden ya está en Control de caja y quedaría sin %. Tráela de vuelta para cambiarla.', private.missing_words(v_missing);
    end if;
  elsif private.release_order(p_order_id) then
    perform private.tell_confirmed(p_order_id, true);
    select * into v_order from public.orders where id = p_order_id;
  end if;
  return v_order;
end;
$$;

select pg_temp.patch('public.designer_mutate_order_file(uuid,text,uuid,uuid,text,text,uuid,text)', $s$    return v_updated;$s$, $s$    return private.after_work_change(p_order_id);$s$, 3);
select pg_temp.patch('public.designer_mutate_order_file(uuid,text,uuid,uuid,text,text,uuid,text)', $s$
  return v_updated;
end;$s$, $s$
  return private.after_work_change(p_order_id);
end;$s$);
select pg_temp.patch('public.designer_configure_order_file(uuid,uuid,text,text,text,uuid,text)', $s$  return v_updated;
end; $s$, $s$  return private.after_work_change(p_order_id);
end; $s$);
select pg_temp.patch('public.update_invoiced_order_work(uuid,timestamptz,jsonb)', $s$  return v_updated;$s$, $s$  return private.after_work_change(p_order_id);$s$);

-- ---------------------------------------------------------------------------------------------------------------------
-- A Semi-Administrador produces what they designed
-- ---------------------------------------------------------------------------------------------------------------------
select pg_temp.patch('private.route_order_to_production(public.orders,jsonb,uuid)',
  $s$if v_assigned_user_id is null or not exists (select 1 from public.profiles p where p.id = v_assigned_user_id and p.role = v_area.producer_role and coalesce(p.employment_status, true) and p.deleted_at is null) then$s$,
  $s$if not private.can_produce(v_assigned_user_id, v_area.code, p_order.designer_id) then$s$);
select pg_temp.patch('public.designer_configure_order_file(uuid,uuid,text,text,text,uuid,text)',
  $s$not exists(select 1 from public.profiles p where p.id=v_owner and p.role=v_role and coalesce(p.employment_status,true) and p.deleted_at is null)$s$,
  $s$not private.can_produce(v_owner, p_area_code, v_order.designer_id)$s$);
select pg_temp.patch('public.designer_configure_order_file(uuid,uuid,text,text,text,uuid,text)',
  $s$p_assigned_to is null or not exists(select 1 from public.profiles p where p.id=p_assigned_to and p.role=v_role and coalesce(p.employment_status,true) and p.deleted_at is null)$s$,
  $s$not private.can_produce(p_assigned_to, p_area_code, v_order.designer_id)$s$);
select pg_temp.patch('public.designer_mutate_order_file(uuid,text,uuid,uuid,text,text,uuid,text)',
  $s$    if found and exists (
      select 1 from public.profiles p
      where p.id = v_existing_owner and p.role = v_producer_role
        and coalesce(p.employment_status, true) and p.deleted_at is null
    ) then$s$,
  $s$    if private.can_produce(v_existing_owner, v_area_target, v_order.designer_id) then$s$);
select pg_temp.patch('public.designer_mutate_order_file(uuid,text,uuid,uuid,text,text,uuid,text)',
  $s$      where p.id = p_assigned_to and p.role = v_producer_role
        and coalesce(p.employment_status, true) and p.deleted_at is null$s$,
  $s$      where p.id = p_assigned_to and private.can_produce(p.id, v_area_target, v_order.designer_id)$s$);
select pg_temp.patch('public.designer_mutate_order_file(uuid,text,uuid,uuid,text,text,uuid,text)',
  $s$exists (
          select 1 from public.profiles p
          where p.id = order_production_assignments.assigned_to
            and p.role = v_producer_role
            and coalesce(p.employment_status, true) and p.deleted_at is null
        )$s$,
  $s$private.can_produce(order_production_assignments.assigned_to, v_area_target, v_order.designer_id)$s$, 2);
select pg_temp.patch('public.admin_intervene_order_legacy(uuid,text,text,text,timestamptz,uuid,jsonb)',
  $s$if assigned_user_id is null or not exists (
        select 1 from public.profiles p
        where p.id = assigned_user_id and p.role = area_row.producer_role
          and coalesce(p.employment_status, true) = true
      ) then$s$,
  $s$if not private.can_produce(assigned_user_id, area_row.code, old_order.designer_id) then$s$);

-- Once it has a file, it goes on with it whatever happens to the order.
select pg_temp.patch('public.reconcile_active_production_file_owner()', $s$      on area.producer_role = profile.role
$s$, $s$      on (area.producer_role = profile.role or profile.role = 'semi_admin')
$s$);
select pg_temp.patch('public.reconcile_active_production_file_owner()', $s$and profile.role = area.producer_role$s$, $s$and profile.role in (area.producer_role, 'semi_admin')$s$);
select pg_temp.patch('public.resolve_delivery_rework_recipient(uuid,text,uuid)', $s$v_profile.role <> v_expected_role$s$, $s$v_profile.role not in (v_expected_role, 'semi_admin')$s$);
select pg_temp.patch('public.resolve_delivery_rework_recipient(uuid,text,uuid)', $s$v_profile.role = v_expected_role$s$, $s$v_profile.role in (v_expected_role, 'semi_admin')$s$);
select pg_temp.patch('public.admin_order_edit_production_recipients(public.orders)', $s$and p.role = pa.producer_role$s$, $s$and p.role in (pa.producer_role, 'semi_admin')$s$, 2);
select pg_temp.patch('public.get_active_delivery_rework_context(uuid[])', $s$v_role is null or v_role <> 'admin' and not exists$s$, $s$v_role is null or v_role not in ('admin', 'semi_admin') and not exists$s$);
select pg_temp.patch('public.update_production_file_status(uuid,text,uuid)', $s$  if public.current_profile_is_admin() then$s$, $s$  if public.current_profile_role() in ('admin', 'semi_admin') then$s$);
select pg_temp.patch('public.will_complete_production_order(uuid)', $s$  if public.current_profile_is_admin() then$s$, $s$  if public.current_profile_role() in ('admin', 'semi_admin') then$s$);
select pg_temp.patch('public.my_production_orders()', $s$  -- What Entrega sent back to them.$s$, $s$  -- A Semi-Administrador, what they produce themselves.
  union
  select file.order_id from public.profiles person join public.order_production_files file on file.assigned_to = person.id
  where person.id = (select auth.uid()) and person.role = 'semi_admin' and person.deleted_at is null and coalesce(person.employment_status, true)
  -- What Entrega sent back to them.$s$);

-- Whoever designed it also chooses its printer. The leader sees it, and nobody else of the room starts it.
select pg_temp.patch('private.lock_production_file(uuid,boolean)', $s$v_leads boolean; v_works boolean;$s$, $s$v_leads boolean; v_works boolean; v_makes_own boolean;$s$);
select pg_temp.patch('private.lock_production_file(uuid,boolean)', $s$  v_leads := $s$, $s$  v_makes_own := coalesce(v_file.assigned_to = v_uid, false) and public.current_profile_role() = 'semi_admin';
  v_leads := v_makes_own or $s$);
select pg_temp.patch('public.start_production_file(uuid,boolean)', $s$  if p_started and v_file.printer_id is null$s$, $s$  if p_started and v_file.assigned_to is distinct from v_uid and not public.current_profile_is_admin()
    and exists (select 1 from public.profiles p where p.id = v_file.assigned_to and p.role = 'semi_admin' and coalesce(p.employment_status, true) and p.deleted_at is null) then
    raise exception 'Este archivo lo hace %, que también lo diseñó.', (select coalesce(nullif(btrim(name), ''), 'otra persona') from public.profiles where id = v_file.assigned_to);
  end if;
  if p_started and v_file.printer_id is null$s$);

-- ---------------------------------------------------------------------------------------------------------------------
-- Diseño sends it
-- ---------------------------------------------------------------------------------------------------------------------
select pg_temp.patch('public.save_order_invoice(uuid,jsonb,integer,boolean)', $s$  -- Whatever is sent, also again, is reviewed: it may charge something else.
  v_review boolean := p_send and public.billing_control_enabled();
$s$, $s$  v_free text := nullif(btrim(coalesce(p_invoice->>'free_reason', '')), '');
  v_missing text[];
$s$);
select pg_temp.patch('public.save_order_invoice(uuid,jsonb,integer,boolean)', $s$v_role not in ('designer', 'seller', 'semi_admin', 'admin')$s$, $s$v_role not in ('designer', 'semi_admin', 'admin')$s$);
select pg_temp.patch('public.save_order_invoice(uuid,jsonb,integer,boolean)', $s$  -- Administración can correct the one Caja has not collected, without returning it.$s$, $s$  -- Administración can correct the one that was not confirmed, without returning it.$s$);
select pg_temp.patch('public.save_order_invoice(uuid,jsonb,integer,boolean)', $s$  if not public.invoice_flow_enabled() then
    raise exception 'El trabajo con facturas está apagado. Envía la orden a Caja como siempre.';
  end if;
$s$, '');
select pg_temp.patch('public.save_order_invoice(uuid,jsonb,integer,boolean)', $s$La factura ya está en Caja.$s$, $s$La factura ya está en Control de caja.$s$);
select pg_temp.patch('public.save_order_invoice(uuid,jsonb,integer,boolean)', $s$  v_location := coalesce(p_invoice->>'client_location', 'shop');
$s$, $s$  v_location := coalesce(p_invoice->>'client_location', 'shop');
  if v_free is not null then v_plan := 'full'; end if;
  if char_length(v_free) > 300 then raise exception 'Explica en 300 letras o menos por qué no se cobra.'; end if;
$s$);
select pg_temp.patch('public.save_order_invoice(uuid,jsonb,integer,boolean)', $s$  if v_discount > v_subtotal then$s$, $s$  if v_free is not null then v_discount := v_subtotal; end if;
  if v_discount > v_subtotal then$s$);
select pg_temp.patch('public.save_order_invoice(uuid,jsonb,integer,boolean)', $s$    if v_subtotal - v_discount <= 0 then raise exception 'Agrega al menos un producto con su precio.'; end if;
$s$, $s$    if v_position = 0 then raise exception 'Agrega al menos un producto.'; end if;
    if v_subtotal - v_discount <= 0 and v_free is null then raise exception 'Agrega al menos un producto con su precio.'; end if;
    if not v_correction then
      if v_position > 2 then v_order.express := null; end if;
      v_missing := case when v_order.client_id is null then array['client'] else '{}' end || private.order_missing(v_order);
      if v_missing <> '{}' then raise exception 'Para enviar la orden falta %.', private.missing_words(v_missing); end if;
    end if;
$s$);
select pg_temp.patch('public.save_order_invoice(uuid,jsonb,integer,boolean)', $s$    needs_review = case when p_send then v_review else needs_review end,
    reviewing_by = null,
    reviewing_at = null,
$s$, $s$    free_reason = v_free,
    -- What was registered before charges something else now: whoever confirms it has to see it.
    reviewed_by = case when p_send then null else reviewed_by end,
    reviewed_at = case when p_send then null else reviewed_at end,
    reviewing_by = null,
    reviewing_at = null,
$s$);
select pg_temp.patch('public.save_order_invoice(uuid,jsonb,integer,boolean)', $s$  -- No cashier is assigned: the first one who collects it becomes the responsible of Caja.
$s$, $s$  perform set_config('app.neonprint_status_notice', 'quiet', true);
  -- Nobody is assigned: it waits for everybody in Control de caja.
$s$);
select pg_temp.patch('public.save_order_invoice(uuid,jsonb,integer,boolean)', $s$  where id = p_order_id;
  update public.order_return_handoffs$s$, $s$  where id = p_order_id;
  perform set_config('app.neonprint_status_notice', '', true);
  update public.order_return_handoffs$s$);
select pg_temp.patch('public.save_order_invoice(uuid,jsonb,integer,boolean)', $s$    private.active_people(case when v_review then 'billing' else 'quote' end),
    'order_assigned', case when v_correction or v_was_returned then 'Factura corregida' when v_review then 'Nueva factura por revisar' else 'Nueva factura por cobrar' end,
    'Factura ' || v_invoice.code || ' de ' || coalesce(nullif(v_invoice.client_name, ''), 'cliente')
      || case when v_correction then ': Administración la cambió.' when v_was_returned then ': ya corrigieron lo que devolviste.' else '.' end,$s$,
  $s$    array_remove(case when v_free is null then private.active_people('quote') else public.get_admin_user_ids() end, v_actor),
    'order_assigned', case when v_free is not null then 'Sin cobro por aprobar' when v_invoice.billing_code is not null then 'Cambió una orden ya registrada'
      when v_correction or v_was_returned then 'Orden corregida' else 'Nueva orden por confirmar' end,
    'Factura ' || v_invoice.code || ' de ' || coalesce(nullif(v_invoice.client_name, ''), 'cliente')
      || case when v_free is not null then ': ' || v_free || '.' when v_correction then ': Administración la cambió.' when v_was_returned then ': ya corrigieron lo que devolviste.' else '.' end
      || case when v_free is null and v_invoice.billing_code is not null then ' Ya estaba registrada con el código ' || v_invoice.billing_code || '.' else '' end,$s$);
select pg_temp.patch('public.save_order_invoice(uuid,jsonb,integer,boolean)',
  $s$jsonb_build_object('event_kind', case when v_review then 'invoice_to_review' else 'quote_assigned' end, 'invoice_id', v_invoice.id, 'invoice_number', v_invoice.code, 'actor_id', v_actor)
      || case when v_was_returned then jsonb_build_object('event_id', v_event) else '{}'::jsonb end$s$,
  $s$jsonb_build_object('event_kind', 'quote_assigned', 'event_id', v_event, 'invoice_id', v_invoice.id, 'invoice_number', v_invoice.code, 'actor_id', v_actor)$s$);

create or replace function private.require_invoice_receipt() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.client_location = 'whatsapp' and new.payment_plan <> 'credit' and new.free_reason is null and new.receipt_file_id is null then
    raise exception 'Adjunta la foto del comprobante de pago.';
  end if;
  return new;
end;
$$;

-- The express invoice waits for its files like the others: it leaves Diseño when they are there.
select pg_temp.patch('public.create_express_order(uuid,uuid,jsonb,text)', $s$'client_location', p_client_location), null, p_client_location = 'shop');$s$, $s$'client_location', p_client_location), null, false);$s$);
select pg_temp.patch('public.attach_express_file(uuid,integer,uuid)', $s$  perform public.designer_mutate_order_file($s$, $s$  perform set_config('app.neonprint_work_in_steps', 'on', true);
  perform public.designer_mutate_order_file($s$);
select pg_temp.patch('public.attach_express_file(uuid,integer,uuid)', $s$  return private.release_express_order(p_order_id);$s$, $s$  perform set_config('app.neonprint_work_in_steps', '', true);
  -- The ones from before could be confirmed without their files.
  if v_order.status = 'in_Quote' and private.release_order(p_order_id) then
    perform private.tell_confirmed(p_order_id, true);
    return true;
  end if;
  return false;$s$);
drop function private.release_express_order(uuid);

-- Takes back what was not confirmed yet, to change anything. The invoice keeps its number.
create function public.take_back_order_invoice(p_invoice_id uuid, p_expected_version integer) returns public.order_invoices
language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_order public.orders%rowtype;
  v_invoice public.order_invoices%rowtype;
begin
  select o.* into v_order from public.orders o join public.order_invoices i on i.order_id = o.id where i.id = p_invoice_id for update of o;
  if not found or coalesce(private.invoice_actor_role() not in ('designer', 'semi_admin', 'admin'), true) or not private.works_for(private.invoice_order_owner(v_order)) then
    raise exception 'Solo quien lleva la orden puede traerla de vuelta.';
  end if;
  select * into v_invoice from public.order_invoices where id = p_invoice_id for update;
  if v_invoice.version is distinct from p_expected_version then raise exception 'INVOICE_STALE'; end if;
  if v_invoice.status <> 'sent' or v_order.status <> 'in_Quote' or not private.invoice_order_is_open(v_order) then
    raise exception 'Solo se puede traer de vuelta una orden que no se ha confirmado.';
  end if;

  perform set_config('app.neonprint_order_command', 'on', true);
  perform set_config('app.neonprint_invoice_command', 'on', true);
  perform set_config('app.neonprint_status_notice', 'quiet', true);
  update public.order_invoices set status = 'draft', reviewing_by = null, reviewing_at = null, version = version + 1, updated_at = now()
  where id = p_invoice_id;
  update public.orders set status = case when designer_id is null then 'Pending' else 'in_Design' end, updated_at = clock_timestamp(), updated_by = v_actor
  where id = v_order.id;
  perform set_config('app.neonprint_status_notice', '', true);
  perform private.log_invoice_event(v_order.id, 'invoice_taken_back', jsonb_build_object('invoice_id', v_invoice.id, 'invoice_number', v_invoice.code));
  -- Whoever had it open, and everybody when it was already in the billing system.
  perform public.notify_many(
    array_remove(array_remove(case when v_invoice.billing_code is not null then private.active_people('quote')
      when v_invoice.reviewing_at > now() - interval '10 minutes' then array[v_invoice.reviewing_by] else '{}' end, null), v_actor),
    'order_updated', 'Diseño se llevó una orden',
    'Factura ' || v_invoice.code || ' de ' || coalesce(nullif(v_invoice.client_name, ''), 'cliente') || ': la va a cambiar.'
      || coalesce(' Ya estaba registrada con el código ' || v_invoice.billing_code || '.', ''),
    v_order.id, jsonb_build_object('event_kind', 'invoice_taken_back', 'event_id', gen_random_uuid(), 'invoice_id', v_invoice.id, 'invoice_number', v_invoice.code, 'actor_id', v_actor));
  perform set_config('app.neonprint_invoice_command', '', true);
  select * into v_invoice from public.order_invoices where id = p_invoice_id;
  return v_invoice;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- Control de caja
-- ---------------------------------------------------------------------------------------------------------------------
-- Only this post and Administración. A Semi-Administrador never touches money.
create or replace function private.can_collect_invoice(p_invoice_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(private.invoice_actor_role() in ('quote', 'admin'), false);
$$;

select pg_temp.patch('private.lock_sent_invoice(uuid,integer)', $s$  if not private.can_review_invoice(p_invoice_id) then raise exception 'Solo Control de facturación, Caja o Administración revisa las facturas.'; end if;$s$,
  $s$  if not private.can_collect_invoice(p_invoice_id) then raise exception 'Solo Control de caja o Administración revisa las facturas.'; end if;$s$);
select pg_temp.patch('public.take_invoice_review(uuid,boolean)', $s$  if not private.can_review_invoice(p_invoice_id) then raise exception 'Solo Control de facturación, Caja o Administración revisa las facturas.'; end if;$s$,
  $s$  if not private.can_collect_invoice(p_invoice_id) then raise exception 'Solo Control de caja o Administración revisa las facturas.'; end if;$s$);
select pg_temp.patch('public.take_invoice_review(uuid,boolean)', $s$status = 'sent' and needs_review$s$, $s$status = 'sent'$s$);
select pg_temp.patch('public.return_order_invoice(uuid,integer,text)', $s$private.can_review_invoice(p_invoice_id) then raise exception 'Solo Caja o Control de facturación puede devolver facturas.'$s$,
  $s$private.can_collect_invoice(p_invoice_id) then raise exception 'Solo Control de caja puede devolver facturas.'$s$);
drop function private.can_review_invoice(uuid);

-- Writes the code of the billing system, before or after the client pays. Until it is confirmed it can be called again.
create function public.register_order_invoice(p_invoice_id uuid, p_expected_version integer, p_code text) returns public.order_invoices
language plpgsql security definer set search_path = '' as $$
declare
  v_code text := nullif(btrim(coalesce(p_code, '')), '');
  v_old public.order_invoices%rowtype := private.lock_sent_invoice(p_invoice_id, p_expected_version);
  v_invoice public.order_invoices%rowtype;
begin
  if v_code is null then raise exception 'Escribe el código de facturación.'; end if;
  if char_length(v_code) > 40 then raise exception 'El código de facturación es demasiado largo.'; end if;
  if v_old.free_reason is not null then raise exception 'Una orden sin cobro no se registra.'; end if;
  if v_old.reviewed_at is not null and v_code = v_old.billing_code then return v_old; end if;
  update public.order_invoices set billing_code = v_code, reviewed_by = auth.uid(), reviewed_at = now(), version = version + 1, updated_at = now()
  where id = p_invoice_id returning * into v_invoice;
  perform private.log_invoice_event(v_invoice.order_id, case when v_old.reviewed_at is null then 'invoice_reviewed' else 'invoice_code_changed' end,
    jsonb_strip_nulls(jsonb_build_object('invoice_id', v_invoice.id, 'invoice_number', v_invoice.code, 'billing_code', v_code,
      'previous_billing_code', nullif(v_old.billing_code, v_code))));
  return v_invoice;
end;
$$;
drop function public.review_order_invoice(uuid, integer, text);

alter function public.correct_invoice_in_review(uuid, integer, jsonb, numeric, text) rename to correct_sent_invoice;
select pg_temp.patch('public.correct_sent_invoice(uuid,integer,jsonb,numeric,text)', $s$  if not v_old.needs_review then raise exception 'Esta factura ya se revisó: devuélvela para corregirla.'; end if;
$s$, $s$  if v_old.free_reason is not null then raise exception 'Una orden sin cobro no lleva precio: devuélvela a Diseño.'; end if;
$s$);
select pg_temp.patch('public.correct_sent_invoice(uuid,integer,jsonb,numeric,text)', $s$set discount = v_discount, total = v_subtotal - v_discount, version$s$, $s$set discount = v_discount, total = v_subtotal - v_discount, reviewed_by = null, reviewed_at = null, version$s$);
select pg_temp.patch('public.correct_sent_invoice(uuid,integer,jsonb,numeric,text)', $s$'Control de facturación corrigió$s$, $s$'Control de caja corrigió$s$);

-- The invoice or the receipt of the billing system, for the designer to send to the client.
create function public.attach_official_invoice(p_invoice_id uuid, p_file_id uuid) returns public.order_invoices
language plpgsql security definer set search_path = '' as $$
declare
  v_invoice public.order_invoices%rowtype;
begin
  if not private.can_collect_invoice(p_invoice_id) then raise exception 'Solo Control de caja o Administración adjunta la factura oficial.'; end if;
  select * into v_invoice from public.order_invoices where id = p_invoice_id for update;
  if v_invoice.id is null or v_invoice.status not in ('sent', 'partial', 'paid', 'credit') then raise exception 'Esta factura ya no está disponible.'; end if;
  if not coalesce(private.is_invoice_receipt(p_file_id, v_invoice.order_id), false) then raise exception 'El archivo no pertenece a esta orden.'; end if;
  update public.order_invoices set official_file_id = p_file_id, updated_at = now() where id = p_invoice_id returning * into v_invoice;
  perform private.log_invoice_event(v_invoice.order_id, 'official_invoice_attached', jsonb_build_object('invoice_id', v_invoice.id, 'invoice_number', v_invoice.code));
  perform public.notify_many(array_remove(array_remove(array[v_invoice.owner_id], null), auth.uid()), 'order_updated', 'Ya tienes la factura oficial',
    'Control de caja adjuntó la de ' || coalesce(nullif(v_invoice.client_name, ''), 'cliente') || '. Puedes mandársela al cliente.', v_invoice.order_id,
    jsonb_build_object('event_kind', 'official_invoice_attached', 'event_id', gen_random_uuid(), 'invoice_id', v_invoice.id, 'invoice_number', v_invoice.code));
  return v_invoice;
end;
$$;

-- The confirmation.
select pg_temp.patch('public.collect_order_invoice(uuid,integer,text,numeric,text,text,text,uuid)', $s$'Solo Caja puede cobrar facturas.'$s$, $s$'Solo Control de caja o Administración confirma pagos.'$s$);
select pg_temp.patch('public.collect_order_invoice(uuid,integer,text,numeric,text,text,text,uuid)', $s$  if v_invoice.status = 'sent' and v_invoice.needs_review then raise exception 'Control de facturación todavía no revisa esta factura.'; end if;
$s$, $s$  if v_invoice.status = 'sent' and v_invoice.billing_code is not null and v_invoice.reviewed_at is null then
    raise exception 'La factura cambió después de registrarla con el código %. Guarda primero su código.', v_invoice.billing_code;
  end if;
  if v_invoice.free_reason is not null and (private.invoice_actor_role() <> 'admin' or p_mode is distinct from 'full') then
    raise exception 'Una orden sin cobro la aprueba Administración.';
  end if;
$s$);
select pg_temp.patch('public.collect_order_invoice(uuid,integer,text,numeric,text,text,text,uuid)', $s$'La orden no está disponible para Caja.'$s$, $s$'La orden no está disponible para Control de caja.'$s$);
select pg_temp.patch('public.collect_order_invoice(uuid,integer,text,numeric,text,text,text,uuid)', $s$  v_code := case when v_first$s$, $s$  v_code := case when v_invoice.free_reason is not null then v_invoice.code when v_first$s$);
select pg_temp.patch('public.collect_order_invoice(uuid,integer,text,numeric,text,text,text,uuid)', $s$  -- The code of the paper that Caja gives to the client.$s$, $s$  -- The code of the billing system; without cobro, its own.$s$);
select pg_temp.patch('public.collect_order_invoice(uuid,integer,text,numeric,text,text,text,uuid)', $s$  if p_mode = 'credit' and private.invoice_actor_role() = 'semi_admin' then raise exception 'El crédito lo autoriza Caja.'; end if;
$s$, '');
select pg_temp.patch('public.collect_order_invoice(uuid,integer,text,numeric,text,text,text,uuid)', $s$    billing_code = v_code,$s$, $s$    billing_code = case when v_invoice.free_reason is null then v_code end,
    reviewed_by = coalesce(reviewed_by, v_actor),
    reviewed_at = coalesce(reviewed_at, now()),
    reviewing_by = null,
    reviewing_at = null,$s$);
select pg_temp.patch('public.collect_order_invoice(uuid,integer,text,numeric,text,text,text,uuid)', $s$    if v_first then perform set_config('app.neonprint_production_authorization', 'on', true); end if;
$s$, $s$    if v_first then
      perform set_config('app.neonprint_production_authorization', 'on', true);
      perform set_config('app.neonprint_status_notice', 'quiet', true);
    end if;
$s$);
select pg_temp.patch('public.collect_order_invoice(uuid,integer,text,numeric,text,text,text,uuid)', $s$    perform set_config('app.neonprint_production_authorization', '', true);
$s$, $s$    perform set_config('app.neonprint_production_authorization', '', true);
    perform set_config('app.neonprint_status_notice', '', true);
$s$);
do $$
declare
  v_def text := replace(pg_get_functiondef('public.collect_order_invoice(uuid,integer,text,numeric,text,text,text,uuid)'::regprocedure), chr(13), '');
  v_from integer := strpos(v_def, '    v_released := private.release_express_order(v_order.id);');
  v_to integer := strpos(v_def, $s$  end if;
  perform set_config('app.neonprint_invoice_command', '', true);
  return v_invoice;$s$);
begin
  if v_from = 0 or v_to < v_from then raise exception 'Could not patch the notices of collect_order_invoice'; end if;
  execute left(v_def, v_from - 1) || $s$    perform private.tell_confirmed(v_order.id, private.release_order(v_order.id));
$s$ || substr(v_def, v_to);
end $$;
select pg_temp.patch('public.collect_order_invoice(uuid,integer,text,numeric,text,text,text,uuid)', $s$  v_released boolean;
$s$, '');

select pg_temp.patch('public.correct_collected_invoice(uuid,integer,jsonb,numeric,text,text)', $s$  if v_order.status = 'cancelled' or$s$, $s$  if v_old.free_reason is not null then raise exception 'Esta orden es sin cobro: no tiene precio que corregir.'; end if;
  if v_order.status = 'cancelled' or$s$);
select pg_temp.patch('public.change_invoice_billing_code(uuid,integer,text)', $s$  if coalesce(v_role, '') not in ('admin', 'billing') and private.can_collect_invoice(p_invoice_id) is not true then
    raise exception 'Solo Control de facturación, Caja o Administración puede cambiar el código de facturación.';$s$,
  $s$  if not private.can_collect_invoice(p_invoice_id) then
    raise exception 'Solo Control de caja o Administración puede cambiar el código de facturación.';$s$);
select pg_temp.patch('public.change_invoice_billing_code(uuid,integer,text)', $s$  v_role text := private.invoice_actor_role();
$s$, '');
select pg_temp.patch('public.change_invoice_billing_code(uuid,integer,text)', $s$El código de facturación se escribe al cobrar la factura.$s$, $s$El código de facturación se escribe al registrar la factura.$s$);
select pg_temp.patch('public.cashier_paid_without_receipt_is_current(uuid,text,timestamptz)', $s$actor.role in ('quote', 'admin', 'semi_admin', 'billing')$s$, $s$actor.role in ('quote', 'admin', 'semi_admin')$s$);

-- A confirmation that should not have been, while nobody started to produce. What was received is taken out with its opposite.
create function public.undo_invoice_confirmation(p_invoice_id uuid, p_expected_version integer, p_reason text) returns public.order_invoices
language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_order public.orders%rowtype;
  v_invoice public.order_invoices%rowtype;
  v_producers uuid[];
begin
  if not private.can_collect_invoice(p_invoice_id) then raise exception 'Solo Control de caja o Administración deshace una confirmación.'; end if;
  if v_reason is null then raise exception 'Escribe por qué se deshace.'; end if;
  if char_length(v_reason) > 500 then raise exception 'Explícalo en 500 letras o menos.'; end if;
  select o.* into v_order from public.orders o join public.order_invoices i on i.order_id = o.id where i.id = p_invoice_id for update of o;
  if not found then raise exception 'La orden de esta factura ya no existe.'; end if;
  select * into v_invoice from public.order_invoices where id = p_invoice_id for update;
  if v_invoice.version is distinct from p_expected_version then raise exception 'INVOICE_STALE'; end if;
  if v_invoice.status not in ('partial', 'paid', 'credit') then raise exception 'Esta factura no está confirmada.'; end if;
  if v_invoice.free_reason is not null and private.invoice_actor_role() <> 'admin' then raise exception 'Una orden sin cobro la aprueba Administración.'; end if;
  if not private.invoice_order_is_open(v_order) then raise exception 'La orden está bloqueada o archivada.'; end if;
  perform 1 from public.order_production_files f where f.order_id = v_order.id for update;
  if v_order.status not in ('in_Quote', 'in_Production') or exists (
    select 1 from public.order_production_files f where f.order_id = v_order.id and (f.machine_started_at is not null or f.status not in ('pending', 'in_production'))
  ) then
    raise exception 'Ya empezaron a producirla: solo Administración puede corregir la factura.';
  end if;

  perform set_config('app.neonprint_order_command', 'on', true);
  perform set_config('app.neonprint_invoice_command', 'on', true);
  perform set_config('app.neonprint_confirmation_undo', v_order.id::text, true);
  perform set_config('app.neonprint_status_notice', 'quiet', true);
  insert into public.order_invoice_payments(invoice_id, amount, method, reference, received_by)
  select p_invoice_id, -sum(p.amount), p.method, 'Confirmación deshecha', v_actor from public.order_invoice_payments p
  where p.invoice_id = p_invoice_id group by p.method having sum(p.amount) <> 0;
  update public.accounts_receivable set status = 'void', voided_at = now(), voided_by = v_actor, void_reason = v_reason, updated_at = now()
  where order_id = v_order.id and status = 'open';
  v_producers := array(select distinct f.assigned_to from public.order_production_files f where f.order_id = v_order.id and f.assigned_to is not null and v_order.status = 'in_Production');
  update public.order_invoices set status = 'sent', paid = 0, authorized_by = null, authorized_at = null, version = version + 1, updated_at = now()
  where id = p_invoice_id returning * into v_invoice;
  update public.orders set status = 'in_Quote', payment_status = 'Pending_Payment', invoice_payment = null, invoice_number = v_invoice.code, quote_id = null,
    updated_at = clock_timestamp(), updated_by = v_actor
  where id = v_order.id;
  update public.order_production_files set status = 'pending', started_at = null, printer_id = null, updated_by = v_actor, updated_at = now()
  where order_id = v_order.id;
  perform private.log_invoice_event(v_order.id, 'invoice_confirmation_undone',
    jsonb_build_object('invoice_id', v_invoice.id, 'invoice_number', v_invoice.code, 'reason', v_reason));
  perform set_config('app.neonprint_status_notice', '', true);
  perform set_config('app.neonprint_confirmation_undo', '', true);
  perform set_config('app.neonprint_invoice_command', '', true);
  perform public.notify_many(
    array(select distinct person.id from unnest(array[v_invoice.owner_id, v_order.seller_id] || v_producers) as person(id) where person.id is not null and person.id <> v_actor),
    'order_updated', 'Se deshizo la confirmación de un pago',
    'Orden de ' || coalesce(nullif(v_order.client_name, ''), 'cliente') || ': no la produzcan todavía. ' || v_reason, v_order.id,
    jsonb_build_object('event_kind', 'invoice_confirmation_undone', 'event_id', gen_random_uuid(), 'invoice_id', v_invoice.id, 'invoice_number', v_invoice.code, 'actor_id', v_actor));
  return v_invoice;
end;
$$;
select pg_temp.patch('public.enforce_partial_payment_order_guards()', $s$     and not v_authorized_partial_resolution and v_role <> 'admin' then$s$,
  $s$     and not v_authorized_partial_resolution and v_role <> 'admin' and current_setting('app.neonprint_confirmation_undo', true) is distinct from old.id::text then$s$);
select pg_temp.patch('public.enforce_partial_payment_order_guards()', $s$    and not (old.status = 'cancelled' and new.status <> 'cancelled' and new.payment_status = 'Pending_Payment') then$s$,
  $s$    and not (old.status = 'cancelled' and new.status <> 'cancelled' and new.payment_status = 'Pending_Payment')
    and current_setting('app.neonprint_confirmation_undo', true) is distinct from old.id::text then$s$);

-- "Terminar de pasar": a paid order that was left waiting, without charging it again.
create function public.pass_confirmed_order(p_order_id uuid, p_expected_updated_at timestamptz) returns public.orders
language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_role text := private.invoice_actor_role();
  v_order public.orders%rowtype;
  v_missing text[];
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'La orden no existe.'; end if;
  if coalesce(v_role, '') not in ('quote', 'admin') and not (coalesce(v_role, '') in ('designer', 'semi_admin') and v_order.designer_id = v_actor
     -- Without its authorization, as after it was blocked, somebody has to look at it first.
     and (v_order.status = 'in_Design' or v_order.production_authorized_at is not null)) then
    raise exception 'Solo Control de caja, Administración o quien la diseñó la termina de pasar.';
  end if;
  if p_expected_updated_at is null or v_order.updated_at is distinct from p_expected_updated_at then raise exception 'ORDER_STALE'; end if;
  if v_order.status not in ('in_Design', 'in_Quote') or v_order.payment_status not in ('pagado', 'parcial', 'credito') or not private.invoice_order_is_open(v_order) then
    raise exception 'Esta orden no está pagada o ya pasó.';
  end if;
  perform private.repair_order_people(v_order);
  v_missing := private.order_missing(v_order);
  if v_missing <> '{}' then raise exception 'Para pasarla a Producción falta %.', private.missing_words(v_missing); end if;

  perform set_config('app.neonprint_order_command', 'on', true);
  if v_order.status = 'in_Design' or v_order.production_authorized_at is null then
    perform set_config('app.neonprint_invoice_command', 'on', true);
    perform set_config('app.neonprint_production_authorization', 'on', true);
    perform set_config('app.neonprint_status_notice', 'quiet', true);
    update public.orders set status = 'in_Quote', return_reason = null, returned_to_designer_at = null, updated_at = clock_timestamp(), updated_by = v_actor,
      production_authorized_at = now(),
      -- Who confirmed the payment; without an invoice, whoever passes it.
      production_authorized_by = coalesce((select i.authorized_by from public.order_invoices i where i.order_id = p_order_id and i.status in ('partial', 'paid', 'credit')), v_actor)
    where id = p_order_id;
    perform set_config('app.neonprint_status_notice', '', true);
    perform set_config('app.neonprint_production_authorization', '', true);
    perform set_config('app.neonprint_invoice_command', '', true);
  end if;
  if not private.release_order(p_order_id) then raise exception 'La orden no pudo pasar a Producción. Administración tiene que revisarla.'; end if;
  perform private.tell_confirmed(p_order_id, true);
  select * into v_order from public.orders where id = p_order_id;
  return v_order;
end;
$$;

-- An invoice that was already registered and no longer counts has to be voided in the billing system too.
select pg_temp.patch('private.tell_registered_invoice_void()', $s$private.active_people('billing')$s$, $s$array_remove(private.active_people('quote'), auth.uid())$s$);
drop trigger trg_tell_registered_invoice_void on public.order_invoices;
create trigger trg_tell_registered_invoice_void after update of status on public.order_invoices
  for each row when (new.status = 'void' and old.status <> 'void' and new.billing_code is not null)
  execute function private.tell_registered_invoice_void();

create or replace function private.record_new_invoice_receipts() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.order_assignment_receipts (order_id, user_id, assignment_module, assignment_source, source_assignment_id)
  select new.order_id, person, 'quote', 'order_invoices.status', new.id from unnest(private.active_people('quote')) person;
  return null;
end;
$$;
drop trigger order_invoices_new_receipts on public.order_invoices;
create trigger order_invoices_new_receipts after update of status on public.order_invoices
  for each row when (new.status = 'sent' and old.status <> 'sent') execute function private.record_new_invoice_receipts();

-- ---------------------------------------------------------------------------------------------------------------------
-- What each one reads and hears
-- ---------------------------------------------------------------------------------------------------------------------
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
-- Also when Diseño takes one back: it has to leave the list.
select pg_temp.patch('private.broadcast_order_invoice()', $s$(p.role in ('quote', 'billing') and new.status <> 'draft')$s$, $s$(p.role = 'quote' and (new.status <> 'draft' or new.number is not null))$s$);
-- Everybody in Control de caja works on the same list.
select pg_temp.patch('public.order_realtime_recipient_ids(public.orders,public.orders)', $s$    union all select unnest(public.admin_order_edit_production_recipients(order_row)) from order_versions$s$,
  $s$    union all select unnest(private.active_people('quote')) from order_versions where (order_row).status = 'in_Quote'
    union all select unnest(public.admin_order_edit_production_recipients(order_row)) from order_versions$s$);

select pg_temp.patch('public.list_order_invoices(text,uuid)', $s$v_role not in ('quote', 'billing', 'admin', 'semi_admin')$s$, $s$v_role not in ('quote', 'admin')$s$);
select pg_temp.patch('public.list_order_invoices(text,uuid)', $s$'Solo Caja o Administración puede ver las facturas.'$s$, $s$'Solo Control de caja o Administración puede ver las facturas.'$s$);
select pg_temp.patch('public.list_order_invoices(text,uuid)', $s$v_role not in ('quote', 'billing'))$s$, $s$v_role <> 'quote')$s$);
select pg_temp.patch('public.list_order_invoices(text,uuid)', $s$          from public.order_files f where f.id = i.receipt_file_id and f.deleted_at is null),
$s$, $s$          from public.order_files f where f.id = i.receipt_file_id and f.deleted_at is null),
        'official_reference', (select f.provider || '://' || f.bucket || '/' || f.object_key
          from public.order_files f where f.id = i.official_file_id and f.deleted_at is null),
$s$);
-- What was asked and its files travel while somebody has to look at them.
select pg_temp.patch('public.list_order_invoices(text,uuid)', $s$'designer_id', o.designer_id, 'seller_name', seller.name, 'description', case when i.needs_review then o.description end,
          'preview_image', case when i.needs_review then o.preview_image end, 'express', o.express, 'is_ready', o.express is not null and private.express_is_ready(o)) end$s$,
  $s$'designer_id', o.designer_id, 'seller_name', seller.name, 'updated_at', o.updated_at, 'express', o.express,
          'authorized_at', o.production_authorized_at,
          'missing', case when o.status = 'in_Quote' then to_jsonb(private.order_missing(o)) end,
          'is_started', coalesce(work.is_started, false), 'description', case when is_open.yes then o.description end,
          'preview_image', case when is_open.yes then o.preview_image end, 'files', case when is_open.yes then work.files end) end$s$);
select pg_temp.patch('public.list_order_invoices(text,uuid)', $s$      left join public.profiles seller on seller.id = o.seller_id
$s$, $s$      left join public.profiles seller on seller.id = o.seller_id
      cross join lateral (select coalesce(i.status = 'sent' or i.id = p_invoice_id, false) as yes) is_open
      left join lateral (
        select bool_or(f.machine_started_at is not null or f.status not in ('pending', 'in_production')) as is_started,
          jsonb_agg(jsonb_build_object('id', f.id, 'name', f.public_label, 'url', f.url, 'filename', f.filename, 'area', f.production_area_code,
            'type', f.print_type, 'person', person.name) order by f.created_at, f.id) as files
        from public.order_production_files f
        left join public.order_production_assignments opa on opa.order_id = f.order_id and opa.production_area_code = f.production_area_code
        left join public.profiles person on person.id = coalesce(f.assigned_to, opa.assigned_to)
        where f.order_id = o.id
      ) work on true
$s$);
drop function private.express_is_ready(public.orders);

select pg_temp.patch('public.get_cash_count(date)', $s$private.invoice_actor_role() not in ('quote', 'admin', 'semi_admin')$s$, $s$private.invoice_actor_role() not in ('quote', 'admin')$s$);
select pg_temp.patch('public.get_cash_count(date)', $s$'Solo Caja o Administración$s$, $s$'Solo Control de caja o Administración$s$);

select pg_temp.patch('public.get_order_invoice_timeline(uuid)', $s$' enviada a Caja'$s$, $s$' enviada a Control de caja'$s$);
select pg_temp.patch('public.get_order_invoice_timeline(uuid)', $s$' revisada, código '$s$, $s$' registrada con el código '$s$);
select pg_temp.patch('public.get_order_invoice_timeline(uuid)', $s$' corregida al revisarla'$s$, $s$' corregida por Control de caja'$s$);
select pg_temp.patch('public.get_order_invoice_timeline(uuid)', $s$        when 'production_authorized' then 'Factura ' || (e.changes->>'invoice_number') || ' autorizada'
$s$, $s$        when 'production_authorized' then 'Pago de la factura ' || (e.changes->>'invoice_number') || ' confirmado' || case when p.role = 'admin' then ' por Administración' else '' end
        when 'invoice_confirmation_undone' then 'Se deshizo la confirmación de la factura ' || (e.changes->>'invoice_number')
        when 'invoice_taken_back' then 'Diseño se llevó de vuelta la factura ' || (e.changes->>'invoice_number')
        when 'official_invoice_attached' then 'Factura oficial de ' || (e.changes->>'invoice_number') || ' adjunta'
$s$);
select pg_temp.patch('public.get_order_invoice_timeline(uuid)', $s$          'invoice_code_changed', 'invoice_reviewed')$s$, $s$          'invoice_code_changed', 'invoice_reviewed', 'invoice_confirmation_undone', 'invoice_taken_back', 'official_invoice_attached')$s$);

-- Each command of this flow tells its people once; the general notices of a change of stage or payment would repeat it.
select pg_temp.patch('public.handle_order_change_notification()', $s$    jsonb_build_object('old', to_jsonb(old), 'new', to_jsonb(new))
  );
$s$, $s$    jsonb_build_object('old', to_jsonb(old), 'new', to_jsonb(new))
  );
  if current_setting('app.neonprint_status_notice', true) = 'quiet' then return new; end if;
$s$);
select pg_temp.patch('public.handle_order_milestone_notification()', $s$  if current_setting('app.neonprint_order_command', true) is not distinct from 'delivery_rework' then return new; end if;
$s$, $s$  if current_setting('app.neonprint_order_command', true) is not distinct from 'delivery_rework' then return new; end if;
  if current_setting('app.neonprint_status_notice', true) = 'quiet' then return new; end if;
$s$);

-- Whoever attends the client is the one who designs.
select pg_temp.patch('public.handle_order_milestone_notification()', $s$  where p.id = any(v_requesters) and p.role = 'seller' and$s$,
  $s$  where p.id = coalesce(new.designer_id, new.seller_id, new.created_by) and p.role in ('designer', 'seller') and$s$);
select pg_temp.patch('public.notification_should_push(text,text,text)', $s$'admin_intervention_notice', 'credit_client_reminder_due'
    )
    when p_event_kind = 'status_changed'$s$, $s$'admin_intervention_notice', 'credit_client_reminder_due',
      'paid_without_producer', 'release_failed'
    )
    when p_event_kind = 'status_changed'$s$);
select pg_temp.patch('public.notification_should_push(text,text,text)', $s$      'production_authorized', 'partial_payment_completed',$s$,
  $s$      'production_authorized', 'partial_payment_completed', 'invoice_confirmation_undone', 'official_invoice_attached', 'invoice_taken_back',$s$);

-- Its numbers: from when the order arrived until its payment was confirmed.
do $$
declare
  v_def text := replace(pg_get_functiondef('public.admin_team_productivity(date,date,date)'::regprocedure), chr(13), '');
  v_from integer := strpos(v_def, '    -- Control: from when the invoice was sent until it had its code.');
  v_to integer := strpos(v_def, $s$    select 'production', w.person_id,$s$);
begin
  if v_from = 0 or v_to < v_from then raise exception 'Could not patch admin_team_productivity'; end if;
  execute left(v_def, v_from - 1) || substr(v_def, v_to);
end $$;
select pg_temp.patch('public.admin_team_productivity(date,date,date)', $s$private.work_hours(greatest(max(v.entered), max(i.reviewed_at at time zone v_zone)), o.charged)$s$, $s$private.work_hours(max(v.entered), o.charged)$s$);
select pg_temp.patch('public.admin_team_productivity(date,date,date)', $s$and v.entered <= o.charged
    left join public.order_invoices i on i.order_id = o.order_id and i.status <> 'void'$s$, $s$and v.entered <= o.charged$s$);
select pg_temp.patch('public.admin_team_productivity(date,date,date)', $s$    -- From when it reached Caja, the last time, until Caja authorised it.$s$, $s$    -- From when it reached Control de caja, the last time, until its payment was confirmed.$s$);
select pg_temp.patch('public.admin_team_productivity(date,date,date)', $s$ when 'review' then 'billing'$s$, '');
select pg_temp.patch('public.admin_team_productivity(date,date,date)', $s$case when o.status = 'in_Quote' and exists (select 1 from public.order_invoices i where i.order_id = o.id and i.status = 'sent' and i.needs_review) then 'review'
      when o.status <> 'in_Quote'$s$, $s$case when o.status <> 'in_Quote'$s$);
select pg_temp.patch('public.admin_team_productivity(date,date,date)', $s$    -- Once Caja said yes, whoever prepared the order has to send it to Producción.$s$, $s$    -- Paid and still here: something of the work is missing.$s$);
select pg_temp.patch('public.admin_team_productivity(date,date,date)', $s$ ('billing', 'billing'),$s$, '');

-- ---------------------------------------------------------------------------------------------------------------------
-- Administración and Semi-Administrador
-- ---------------------------------------------------------------------------------------------------------------------
do $$
declare
  v_def text := replace(pg_get_functiondef('public.admin_order_action_policy(uuid)'::regprocedure), chr(13), '');
  v_cut record;
  v_from integer;
  v_to integer;
begin
  -- Nobody sells or collects by hand any more: the invoice does it.
  for v_cut in select * from (values
    ($s$    v_items := v_items || private.admin_action_item('assign_seller',$s$, $s$    if v_order.status = 'in_Design' and v_internal then$s$),
    ($s$    elsif v_order.status = 'in_Quote' then
      v_items := v_items || private.admin_action_item('set_quote_assignee',$s$, $s$    elsif v_order.status in ('in_Production', 'in_Termination') then
      v_items := v_items || private.admin_action_item('reassign_production'$s$),
    ($s$    elsif v_order.status in ('Pending', 'in_Design') then
      v_reason := $s$, $s$    end if;
    if v_order.status = 'in_Quote' then
      v_reason := $s$),
    ($s$      v_reason := case when v_order.commercial_review_required$s$, $s$      if v_internal then
        v_items := v_items || private.admin_action_item('return_to_design'$s$),
    ($s$    if v_order.status in ('in_Design', 'in_Quote') then
      v_items := v_items || private.admin_action_item('route_sales'$s$, $s$    if v_order.status = 'in_Completed' then
      v_reason := $s$),
    ($s$    if v_order.status in ('in_Production', 'in_Termination', 'in_Completed') then
      v_items := v_items || private.admin_action_item('return_to_quote'$s$, $s$    -- Pago: $s$),
    ($s$    if v_order.status = 'in_Quote' and v_order.payment_status <> 'credito' then$s$, $s$    elsif v_order.status in ('in_Production', 'in_Termination', 'in_Completed') and v_order.payment_status = 'parcial' then$s$)
  ) cut(first_line, next_line) loop
    v_from := strpos(v_def, v_cut.first_line);
    v_to := strpos(substr(v_def, greatest(v_from, 1)), v_cut.next_line) + v_from - 1;
    if v_from = 0 or v_to < v_from then raise exception 'Could not patch admin_order_action_policy: %', v_cut.first_line; end if;
    v_def := left(v_def, v_from - 1) || substr(v_def, v_to);
  end loop;
  execute replace(v_def, $s$    elsif v_order.status in ('in_Production', 'in_Termination', 'in_Completed') and v_order.payment_status = 'parcial' then$s$,
    $s$    if v_order.status in ('in_Production', 'in_Termination', 'in_Completed') and v_order.payment_status = 'parcial'
      and not exists (select 1 from public.order_invoices i where i.order_id = p_order_id and i.status <> 'void') then$s$);
end $$;
select pg_temp.patch('public.admin_order_action_policy(uuid)', $s$    -- Responsables: el vendedor en todas las etapas y el responsable de la etapa actual.$s$, $s$    -- Responsables: el de la etapa actual.$s$);
select pg_temp.patch('public.admin_order_action_policy(uuid)', $s$    -- Mover la orden: la etapa siguiente y las anteriores.$s$, $s$    -- Mover la orden. De Diseño sale con su factura, y a Producción pasa con su pago confirmado.$s$);
select pg_temp.patch('public.admin_order_action_policy(uuid)', $s$    -- Pago: en Caja, o para completar un pago parcial después de Caja. Un crédito se salda solo desde Caja.$s$, $s$    -- Pago: solo el resto de una orden de antes, que no tiene factura.$s$);

-- Diseño carries every order, also the ones whose client brought the design.
select pg_temp.patch('public.admin_order_action_policy(uuid)', $s$v_order.status = 'in_Design' and v_internal$s$, $s$v_order.status = 'in_Design'$s$, 2);
select pg_temp.patch('public.admin_order_action_policy(uuid)', $s$    if (v_order.status = 'Pending' and not v_internal) or ($s$, $s$    if ($s$);
select pg_temp.patch('public.admin_order_action_policy(uuid)', $s$    if v_order.status = 'Pending' and v_internal then$s$, $s$    if v_order.status = 'Pending' then$s$);
select pg_temp.patch('public.admin_order_action_policy(uuid)', $s$      if v_internal then
        v_items := v_items || private.admin_action_item('return_to_design', 'Regresar a Diseño', 'move', 'stage_transfer', v_transition);
      end if;
$s$, $s$      v_items := v_items || private.admin_action_item('return_to_design', 'Regresar a Diseño', 'move', 'stage_transfer', v_transition);
$s$);
select pg_temp.patch('public.admin_order_action_policy(uuid)', $s$  v_internal := coalesce(v_order.order_design_type = 'INTERNAL_DESING', false);
$s$, '');
select pg_temp.patch('public.admin_order_action_policy(uuid)', $s$  v_internal boolean;
$s$, '');
select pg_temp.patch('public.admin_manage_order_legacy(uuid,text,text,text,timestamptz,uuid,jsonb)', $s$    if old_order.order_design_type <> 'INTERNAL_DESING' then
      raise exception 'Esta accion solo aplica a Diseno Interno.';
    end if;
$s$, '', 3);
-- One that is opened again goes on in Diseño; without a designer, whoever opens it has it.
select pg_temp.patch('public.admin_execute_order_command_legacy(uuid,text,jsonb,text,text,timestamptz,text)',
  $s$    v_previous_status := coalesce(v_old.cancelled_from_status, 'Pending');$s$, $s$    v_previous_status := coalesce(nullif(v_old.cancelled_from_status, 'Pending'), 'in_Design');$s$);
select pg_temp.patch('public.admin_execute_order_command_legacy(uuid,text,jsonb,text,text,timestamptz,text)',
  $s$    if v_previous_status not in ('Pending', 'in_Design') and private.order_lacks_invoice(v_old) then
      v_previous_status := case when private.invoice_order_owner(v_old) = v_old.designer_id then 'in_Design' else 'Pending' end;
    end if;
    update public.orders set status = v_previous_status,$s$,
  $s$    if private.order_lacks_invoice(v_old) then v_previous_status := 'in_Design'; end if;
    update public.orders set status = v_previous_status, designer_id = coalesce(designer_id, case when v_previous_status = 'in_Design' then v_actor end),$s$);
select pg_temp.patch('public.admin_preview_order_command(uuid,text,jsonb)', $s$coalesce(v_order.cancelled_from_status, 'Pending')$s$, $s$coalesce(nullif(v_order.cancelled_from_status, 'Pending'), 'in_Design')$s$);
-- An order starts in Diseño, whoever creates it.
select pg_temp.patch('public.admin_create_order(uuid,jsonb,text,uuid)', $s$  if p_stage is null or p_stage not in ('sales', 'design') then$s$, $s$  if p_stage is distinct from 'design' then$s$);
create function public.semi_admin_create_order(p_idempotency_key uuid, p_order jsonb, p_designer uuid) returns public.orders
language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := public.require_active_semi_admin_actor();
  v_order public.orders%rowtype;
begin
  if p_designer is distinct from v_actor and not coalesce(p_designer = any (private.active_people('designer')), false) then raise exception 'Elige quién la diseña.'; end if;
  if coalesce(p_order->>'order_design_type', '') <> 'INTERNAL_DESING' then raise exception 'La orden empieza en Diseño.'; end if;
  -- Its code comes from Control de caja.
  v_order := public.semi_admin_create_order_with_client(p_idempotency_key, p_order || '{"invoice_assignment_mode": "cashier", "invoice_number": ""}');
  -- A retry of one that was already created changes nothing.
  if v_order.status <> 'Pending' then return v_order; end if;
  perform set_config('app.neonprint_order_command', 'on', true);
  update public.orders set designer_id = p_designer, status = 'in_Design', updated_by = v_actor, updated_at = clock_timestamp()
  where id = v_order.id returning * into v_order;
  return v_order;
end;
$$;

-- What was left of Caja in a Semi-Administrador.
select pg_temp.patch('public.semi_admin_execute_order_command(uuid,text,jsonb,timestamptz)', $s$  if lower(coalesce(p_action, '')) in ('register_payment','set_payment','mark_credit','grant_credit','payment_operations') then
    raise exception 'Solo el responsable asignado de Caja puede gestionar pagos, comprobantes o crédito.';
  end if;
  if p_action = 'route_production' then
    select * into v_order from public.semi_admin_route_order_to_production_v2(
      p_order_id, coalesce(p_payload->'area_assignments', '{}'::jsonb), p_expected_updated_at
    );
    return jsonb_build_object('order', to_jsonb(v_order));
  end if;
$s$, $s$  if p_action is null or p_action not in ('update_order', 'stage_responsibility', 'send_to_designer', 'mark_delivered')
     or (p_action = 'stage_responsibility' and coalesce(p_payload->>'stage', '') not in ('design', 'delivery')) then
    raise exception 'Un Semi-Administrador no puede hacer esto.';
  end if;
$s$);
select pg_temp.patch('public.semi_admin_execute_order_command(uuid,text,jsonb,timestamptz)', $s$  v_order public.orders%rowtype;
$s$, '');
select pg_temp.patch('public.semi_admin_can_operate_stage(uuid,text,text)', $s$  elsif p_stage = 'quote' then
    return v_order.status = 'in_Quote' and v_order.quote_id is not distinct from v_actor;
$s$, '');
select pg_temp.patch('public.validate_order_assignment_roles()', $s$p.id = new.quote_id and p.role in ('quote', 'semi_admin', 'admin')$s$,
  $s$p.id = new.quote_id and (p.role in ('quote', 'admin') or (p.role = 'semi_admin' and tg_op = 'UPDATE' and old.quote_id = new.quote_id))$s$);

-- ---------------------------------------------------------------------------------------------------------------------
-- The switches, and the ways to go on without an invoice
-- ---------------------------------------------------------------------------------------------------------------------
drop function public.set_billing_control(boolean);
drop function public.billing_control_enabled();
drop table public.billing_control_changes;
alter table public.order_invoices drop column needs_review;

create or replace function private.order_lacks_invoice(p_order public.orders) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_order.payment_status = 'Pending_Payment' and not exists (
    select 1 from public.order_invoices i where i.order_id = p_order.id and i.status in ('sent', 'partial', 'paid', 'credit'));
$$;

-- Nobody calls them any more. They stay in the database, closed, for the orders and the history that were made with them.
do $$
declare
  v_function record;
begin
  for v_function in select p.oid::regprocedure as name from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in (
    'set_invoice_flow', 'designer_send_order_to_quote', 'designer_send_order_to_quote_with_files', 'seller_send_order_to_quote', 'seller_send_order_to_designer',
    'quote_save_cashier_payment', 'quote_set_order_payment', 'quote_assign_invoice_code', 'authorize_order_for_production', 'send_order_to_production',
    'mark_order_as_credit', 'return_quote_order_for_correction', 'return_order_to_cashier', 'designer_return_order_to_sales',
    'semi_admin_send_design_to_quote', 'semi_admin_send_order_to_quote', 'semi_admin_register_order_payment', 'semi_admin_set_order_payment',
    'semi_admin_mark_order_credit', 'semi_admin_route_order_to_production', 'semi_admin_route_order_to_production_v2', 'semi_admin_route_order_to_production_v2_base',
    'semi_admin_return_design_to_sales', 'semi_admin_return_quote_to_previous_stage', 'semi_admin_transition_order', 'semi_admin_assign_stage_responsibility',
    'semi_admin_execute_order_command_base')
  loop
    execute 'revoke all on function ' || v_function.name || ' from public, anon, authenticated';
  end loop;
end $$;

-- ---------------------------------------------------------------------------------------------------------------------
-- The orders of today
-- ---------------------------------------------------------------------------------------------------------------------
do $$
declare
  v_order public.orders%rowtype;
  v_cashier uuid := (private.active_people('quote'))[1];
begin
  perform set_config('app.neonprint_order_command', 'on', true);
  perform set_config('app.neonprint_invoice_command', 'on', true);
  perform set_config('app.neonprint_status_notice', 'quiet', true);

  insert into private.before_cash_control(kind, name, before)
  select 'order', o.id::text, jsonb_build_object('status', o.status, 'designer_id', o.designer_id, 'quote_id', o.quote_id) from public.orders o
  where o.status not in ('in_Delivered', 'cancelled');

  -- The ones that a Semi-Administrador had in Caja go to the common list. An old one without an invoice, in Producción, still needs a person.
  update public.orders o set quote_id = case when o.status = 'in_Quote' then null else v_cashier end, updated_at = clock_timestamp()
  from public.profiles p where p.id = o.quote_id and p.role = 'semi_admin' and o.status not in ('in_Delivered', 'cancelled')
    and (o.status = 'in_Quote' or (o.payment_status = 'parcial' and v_cashier is not null
      and not exists (select 1 from public.order_invoices i where i.order_id = o.id and i.status <> 'void')));

  -- Sent without an invoice and not paid: Diseño makes it. Nobody is charged twice.
  for v_order in
    select o.* from public.orders o where o.status in ('in_Quote', 'Pending') and o.payment_status = 'Pending_Payment' and private.invoice_order_is_open(o)
      and not exists (select 1 from public.order_invoices i where i.order_id = o.id and i.status = 'sent') order by o.created_at for update of o
  loop
    update public.orders set status = 'in_Design', quote_id = null, updated_at = clock_timestamp(),
      designer_id = coalesce(v_order.designer_id, (
        select d.id from public.profiles d where d.role = 'designer' and coalesce(d.employment_status, true) and d.deleted_at is null
        order by (select count(*) from public.orders w where w.designer_id = d.id and w.status = 'in_Design' and not coalesce(w.is_archived, false)), d.id limit 1))
    where id = v_order.id and (v_order.designer_id is not null or private.active_people('designer') <> '{}');
  end loop;
  perform set_config('app.neonprint_status_notice', '', true);
  perform set_config('app.neonprint_invoice_command', '', true);

  -- Paid and authorized: the ones with nothing missing go now.
  for v_order in select o.* from public.orders o where o.status = 'in_Quote' and o.production_authorized_at is not null order by o.created_at loop
    if private.release_order(v_order.id) then perform private.tell_confirmed(v_order.id, true); end if;
  end loop;
end $$;

revoke all on function private.can_produce(uuid, text, uuid), private.order_missing(public.orders), private.missing_words(text[]),
  private.repair_order_people(public.orders), private.release_order(uuid), private.tell_confirmed(uuid, boolean), private.after_work_change(uuid) from public, anon, authenticated;
revoke all on function public.take_back_order_invoice(uuid, integer), public.register_order_invoice(uuid, integer, text), public.attach_official_invoice(uuid, uuid),
  public.undo_invoice_confirmation(uuid, integer, text), public.pass_confirmed_order(uuid, timestamptz), public.semi_admin_create_order(uuid, jsonb, uuid) from public, anon;
grant execute on function public.take_back_order_invoice(uuid, integer), public.register_order_invoice(uuid, integer, text), public.attach_official_invoice(uuid, uuid),
  public.undo_invoice_confirmation(uuid, integer, text), public.pass_confirmed_order(uuid, timestamptz), public.semi_admin_create_order(uuid, jsonb, uuid) to authenticated;

-- The post has one name in every notice and message. The functions that nobody calls stay as they were.
do $$
declare
  v_function record;
begin
  for v_function in
    select p.oid, pg_get_functiondef(p.oid) as definition from pg_proc p join pg_temp.functions() f on f.name = p.oid::regprocedure::text
    where p.prosrc ~ '\mCaja\M' and not exists (select 1 from private.before_cash_control b
      where b.kind = 'function' and b.name = f.name and b.before->'callers' ? 'authenticated' and not has_function_privilege('authenticated', p.oid, 'execute'))
  loop
    execute regexp_replace(regexp_replace(v_function.definition, '\m([Ll])a Caja\M', 'Control de caja', 'g'), '\mCaja\M', 'Control de caja', 'g');
  end loop;
end $$;

-- Of what was there, only what changed.
insert into private.before_cash_control(kind, name)
select 'new_function', f.name from pg_temp.functions() f where not exists (select 1 from private.before_cash_control b where b.kind = 'function' and b.name = f.name);
delete from private.before_cash_control b using pg_temp.functions() f where b.kind = 'function' and b.name = f.name and b.before = f.before;
delete from private.before_cash_control b using public.orders o where b.kind = 'order' and b.name = o.id::text
  and b.before = jsonb_build_object('status', o.status, 'designer_id', o.designer_id, 'quote_id', o.quote_id);

notify pgrst, 'reload schema';

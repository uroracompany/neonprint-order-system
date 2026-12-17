-- Plan 20261217-semi-admin-redesign, decision D1 (owner-approved 2026-12-17):
-- a semi_admin who is the assigned Caja responsible (orders.quote_id) registers payment (pagado or parcial),
-- assigns the Caja invoice code and authorizes Production, like Caja. Credit stays with Caja and admin.
--
-- 1. Caja responsibility: semi_admin may be chosen as Caja responsible (catalog candidates, stage reassignment
--    and "Enviar a Caja" from Diseño). The Caja recipient stays an active employee (already checked).
-- 2. Payment commands accept the semi_admin only when it is the order's Caja responsible (the existing
--    "quote_id = actor" checks stay): quote_assign_invoice_code, quote_save_cashier_payment,
--    quote_resolve_production_partial_payment_cashier and authorize_order_for_production. Credit is rejected.
-- 3. The audit proofs read by the triggers (cashier_paid_without_receipt, payment_confirmed, invoice_code_assigned)
--    accept a semi_admin actor, so "paid by Caja without a receipt" works for it.
-- 4. The final catalog offers cashier_payment, authorize_production and cashier_complete_payment to the Caja
--    responsible semi_admin.
--
-- Also fixes quote_assign_invoice_code: an actor without an active profile (v_role null) passed the role check.
--
-- Functions are recreated from their live definitions with asserted text replacements (pattern of
-- 20261217100000), so owner, SECURITY DEFINER, search_path and grants stay as they are.

create or replace function pg_temp.np_replace_count(p_definition text, p_old text, p_new text, p_expected integer, p_label text)
returns text
language plpgsql
as $$
declare
  v_count integer;
begin
  v_count := (length(p_definition) - length(replace(p_definition, p_old, ''))) / greatest(length(p_old), 1);
  if v_count <> p_expected then
    raise exception 'semi_admin Caja payment migration: % expected % match(es), found %', p_label, p_expected, v_count;
  end if;
  return replace(p_definition, p_old, p_new);
end;
$$;

do $$
declare
  v_def text;
begin
  -- 1. Caja candidates include semi_admin.
  v_def := replace(pg_get_functiondef('public.semi_admin_get_order_command_catalog_base(uuid)'::regprocedure), chr(13), '');
  v_def := pg_temp.np_replace_count(v_def,
    $old$p.role = 'quote'), '[]'::jsonb),$old$,
    $new$p.role in ('quote', 'semi_admin')), '[]'::jsonb),$new$,
    1, 'catalog: quote candidates');
  execute v_def;

  v_def := replace(pg_get_functiondef('public.semi_admin_assign_stage_responsibility(uuid,text,uuid,timestamp with time zone,text,text)'::regprocedure), chr(13), '');
  v_def := pg_temp.np_replace_count(v_def,
    $old$    if v_assignee_role is distinct from 'quote' then
      raise exception 'Caja requiere un usuario activo de Caja.';$old$,
    $new$    if v_assignee_role not in ('quote', 'semi_admin') then
      raise exception 'Caja requiere un usuario activo de Caja o Semi-Administración.';$new$,
    1, 'stage responsibility: quote role');
  execute v_def;

  v_def := replace(pg_get_functiondef('public.semi_admin_send_design_to_quote(uuid,uuid,timestamp with time zone)'::regprocedure), chr(13), '');
  v_def := pg_temp.np_replace_count(v_def,
    $old$    and deleted_at is null;
  if v_role is distinct from 'quote' then$old$,
    $new$    and deleted_at is null;
  if v_role is null or v_role not in ('quote', 'semi_admin') then$new$,
    1, 'send design to quote: recipient role');
  execute v_def;

  -- 2. Payment commands.
  v_def := replace(pg_get_functiondef('public.quote_assign_invoice_code(uuid,text,timestamp with time zone)'::regprocedure), chr(13), '');
  v_def := pg_temp.np_replace_count(v_def,
    $old$  if v_role not in ('quote', 'admin') then raise exception 'Solo Caja o Administración puede registrar el código de facturación.'; end if;$old$,
    $new$  if v_role is null or v_role not in ('quote', 'admin', 'semi_admin') then raise exception 'Solo Caja o Administración puede registrar el código de facturación.'; end if;$new$,
    1, 'assign invoice code: role');
  execute v_def;

  v_def := replace(pg_get_functiondef('public.quote_save_cashier_payment(uuid,text,text,timestamp with time zone)'::regprocedure), chr(13), '');
  v_def := pg_temp.np_replace_count(v_def,
    $old$  if v_actor is null or v_role is null or v_role not in ('quote', 'admin') then$old$,
    $new$  if v_actor is null or v_role is null or v_role not in ('quote', 'admin', 'semi_admin') then$new$,
    1, 'save cashier payment: role');
  v_def := pg_temp.np_replace_count(v_def,
    $old$  if p_payment_status = 'credito' and v_order.client_id is null then$old$,
    $new$  if v_role = 'semi_admin' and p_payment_status = 'credito' then
    raise exception 'El crédito solo lo aprueba Caja o Administración.';
  end if;
  if p_payment_status = 'credito' and v_order.client_id is null then$new$,
    1, 'save cashier payment: no credit for semi_admin');
  execute v_def;

  v_def := replace(pg_get_functiondef('public.quote_resolve_production_partial_payment_cashier(uuid,text,timestamp with time zone)'::regprocedure), chr(13), '');
  v_def := pg_temp.np_replace_count(v_def,
    $old$select 1 from public.profiles p where p.id = v_actor and p.role = 'quote'$old$,
    $new$select 1 from public.profiles p where p.id = v_actor and p.role in ('quote', 'semi_admin')$new$,
    1, 'resolve partial: role');
  v_def := pg_temp.np_replace_count(v_def,
    $old$  if p_target_status is null or p_target_status not in ('pagado', 'credito') then raise exception 'Selecciona Pagado o Pago a crédito.'; end if;$old$,
    $new$  if p_target_status is null or p_target_status not in ('pagado', 'credito') then raise exception 'Selecciona Pagado o Pago a crédito.'; end if;
  if p_target_status = 'credito' and exists (
    select 1 from public.profiles p where p.id = v_actor and p.role = 'semi_admin'
  ) then raise exception 'El crédito solo lo aprueba Caja o Administración.'; end if;$new$,
    1, 'resolve partial: no credit for semi_admin');
  execute v_def;

  v_def := replace(pg_get_functiondef('public.authorize_order_for_production(uuid,timestamp with time zone)'::regprocedure), chr(13), '');
  v_def := pg_temp.np_replace_count(v_def,
    $old$v_profile_role not in ('quote', 'admin') then$old$,
    $new$v_profile_role not in ('quote', 'admin', 'semi_admin') then$new$,
    1, 'authorize production: role');
  v_def := pg_temp.np_replace_count(v_def,
    $old$        and actor.role in ('quote', 'admin')$old$,
    $new$        and actor.role in ('quote', 'admin', 'semi_admin')$new$,
    1, 'authorize production: payment proof actor');
  execute v_def;

  -- 3. Audit proofs read by the payment triggers.
  v_def := replace(pg_get_functiondef('public.cashier_paid_without_receipt_is_current(uuid,text,timestamp with time zone)'::regprocedure), chr(13), '');
  v_def := pg_temp.np_replace_count(v_def,
    $old$        and actor.role in ('quote', 'admin')$old$,
    $new$        and actor.role in ('quote', 'admin', 'semi_admin')$new$,
    1, 'paid without receipt proof: actor');
  execute v_def;

  v_def := replace(pg_get_functiondef('public.guard_cashier_invoice_code_pending()'::regprocedure), chr(13), '');
  v_def := pg_temp.np_replace_count(v_def,
    $old$           and actor.role in ('quote', 'admin')$old$,
    $new$           and actor.role in ('quote', 'admin', 'semi_admin')$new$,
    2, 'invoice code guard: actors');
  execute v_def;

  -- 4. Catalog actions for the Caja responsible semi_admin.
  v_def := replace(pg_get_functiondef('public.semi_admin_get_order_command_catalog(uuid)'::regprocedure), chr(13), '');
  v_def := pg_temp.np_replace_count(v_def,
    $old$  v_catalog := jsonb_set(v_catalog, '{actions}', v_actions, true);$old$,
    $new$  -- Owner decision D1: the Caja responsible semi_admin registers payment (no credit) and authorizes Production.
  if not coalesce((v_catalog->>'locked')::boolean, false) and v_actor is not null
     and v_order.quote_id = v_actor
     and not coalesce(v_order.is_archived, false) and not coalesce(v_order.is_archived_admin, false)
     and not coalesce(v_order.is_archived_quote, false) and not coalesce(v_order.is_archived_designer, false)
     and not coalesce(v_order.is_archived_production, false) and not coalesce(v_order.is_archived_delivery, false)
     and v_order.operational_status is distinct from 'blocked' then
    if v_order.status = 'in_Quote' and v_order.payment_status in ('Pending_Payment', 'parcial') then
      v_actions := v_actions || jsonb_build_array(jsonb_build_object('key', 'cashier_payment', 'title', 'Registrar pago'));
    end if;
    if v_order.status = 'in_Quote' and v_order.payment_status in ('pagado', 'parcial', 'credito')
       and v_order.production_authorized_at is null and v_ready then
      v_actions := v_actions || jsonb_build_array(jsonb_build_object('key', 'authorize_production', 'title', 'Autorizar Producción'));
    end if;
    if v_order.status in ('in_Production', 'in_Termination', 'in_Completed') and v_order.payment_status = 'parcial'
       and v_order.production_authorized_at is not null and v_order.production_authorized_by is not null then
      v_actions := v_actions || jsonb_build_array(jsonb_build_object('key', 'cashier_complete_payment', 'title', 'Completar pago'));
    end if;
  end if;
  v_catalog := jsonb_set(v_catalog, '{actions}', v_actions, true);$new$,
    1, 'catalog: cashier actions');
  execute v_def;
end $$;

notify pgrst, 'reload schema';

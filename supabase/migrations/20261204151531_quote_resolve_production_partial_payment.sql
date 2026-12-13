-- Resolve a Caja-assigned partial payment after a work order has entered
-- Production. The transaction-local marker is order-bound and is accepted by
-- the three existing financial lifecycle triggers only for this exact RPC.

create or replace function public.quote_resolve_production_partial_payment(
  p_order_id uuid,
  p_target_status text,
  p_invoice_payment text,
  p_expected_updated_at timestamptz
)
returns public.orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_order public.orders;
  v_updated public.orders;
  v_receipt text := nullif(btrim(coalesce(p_invoice_payment, '')), '');
begin
  if v_actor is null then
    raise exception 'No tienes una sesión activa.';
  end if;

  select p.role into v_role
  from public.profiles p
  where p.id = v_actor
    and p.role = 'quote'
    and coalesce(p.employment_status, true)
    and p.deleted_at is null;
  if v_role is null then
    raise exception 'Solo Caja activa puede resolver este pago.';
  end if;

  select o.* into v_order
  from public.orders o
  where o.id = p_order_id
  for update;
  if not found then raise exception 'La orden no existe.'; end if;
  if p_expected_updated_at is null or v_order.updated_at is distinct from p_expected_updated_at then
    raise exception 'ORDER_STALE';
  end if;
  if v_order.quote_id is distinct from v_actor then
    raise exception 'Debes ser responsable asignado de Caja para resolver este pago.';
  end if;
  if v_order.payment_status <> 'parcial'
     or v_order.status not in ('in_Production', 'in_Termination', 'in_Completed')
     or v_order.production_authorized_at is null
     or v_order.production_authorized_by is null
     or coalesce(v_order.is_archived, false)
     or coalesce(v_order.is_archived_admin, false)
     or coalesce(v_order.is_archived_designer, false)
     or coalesce(v_order.is_archived_quote, false)
     or coalesce(v_order.is_archived_production, false)
     or coalesce(v_order.is_archived_delivery, false)
     or v_order.operational_status = 'blocked'
     or v_order.status = 'cancelled' then
    raise exception 'La orden ya no es elegible para resolver el pago parcial.';
  end if;
  if p_target_status is null or p_target_status not in ('pagado', 'credito') then
    raise exception 'Selecciona Pagado o Pago a crédito.';
  end if;
  if nullif(btrim(coalesce(v_order.invoice_number, '')), '') is null then
    raise exception 'La orden debe tener un código de facturación registrado.';
  end if;

  if p_target_status = 'pagado' then
    if v_receipt is null
       or not public.order_has_confirmable_payment(v_order.id, v_order.invoice_number, v_receipt)
       or not public.quote_has_uploaded_payment_receipt(v_order.id, v_receipt) then
      raise exception 'Para marcar la orden como pagada debes adjuntar un comprobante de imagen verificado.';
    end if;
  elsif v_order.client_id is null then
    raise exception 'Para convertir la orden a crédito debes tener un cliente registrado.';
  end if;

  perform pg_catalog.set_config('app.neonprint_production_partial_resolution', v_order.id::text, true);
  update public.orders o
  set payment_status = p_target_status,
      invoice_payment = case when p_target_status = 'pagado' then v_receipt else null end,
      updated_at = pg_catalog.now(),
      updated_by = v_actor
  where o.id = v_order.id
  returning o.* into v_updated;

  -- The existing trg_sync_credit_receivable_from_order trigger observes the
  -- payment_status update and upserts accounts_receivable in this transaction.
  insert into public.order_events(order_id, actor_id, event_type, old_payment_status, new_payment_status, changes)
  values (
    v_order.id,
    v_actor,
    case when p_target_status = 'pagado' then 'payment_confirmed' else 'credit_granted' end,
    v_order.payment_status,
    v_updated.payment_status,
    case when p_target_status = 'pagado'
      then pg_catalog.jsonb_build_object('invoice_number', v_updated.invoice_number, 'receipt_verified', true)
      else pg_catalog.jsonb_build_object('client_id', v_updated.client_id, 'invoice_number', v_updated.invoice_number)
    end
  );
  return v_updated;
end;
$$;

revoke all on function public.quote_resolve_production_partial_payment(uuid, text, text, timestamptz) from public, anon;
grant execute on function public.quote_resolve_production_partial_payment(uuid, text, text, timestamptz) to authenticated;

-- A row-bound exception for the narrow capability created by the RPC above.
create or replace function public.guard_order_financial_write_ownership()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_command text := current_setting('app.neonprint_order_command', true);
  v_invoice_mode text := coalesce(new.invoice_assignment_mode, old.invoice_assignment_mode, 'seller');
  v_credit_settlement boolean := false;
  v_partial_resolution boolean := false;
begin
  if tg_op = 'INSERT' then
    if coalesce(new.payment_status, 'Pending_Payment') <> 'Pending_Payment'
       or new.invoice_payment is not null then
      raise exception 'Una orden nueva no puede incluir cambios de pago o comprobantes; Caja debe gestionarlos después de la asignación.';
    end if;
    return new;
  end if;
  if new.payment_status is not distinct from old.payment_status
     and new.invoice_payment is not distinct from old.invoice_payment
     and new.invoice_number is not distinct from old.invoice_number then
    return new;
  end if;

  select p.role into v_role from public.profiles p
  where p.id = v_actor and coalesce(p.employment_status, true) and p.deleted_at is null;
  if v_actor is null or v_role is null then
    raise exception 'No hay un usuario activo autorizado para modificar datos financieros.';
  end if;

  v_partial_resolution := current_setting('app.neonprint_production_partial_resolution', true) = old.id::text
    and v_role = 'quote'
    and old.quote_id = v_actor and new.quote_id = v_actor
    and old.payment_status = 'parcial' and new.payment_status in ('pagado', 'credito')
    and old.status in ('in_Production', 'in_Termination', 'in_Completed') and new.status is not distinct from old.status
    and old.invoice_number is not distinct from new.invoice_number
    and old.invoice_assignment_mode is not distinct from new.invoice_assignment_mode
    and old.client_id is not distinct from new.client_id
    and old.operational_status is not distinct from new.operational_status
    and old.production_authorized_at is not null and old.production_authorized_by is not null
    and old.production_authorized_at is not distinct from new.production_authorized_at
    and old.production_authorized_by is not distinct from new.production_authorized_by
    and not coalesce(old.is_archived, false) and not coalesce(new.is_archived, false)
    and not coalesce(old.is_archived_admin, false) and not coalesce(new.is_archived_admin, false)
    and not coalesce(old.is_archived_designer, false) and not coalesce(new.is_archived_designer, false)
    and not coalesce(old.is_archived_quote, false) and not coalesce(new.is_archived_quote, false)
    and not coalesce(old.is_archived_production, false) and not coalesce(new.is_archived_production, false)
    and not coalesce(old.is_archived_delivery, false) and not coalesce(new.is_archived_delivery, false)
    and old.operational_status is distinct from 'blocked' and new.operational_status is distinct from 'blocked'
    and old.status <> 'cancelled' and new.status <> 'cancelled';

  if v_partial_resolution and new.invoice_number is not distinct from old.invoice_number then
    return new;
  end if;

  if old.production_authorized_at is not null or old.production_authorized_by is not null
     or new.production_authorized_at is not null or new.production_authorized_by is not null then
    raise exception 'Los datos financieros no pueden modificarse después de autorizar Producción.';
  end if;

  if new.payment_status is distinct from old.payment_status
     or new.invoice_payment is distinct from old.invoice_payment then
    v_credit_settlement := old.payment_status = 'credito'
      and new.payment_status = 'pagado'
      and old.status is not distinct from new.status;
    if v_role <> 'quote' or old.quote_id is distinct from v_actor
       or new.quote_id is distinct from v_actor
       or (not v_credit_settlement and (old.status <> 'in_Quote' or new.status <> 'in_Quote'))
       or old.status = 'cancelled' or new.status = 'cancelled'
       or coalesce(old.is_archived, false) or coalesce(new.is_archived, false)
       or coalesce(old.is_archived_admin, false) or coalesce(new.is_archived_admin, false)
       or old.operational_status = 'blocked' or new.operational_status = 'blocked' then
      raise exception 'Solo el responsable asignado de Caja puede modificar el pago o comprobante.';
    end if;
  end if;

  if new.invoice_number is distinct from old.invoice_number then
    if v_role = 'admin' and v_command = 'on' then
      null;
    elsif v_invoice_mode = 'cashier' then
      if v_role <> 'quote' or old.quote_id is distinct from v_actor
         or new.quote_id is distinct from v_actor
         or old.status <> 'in_Quote' or new.status <> 'in_Quote'
         or coalesce(old.is_archived, false) or coalesce(new.is_archived, false)
         or old.operational_status = 'blocked' or new.operational_status = 'blocked' then
        raise exception 'Solo la Caja asignada puede registrar este código de facturación.';
      end if;
    elsif v_invoice_mode = 'seller' then
      if v_role = 'seller' then
        if (old.seller_id is distinct from v_actor and old.created_by is distinct from v_actor)
           or (new.seller_id is distinct from v_actor and new.created_by is distinct from v_actor)
           or old.status not in ('Pending', 'pending') or new.status not in ('Pending', 'pending')
           or coalesce(old.is_archived, false) or coalesce(new.is_archived, false)
           or old.operational_status = 'blocked' or new.operational_status = 'blocked' then
          raise exception 'Solo Ventas responsable puede asignar el código cuando la factura pertenece a Ventas.';
        end if;
      elsif v_role = 'semi_admin' then
        if (old.seller_id is distinct from v_actor and old.created_by is distinct from v_actor)
           or (new.seller_id is distinct from v_actor and new.created_by is distinct from v_actor)
           or old.status not in ('Pending', 'pending', 'in_Design', 'In_Design')
           or new.status not in ('Pending', 'pending', 'in_Design', 'In_Design')
           or coalesce(old.is_archived, false) or coalesce(new.is_archived, false)
           or old.operational_status = 'blocked' or new.operational_status = 'blocked' then
          raise exception 'Semi-Admin solo puede editar el código propio mientras la orden esté en Ventas o Diseño.';
        end if;
      else
        raise exception 'Solo Ventas o Semi-Admin responsable puede asignar el código cuando la factura pertenece a Ventas.';
      end if;
    else
      raise exception 'Responsabilidad de facturación inválida.';
    end if;
  end if;
  return new;
end;
$$;

-- Preserve the existing partial/credit lifecycle while allowing only the same
-- validated, assigned, row-bound post-production transition.
create or replace function public.enforce_partial_payment_order_guards()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_is_admin boolean := public.current_profile_is_admin();
  v_role text := coalesce(public.current_profile_role(), '');
  v_authorized_semi_admin_credit boolean := v_role = 'semi_admin'
    and current_setting('app.neonprint_order_command', true) = 'on';
  v_authorized_partial_resolution boolean := false;
  v_has_payment_evidence boolean := nullif(btrim(coalesce(new.invoice_payment, '')), '') is not null
    or nullif(btrim(coalesce(new.invoice_number, '')), '') is not null;
begin
  if tg_op = 'UPDATE' then
    v_authorized_partial_resolution := v_role = 'quote'
    and current_setting('app.neonprint_production_partial_resolution', true) = old.id::text
    and auth.uid() = old.quote_id and new.quote_id = auth.uid()
    and old.payment_status = 'parcial' and new.payment_status in ('pagado', 'credito')
    and old.status in ('in_Production', 'in_Termination', 'in_Completed') and new.status is not distinct from old.status
    and old.invoice_number is not distinct from new.invoice_number
    and old.invoice_assignment_mode is not distinct from new.invoice_assignment_mode
    and old.client_id is not distinct from new.client_id
    and old.operational_status is not distinct from new.operational_status
    and old.production_authorized_at is not null and old.production_authorized_by is not null
    and old.production_authorized_at is not distinct from new.production_authorized_at
    and old.production_authorized_by is not distinct from new.production_authorized_by
    and not coalesce(old.is_archived, false) and not coalesce(new.is_archived, false)
    and not coalesce(old.is_archived_admin, false) and not coalesce(new.is_archived_admin, false)
    and not coalesce(old.is_archived_designer, false) and not coalesce(new.is_archived_designer, false)
    and not coalesce(old.is_archived_quote, false) and not coalesce(new.is_archived_quote, false)
    and not coalesce(old.is_archived_production, false) and not coalesce(new.is_archived_production, false)
    and not coalesce(old.is_archived_delivery, false) and not coalesce(new.is_archived_delivery, false)
    and old.operational_status is distinct from 'blocked' and new.operational_status is distinct from 'blocked'
    and old.status <> 'cancelled' and new.status <> 'cancelled'
    and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'quote' and coalesce(p.employment_status, true) and p.deleted_at is null);
  end if;
  if tg_op = 'UPDATE' and old.payment_status = 'parcial' and new.payment_status not in ('parcial', 'pagado')
     and not v_authorized_partial_resolution and v_role <> 'admin' then
    raise exception 'Una orden con pago parcial solo puede mantenerse parcial o cambiarse a pagado.';
  end if;
  if tg_op = 'UPDATE' and old.payment_status = 'parcial' and new.payment_status = 'pagado' and not v_has_payment_evidence then
    raise exception 'Debes adjuntar la factura o ingresar un número de comprobante para marcar como pagado.';
  end if;
  if tg_op = 'UPDATE' and old.payment_status = 'credito' and new.payment_status not in ('credito', 'pagado')
    and not (old.status = 'cancelled' and new.status <> 'cancelled' and new.payment_status = 'Pending_Payment') then
    raise exception 'Una orden a crédito solo puede mantenerse a crédito o cambiarse a pagado mediante un cierre registrado.';
  end if;
  if tg_op = 'UPDATE' and old.payment_status = 'credito' and new.payment_status = 'pagado'
    and not exists (select 1 from public.accounts_receivable ar where ar.order_id = new.id and ar.status = 'resolved') then
    raise exception 'Debes cerrar el seguimiento de crédito antes de marcar la orden como pagada.';
  end if;
  if new.payment_status = 'parcial' then new.invoice_payment := null; end if;
  if new.payment_status = 'credito' then
    if (tg_op = 'INSERT' or (tg_op = 'UPDATE' and old.payment_status is distinct from new.payment_status))
      and v_role not in ('admin', 'quote')
      and not v_authorized_semi_admin_credit
      and not v_authorized_partial_resolution then
      raise exception 'Solo Caja o Administración pueden aprobar pago a crédito.';
    end if;
    if new.client_id is null or nullif(btrim(coalesce(new.invoice_number, '')), '') is null then
      raise exception 'Para vender a crédito debes registrar cliente y factura.';
    end if;
    new.invoice_payment := null;
  end if;
  if new.status = 'in_Delivered' and new.payment_status not in ('pagado', 'credito') then
    raise exception 'No se puede entregar la orden hasta que este totalmente pagada o aprobada a credito.';
  end if;
  if new.payment_status = 'parcial' and new.status = 'cancelled' then
    raise exception 'No se puede cancelar una orden con pago parcial.';
  end if;
  if new.payment_status = 'credito' and new.status = 'cancelled' and not v_is_admin then
    raise exception 'Solo un administrador puede cancelar una orden a crédito.';
  end if;
  if new.payment_status = 'pagado' and new.status = 'cancelled' and not v_is_admin then
    raise exception 'Solo un administrador puede cancelar una orden pagada.';
  end if;
  return new;
end;
$$;

-- The payment lifecycle trigger also blocks partial-to-credit after production.
create or replace function public.enforce_order_payment_lifecycle()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_post_production boolean := new.status in ('in_Production', 'in_Termination', 'in_Completed', 'in_Delivered');
  v_has_evidence boolean := nullif(btrim(coalesce(new.invoice_payment, '')), '') is not null
    or nullif(btrim(coalesce(new.invoice_number, '')), '') is not null;
  v_partial_resolution boolean := current_setting('app.neonprint_production_partial_resolution', true) = old.id::text
    and auth.uid() = old.quote_id and new.quote_id = auth.uid()
    and old.payment_status = 'parcial' and new.payment_status in ('pagado', 'credito')
    and old.status in ('in_Production', 'in_Termination', 'in_Completed') and new.status is not distinct from old.status
    and old.invoice_number is not distinct from new.invoice_number
    and old.invoice_assignment_mode is not distinct from new.invoice_assignment_mode
    and old.client_id is not distinct from new.client_id
    and old.operational_status is not distinct from new.operational_status
    and old.production_authorized_at is not null and old.production_authorized_by is not null
    and old.production_authorized_at is not distinct from new.production_authorized_at
    and old.production_authorized_by is not distinct from new.production_authorized_by
    and not coalesce(old.is_archived, false) and not coalesce(new.is_archived, false)
    and not coalesce(old.is_archived_admin, false) and not coalesce(new.is_archived_admin, false)
    and not coalesce(old.is_archived_designer, false) and not coalesce(new.is_archived_designer, false)
    and not coalesce(old.is_archived_quote, false) and not coalesce(new.is_archived_quote, false)
    and not coalesce(old.is_archived_production, false) and not coalesce(new.is_archived_production, false)
    and not coalesce(old.is_archived_delivery, false) and not coalesce(new.is_archived_delivery, false)
    and old.operational_status is distinct from 'blocked' and new.operational_status is distinct from 'blocked'
    and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'quote' and coalesce(p.employment_status, true) and p.deleted_at is null);
begin
  if new.payment_status not in ('Pending_Payment', 'parcial', 'pagado', 'credito') then
    raise exception 'Estado de pago inválido.';
  end if;
  if new.payment_status is distinct from old.payment_status then
    if new.payment_status = 'pagado' and not v_has_evidence then
      raise exception 'Para marcar la orden como pagada debes adjuntar un comprobante/factura o ingresar un número de comprobante.';
    end if;
    if v_post_production
      and not (old.payment_status = 'parcial' and new.payment_status = 'pagado')
      and not v_partial_resolution then
      raise exception 'Después de enviar la orden a Producción solo se permite completar Pago parcial a Pagado.';
    end if;
  end if;
  if new.status is distinct from old.status and new.status = 'in_Production'
     and new.payment_status = 'Pending_Payment' then
    raise exception 'La orden no puede pasar a Producción mientras el pago permanezca pendiente.';
  end if;
  if new.status is distinct from old.status and new.status = 'in_Delivered'
     and new.payment_status not in ('pagado', 'credito') then
    raise exception 'Una orden con pago parcial o pendiente no puede marcarse como entregada.';
  end if;
  return new;
end;
$$;

notify pgrst, 'reload schema';

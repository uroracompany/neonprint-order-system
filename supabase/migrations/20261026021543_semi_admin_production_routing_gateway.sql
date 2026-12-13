-- Keep Caja-only commands denied while allowing the operational Semi-Admin
-- responsible for the order to route Production. This remains compatible with
-- both the current production gateway and the later Caja-ownership wrapper.

do $$
declare
  v_definition text;
  v_patched text;
  v_legacy_branch constant text := 'public.semi_admin_can_operate_stage(p_order_id, ''quote'', null)';
  v_current_branch constant text := 'public.semi_admin_is_order_routing_responsible(p_order_id, v_actor)';
begin
  select pg_get_functiondef('public.can_send_order_to_production(uuid,uuid)'::regprocedure)
    into v_definition;

  if position(v_current_branch in v_definition) > 0 then
    null;
  elsif position(v_legacy_branch in v_definition) > 0 then
    v_patched := replace(v_definition, v_legacy_branch, v_current_branch);

    if v_patched = v_definition or position(v_legacy_branch in v_patched) > 0 then
      raise exception 'No se pudo actualizar de forma segura la autorización de ruteo Semi-Admin.';
    end if;

    execute v_patched;
  else
    raise exception 'La autorización actual de ruteo a Producción no es compatible con este hotfix.';
  end if;
end;
$$;

create or replace function public.semi_admin_execute_order_command(
  p_order_id uuid,
  p_action text,
  p_payload jsonb default '{}'::jsonb,
  p_expected_updated_at timestamptz default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_order public.orders%rowtype;
  v_result jsonb;
begin
  if v_actor is null or not exists (
    select 1 from public.profiles p
    where p.id = v_actor
      and p.role = 'semi_admin'
      and coalesce(p.employment_status, true)
      and p.deleted_at is null
  ) then
    raise exception 'Solo Semi-Administración puede ejecutar operaciones operativas.';
  end if;

  if lower(coalesce(p_action, '')) in (
    'register_payment',
    'set_payment',
    'mark_credit',
    'grant_credit',
    'payment_operations'
  ) then
    raise exception 'Solo el responsable asignado de Caja puede gestionar pagos, comprobantes o crédito.';
  end if;

  if p_action = 'route_production' then
    select * into v_order
    from public.semi_admin_route_order_to_production_v2(
      p_order_id,
      coalesce(p_payload->'area_assignments', '{}'::jsonb),
      p_expected_updated_at
    );

    return jsonb_build_object('order', to_jsonb(v_order));
  end if;

  if to_regprocedure(
    'public.semi_admin_execute_order_command_before_cashier_ownership(uuid,text,jsonb,timestamptz)'
  ) is not null then
    execute 'select public.semi_admin_execute_order_command_before_cashier_ownership($1, $2, $3, $4)'
      into v_result
      using p_order_id, p_action, p_payload, p_expected_updated_at;

    return v_result;
  end if;

  return public.semi_admin_execute_order_command_base(
    p_order_id,
    p_action,
    p_payload,
    p_expected_updated_at
  );
end;
$$;

revoke all on function public.can_send_order_to_production(uuid, uuid) from public, anon;
grant execute on function public.can_send_order_to_production(uuid, uuid) to authenticated;

revoke all on function public.semi_admin_execute_order_command(uuid, text, jsonb, timestamptz)
  from public, anon;
grant execute on function public.semi_admin_execute_order_command(uuid, text, jsonb, timestamptz)
  to authenticated;

notify pgrst, 'reload schema';

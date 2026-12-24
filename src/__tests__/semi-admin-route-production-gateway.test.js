import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (file) => readFileSync(resolve(file), "utf8").replace(/\r\n/g, "\n");
const migration = read("supabase/migrations/20261026021543_semi_admin_production_routing_gateway.sql");
const routeMigration = read("supabase/migrations/20260928125133_semi_admin_payment_exclusive_and_operational_routing.sql");
const remoteRoutingMigration = read("supabase/migrations/20260925120000_separate_caja_production_routing.sql");
const paymentAuthorizationMigration = read("supabase/migrations/20260926112516_payment_authorization_production_gate.sql");
const fileReadinessMigration = read("supabase/migrations/20261210181337_production_file_metadata_optional.sql");

const extractFunction = (source, name) => {
  const start = source.indexOf(`create or replace function public.${name}(`);
  expect(start, `missing function ${name}`).toBeGreaterThanOrEqual(0);
  const end = source.indexOf("$$;", start);
  expect(end, `unterminated function ${name}`).toBeGreaterThan(start);
  return source.slice(start, end + 3);
};

describe("Semi-Admin production routing command gateway", () => {
  const wrapper = extractFunction(migration, "semi_admin_execute_order_command");

  it("dispatches authorized routing through the dedicated validator and preserves the order response", () => {
    const dispatchIndex = wrapper.indexOf("if p_action = 'route_production' then");
    const fallbackIndex = wrapper.indexOf("if to_regprocedure(");

    expect(wrapper).toContain("v_actor uuid := auth.uid()");
    expect(wrapper).toContain("p.role = 'semi_admin'");
    expect(wrapper).toContain("security definer");
    expect(wrapper).toContain("set search_path = ''");
    expect(dispatchIndex).toBeGreaterThan(-1);
    expect(dispatchIndex).toBeLessThan(fallbackIndex);
    expect(wrapper).toContain("public.semi_admin_route_order_to_production_v2(");
    expect(wrapper).toContain("coalesce(p_payload->'area_assignments', '{}'::jsonb)");
    expect(wrapper).toContain("p_expected_updated_at");
    expect(wrapper).toContain("return jsonb_build_object('order', to_jsonb(v_order))");
    const normalizedMigration = migration.replace(/\s+/g, " ");
    expect(normalizedMigration).toContain("revoke all on function public.semi_admin_execute_order_command(uuid, text, jsonb, timestamptz) from public, anon;");
    expect(normalizedMigration).toContain("grant execute on function public.semi_admin_execute_order_command(uuid, text, jsonb, timestamptz) to authenticated;");
  });

  it("keeps financial commands blocked and uses a parameterized compatible fallback", () => {
    const normalizedWrapper = wrapper.replace(/\s+/g, " ");

    for (const action of ["register_payment", "set_payment", "mark_credit", "grant_credit", "payment_operations"]) {
      expect(wrapper).toContain(`'${action}'`);
    }
    expect(wrapper).toContain("raise exception 'Solo el responsable asignado de Caja puede gestionar pagos, comprobantes o crédito.'");
    expect(wrapper).not.toContain("public.semi_admin_register_order_payment(");
    expect(wrapper).toContain("to_regprocedure(");
    expect(wrapper).toContain("public.semi_admin_execute_order_command_before_cashier_ownership(uuid,text,jsonb,timestamptz)");
    expect(normalizedWrapper).toContain("execute 'select public.semi_admin_execute_order_command_before_cashier_ownership($1, $2, $3, $4)' into v_result using p_order_id, p_action, p_payload, p_expected_updated_at;");
    expect(wrapper).toContain("return public.semi_admin_execute_order_command_base(");
    expect(routeMigration).toContain("v_order.quote_id is distinct from v_actor");
    expect(paymentAuthorizationMigration).toContain("semi_admin_can_operate_stage(p_order_id, 'quote', null)");
  });

  it("patches only the remote Semi-Admin routing actor branch and preserves its eligibility guards", () => {
    const remoteCanSend = extractFunction(remoteRoutingMigration, "can_send_order_to_production");
    const patchedRemoteCanSend = remoteCanSend.replace(
      "public.semi_admin_can_operate_stage(p_order_id, 'quote', null)",
      "public.semi_admin_is_order_routing_responsible(p_order_id, v_actor)",
    );

    expect(remoteCanSend).toContain("p_actor_id is distinct from v_actor");
    expect(remoteCanSend).toContain("coalesce(v_order.is_archived, false)");
    expect(remoteCanSend).toContain("coalesce(v_order.is_archived_quote, false)");
    expect(remoteCanSend).toContain("coalesce(v_order.is_archived_designer, false)");
    expect(remoteCanSend).toContain("v_order.operational_status = 'blocked'");
    expect(remoteCanSend).toContain("v_order.status <> 'in_Quote'");
    expect(remoteCanSend).toContain("v_order.payment_status not in ('pagado', 'parcial', 'credito')");
    expect(remoteCanSend).toContain("coalesce(p.employment_status, true)");
    expect(remoteCanSend).toContain("public.semi_admin_can_operate_stage(p_order_id, 'quote', null)");
    expect(patchedRemoteCanSend).toContain("public.semi_admin_is_order_routing_responsible(p_order_id, v_actor)");
    expect(patchedRemoteCanSend).not.toContain("public.semi_admin_can_operate_stage(p_order_id, 'quote', null)");

    expect(migration).toContain("pg_get_functiondef('public.can_send_order_to_production(uuid,uuid)'::regprocedure)");
    expect(migration).toContain("v_legacy_branch constant text := 'public.semi_admin_can_operate_stage(p_order_id, ''quote'', null)'");
    expect(migration).toContain("v_current_branch constant text := 'public.semi_admin_is_order_routing_responsible(p_order_id, v_actor)'");
    expect(migration).toContain("v_patched := replace(v_definition, v_legacy_branch, v_current_branch)");
    expect(migration).toContain("execute v_patched;");
    expect(migration).toContain("La autorización actual de ruteo a Producción no es compatible con este hotfix.");
  });

  it("leaves route rejection guards with the dedicated validator for stale, unauthorized, unpaid or incomplete orders", () => {
    const route = extractFunction(routeMigration, "semi_admin_route_order_to_production_v2");
    const canSend = extractFunction(routeMigration, "can_send_order_to_production");
    const sendOrder = extractFunction(fileReadinessMigration, "send_order_to_production");

    expect(route).toContain("p.role = 'semi_admin'");
    expect(route).toContain("v_order.updated_at is distinct from p_expected_updated_at");
    expect(route).toContain("semi_admin_is_order_routing_responsible(p_order_id, v_actor)");
    expect(route).toContain("public.can_send_order_to_production(p_order_id, v_actor)");
    expect(canSend).toContain("v_order.payment_status not in ('pagado', 'parcial', 'credito')");
    expect(canSend).toContain("production_authorized_at is null or v_order.production_authorized_by is null");
    expect(canSend).toContain("v_order.operational_status = 'blocked'");
    expect(sendOrder).toContain("if not (v_area_assignments ? v_area.code)");
    expect(sendOrder).toContain("El responsable seleccionado para el área % no es válido.");
    expect(sendOrder).toContain("Cada archivo activo requiere un área de Producción activa antes de enviarse a Producción.");
    expect(sendOrder).not.toMatch(/material_names|termination_name/);
  });

  it("keeps the table/card fast action catalog-gated and timestamp-safe", () => {
    const page = read("src/pages/pages-seller.jsx");
    expect(page).toContain("if (!catalog || !areOrderTimestampsEquivalent(catalog.order_updated_at, order.updated_at)) return [];");
    expect(page).toContain("getSemiAdminRowActions(order).find((item) => item.key === action.key)");
    expect(page).toContain('if (action.key === "route_production")');
    expect(page).toContain("getOperationalActions={getSemiAdminRowActions}");
  });
});

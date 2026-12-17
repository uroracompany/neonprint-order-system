import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  resolve("supabase/migrations/20261216230000_restore_designer_return_order_to_sales.sql"),
  "utf8",
);

describe("restauración de designer_return_order_to_sales", () => {
  it("recrea la RPC con los guardas del Diseñador asignado y el bloqueo de órdenes propias", () => {
    expect(migration).toContain("create or replace function public.designer_return_order_to_sales(");
    expect(migration).toContain("security definer");
    expect(migration).toContain("set search_path = public");
    expect(migration).toContain("p.role = 'designer'");
    expect(migration).toContain("raise exception 'ORDER_STALE';");
    expect(migration).toContain("or v_order.designer_id is distinct from v_actor");
    expect(migration).toContain("if v_order.created_by is not distinct from v_actor then");
    expect(migration).toContain("Las órdenes creadas por Diseño no pueden devolverse a Ventas.");
  });

  it("devuelve a Pending sin diseñador, conserva el motivo y deja un evento", () => {
    expect(migration).toContain("set status = 'Pending', designer_id = null, return_reason = v_reason");
    expect(migration).toContain("'designer_returned_to_sales', v_order.status, v_updated.status");
  });

  it("avisa solo a Ventas y omite el aviso genérico únicamente durante este comando", () => {
    expect(migration).toContain("'Orden devuelta desde Diseño'");
    expect(migration).toContain("array[v_sales_recipient]");
    expect(migration).toContain("perform set_config('app.neonprint_status_notice', 'designer_returned_to_sales', true);");
    expect(migration).toContain("perform set_config('app.neonprint_status_notice', '', true);");
    // The trigger patch keys on the command flag, not on the transition, so the
    // Semi-admin Design -> Sales return keeps its generic notice to Sales.
    expect(migration).toContain("current_setting(''app.neonprint_status_notice'', true) is distinct from ''designer_returned_to_sales''");
    expect(migration).toContain("raise exception 'generic status branch not found exactly once in handle_order_change_notification';");
  });

  it("solo usuarios autenticados pueden ejecutarla", () => {
    expect(migration).toContain("revoke all on function public.designer_return_order_to_sales(uuid, text, timestamptz) from public, anon;");
    expect(migration).toContain("grant execute on function public.designer_return_order_to_sales(uuid, text, timestamptz) to authenticated, service_role;");
  });
});

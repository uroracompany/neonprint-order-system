import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { canDesignerReturnToSales } from "../utils/designerOrderRules";

const migration = readFileSync(
  resolve("supabase/migrations/20261012155451_prevent_designer_created_orders_return_to_sales.sql"),
  "utf8",
);

describe("bloqueo de devolución de órdenes creadas por Diseño", () => {
  it("mantiene la RPC protegida y rechaza al Diseñador creador antes de mutar", () => {
    expect(migration).toContain("create or replace function public.designer_return_order_to_sales(");
    expect(migration).toContain("if v_order.created_by is not distinct from v_actor then");
    expect(migration).toContain("Las órdenes creadas por Diseño no pueden devolverse a Ventas.");
    expect(migration).toContain("grant execute on function public.designer_return_order_to_sales(uuid, text, timestamptz) to authenticated;");
  });

  it("no ofrece la acción al Diseñador que creó la orden", () => {
    const order = { created_by: "semi", seller_id: "semi", designer_id: "yo", status: "in_Design", order_design_type: "INTERNAL_DESING" };
    expect(canDesignerReturnToSales(order, "yo")).toBe(true);
    expect(canDesignerReturnToSales({ ...order, created_by: "yo" }, "yo")).toBe(false);
  });
});

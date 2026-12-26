import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (file) => readFileSync(resolve(file), "utf8");
const quoteReturnCommand = read("supabase/migrations/20260827030500_quote_return_order_command_context.sql");
const semiAdminCommand = read("supabase/migrations/20260907110000_semi_admin_cash_audit_sync.sql");

const semiAdminReturnBlock = semiAdminCommand.slice(
  semiAdminCommand.indexOf("if p_action = 'return_quote_to_design' then"),
  semiAdminCommand.indexOf("if p_payload->>'stage' = 'quote' then"),
);

describe("designer return-to-design file hydration contract", () => {

  it("leaves Caja returns as order-state transitions without asset mutation and keeps external returns in Venta", () => {
    expect(quoteReturnCommand).toContain("if v_order.order_design_type = 'EXTERNAL_DESING' then");
    expect(quoteReturnCommand).toContain("v_target_status := 'Pending'");
    expect(quoteReturnCommand).not.toMatch(/(?:delete|update|insert\s+into)\s+public\.order_(?:files|production_files)/i);
    expect(semiAdminReturnBlock).toContain("update public.orders set status = 'in_Design'");
    expect(semiAdminReturnBlock).not.toMatch(/(?:delete|update|insert\s+into)\s+public\.order_(?:files|production_files)/i);
  });
});


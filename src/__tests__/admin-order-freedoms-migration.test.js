/* global process */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { getAdminActionPresentation, ORDER_COMMAND_RESULT } from "../utils/adminActionPresentation";

const migration = readFileSync(join(process.cwd(), "supabase/migrations/20261223234805_admin_order_freedoms.sql"), "utf8");
const policyKeys = [...new Set([...migration.matchAll(/private\.admin_action_item\('([a-z_]+)'/g)].map((match) => match[1]))];

describe("admin order freedoms migration", () => {
  it("validates every command against the policy, with the order locked and its version checked", () => {
    const command = migration.slice(migration.indexOf("function public.admin_execute_order_command("));
    expect(command).toContain("for update");
    expect(command.indexOf("p_expected_updated_at")).toBeLessThan(command.indexOf("assert_admin_order_action_allowed(p_order_id, p_action)"));
    expect(command.indexOf("assert_admin_order_action_allowed(p_order_id, p_action)")).toBeLessThan(command.indexOf("admin_execute_order_command_legacy("));
  });

  it("never lets the admin settle or create a credit", () => {
    expect(migration).toContain("v_order.payment_status <> 'credito'");
    expect(migration).toContain("Un crédito solo se salda desde Caja.");
    expect(migration).toContain("v_status not in ('Pending_Payment', 'parcial', 'pagado')");
  });

  it("keeps internal functions out of reach of the browser", () => {
    expect(migration).toMatch(/revoke all on function private\.admin_action_item\([^)]*\) from public, anon, authenticated;/);
    expect(migration).toMatch(/revoke all on function private\.admin_apply_order_freedom\([^)]*\) from public, anon, authenticated;/);
    expect(migration).toMatch(/revoke all on function public\.admin_reassign_production_assignments\([^)]*\) from public, anon, authenticated;/);
  });

  it("has a Spanish label and a confirmation for every action the policy can offer", () => {
    expect(policyKeys.length).toBeGreaterThan(15);
    for (const key of policyKeys) {
      expect(getAdminActionPresentation({ key }).title, key).not.toBe(key);
      if (!["manage_files", "route_production", "reassign_production"].includes(key)) expect(ORDER_COMMAND_RESULT[key], key).toBeTruthy();
    }
  });
});

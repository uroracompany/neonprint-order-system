import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const migration = readFileSync(resolve("supabase/migrations/20261217100000_semi_admin_phase_a_rules.sql"), "utf8");

describe("semi_admin phase A rules migration (plan 20261217-semi-admin-redesign)", () => {
  it("recreates live functions only through asserted single replacements", () => {
    expect(migration).toContain("create or replace function pg_temp.np_replace_once");
    expect(migration).toContain("if v_count <> 1 then");
    expect(migration).not.toMatch(/supabase\/baseline/);
  });

  it("offers only operators who can work Caja and Production (A2, D2)", () => {
    expect(migration).toContain("$new$p.role = a.producer_role$new$");
    expect(migration).toContain("$new$p.role = 'quote'$new$");
  });

  it("requires the work description before Caja (A1)", () => {
    expect(migration).toContain("'Agrega la descripción del trabajo antes de enviar a Caja.'");
  });

  it("requires 10-character reasons for returns, cancellations and takeovers (A5, D3, D5)", () => {
    expect(migration.match(/Indica un motivo de al menos 10 caracteres para devolver la orden\./g)).toHaveLength(3);
    expect(migration).toContain("Indica un motivo de cancelación de al menos 10 caracteres.");
    expect(migration).toContain("Indica un motivo de al menos 10 caracteres para cambiar al responsable actual.");
  });

  it("notifies the displaced responsible and keeps the command private (D5)", () => {
    expect(migration).toContain("'stage_responsibility_removed'");
    expect(migration).toMatch(/revoke all on function public\.semi_admin_assign_stage_responsibility\(uuid, text, uuid, timestamp with time zone, text, text\)\s+from public, anon, authenticated;/);
  });

  it("archives only own orders with the seller rules (D4)", () => {
    expect(migration).toContain("raise exception 'Solo puedes archivar tus propias órdenes.';");
    expect(migration).toContain("v_order.status not in ('cancelled', 'in_Completed', 'in_Delivered')");
    expect(migration).toContain("grant execute on function public.semi_admin_set_order_archive(uuid, boolean, timestamp with time zone) to authenticated, service_role;");
  });

  it("restores the Caja to Diseño return with pending payment only", () => {
    expect(migration).toContain("if p_action = 'return_quote_to_design' then");
    expect(migration).toContain("v_order.payment_status <> 'Pending_Payment'");
    expect(migration).toContain("'semi_admin_return_quote_to_design'");
  });
});

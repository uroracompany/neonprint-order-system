import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const migration = readFileSync(resolve("supabase/migrations/20261217140000_semi_admin_caja_payment.sql"), "utf8");

describe("semi_admin Caja payment migration (owner decision D1)", () => {
  it("recreates live functions only through asserted replacements and keeps grants", () => {
    expect(migration).toContain("create or replace function pg_temp.np_replace_count");
    expect(migration).toContain("if v_count <> p_expected then");
    expect(migration).not.toMatch(/\bgrant\b|\brevoke\b/i);
    expect(migration).not.toMatch(/supabase\/baseline/);
  });

  it("lets a semi_admin hold Caja", () => {
    expect(migration).toContain("$new$p.role in ('quote', 'semi_admin')), '[]'::jsonb),$new$");
    expect(migration).toContain("if v_assignee_role not in ('quote', 'semi_admin') then");
    expect(migration).toContain("if v_role is null or v_role not in ('quote', 'semi_admin') then");
  });

  it("accepts the semi_admin in the Caja payment commands but never for credit", () => {
    expect(migration).toContain("v_role is null or v_role not in ('quote', 'admin', 'semi_admin')");
    expect(migration).toContain("v_profile_role not in ('quote', 'admin', 'semi_admin') then");
    expect(migration).toContain("p.role in ('quote', 'semi_admin')$new$");
    expect(migration.match(/El crédito solo lo aprueba Caja o Administración\./g)).toHaveLength(2);
    expect(migration).toContain("if v_role = 'semi_admin' and p_payment_status = 'credito' then");
  });

  it("extends the trigger audit proofs to the semi_admin actor", () => {
    expect(migration).toContain("2, 'invoice code guard: actors'");
    expect(migration).toContain("'paid without receipt proof: actor'");
    expect(migration).toContain("'authorize production: payment proof actor'");
  });

  it("offers the Caja actions only to the Caja responsible", () => {
    expect(migration).toContain("and v_order.quote_id = v_actor");
    expect(migration).toContain("'key', 'cashier_payment'");
    expect(migration).toContain("'key', 'authorize_production'");
    expect(migration).toContain("'key', 'cashier_complete_payment'");
  });
});

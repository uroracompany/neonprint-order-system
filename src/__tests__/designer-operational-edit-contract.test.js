import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const migrationPath = resolve("supabase/migrations/20261204175028_designer_operational_edits_and_browser_push.sql");
const migration = readFileSync(migrationPath, "utf8");

describe("designer operational order editing", () => {
  it("allows only operational fields while retaining assignment, stage and concurrency guards", () => {
    expect(migration).toContain("v_order.designer_id is distinct from v_actor");
    expect(migration).toContain("v_order.status <> 'in_Design'");
    expect(migration).toContain("v_order.updated_at is distinct from p_expected_updated_at");
    expect(migration).toContain("'description', 'material', 'termination_type', 'delivery_date'");
    expect(migration).toContain("Campo no permitido: %");
    expect(migration).toContain("description = case when p_changes ? 'description'");
    expect(migration).toContain("delivery_date = case when p_changes ? 'delivery_date'");
    expect(migration).not.toMatch(/client_contact\s*=\s*case when p_changes/);
    expect(migration).not.toMatch(/payment_status\s*=\s*case when p_changes/);
  });

  it("validates the delivery date as text before converting it to a date", () => {
    const validationStart = migration.indexOf("if p_changes ? 'delivery_date' then");
    const validationEnd = migration.indexOf("\n  end if;", validationStart);
    const dateValidation = migration.slice(validationStart, validationEnd);

    expect(dateValidation).toContain("v_delivery_date_text !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'");
    expect(dateValidation).toContain("v_delivery_date := v_delivery_date_text::date");
    expect(dateValidation).not.toMatch(/v_delivery_date\s*!~/);
    expect(dateValidation.indexOf("v_delivery_date_text !~")).toBeLessThan(
      dateValidation.indexOf("v_delivery_date := v_delivery_date_text::date"),
    );
    expect(dateValidation).toContain("exception when others");
  });
});

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  "supabase/migrations/20261216180000_notification_rework_return_single_notice.sql",
  "utf8",
).replace(/\r\n/g, "\n");

describe("F3-06 single notice when a reworked order returns to Entrega", () => {
  it("patches the live milestone trigger exactly once and fails otherwise", () => {
    expect(migration).toContain("pg_get_functiondef('public.handle_order_milestone_notification()'::regprocedure)");
    expect(migration).toContain("v_old constant text := 'elsif new.status = ''in_Completed'' then';");
    expect(migration).toContain("raise exception 'in_Completed milestone branch not found exactly once");
  });

  it("skips the in_Completed notices only while a rework handoff is still open", () => {
    expect(migration).toContain("'elsif new.status = ''in_Completed'' and not exists ('");
    expect(migration).toContain("' where rework_handoff.order_id = new.id'");
    expect(migration).toContain("' and rework_handoff.returned_to_delivery_at is null'");
    expect(migration).toContain("' and rework_handoff.cancelled_at is null'");
  });

  it("changes no grants and drops nothing", () => {
    const sql = migration.split("\n").filter((line) => !line.trim().startsWith("--")).join("\n");
    expect(sql).not.toMatch(/\bgrant\b|\brevoke\b|\bdrop\b/i);
  });
});

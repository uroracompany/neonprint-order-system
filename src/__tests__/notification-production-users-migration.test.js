import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  "supabase/migrations/20261216170000_notification_production_users_after_production.sql",
  "utf8",
).replace(/\r\n/g, "\n");

describe("F2-01 production users in status notices", () => {
  it("patches the live trigger function exactly once and fails otherwise", () => {
    expect(migration).toContain("pg_get_functiondef('public.handle_order_change_notification()'::regprocedure)");
    expect(migration).toContain("case when new.status = ''in_Delivered'' then array[]::uuid[] else production_users end");
    expect(migration).toContain("raise exception 'status notice production recipients not found exactly once");
    expect(migration).toContain("execute replace(v_def, v_old, v_new);");
  });

  it("only notifies producers when the order leaves a production stage", () => {
    expect(migration).toContain(
      "case when new.status <> ''in_Delivered'' and old.status in (''in_Production'', ''in_Termination'', ''in_Completed'')",
    );
    expect(migration).toContain("' then production_users else array[]::uuid[] end'");
  });

  it("changes no grants and drops nothing", () => {
    const sql = migration.split("\n").filter((line) => !line.trim().startsWith("--")).join("\n");
    expect(sql).not.toMatch(/\bgrant\b|\brevoke\b|\bdrop\b/i);
  });
});

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import process from "node:process";
import { describe, expect, it } from "vitest";

const read = (file) => readFileSync(resolve(process.cwd(), file), "utf8");

describe("responsibility and Caja routing contract", () => {
  const actionPresentation = read("src/utils/adminActionPresentation.js");
  const migration = read("supabase/migrations/20260905131848_reconcile_admin_semi_admin_order_flow.sql");

  it("allows an Admin to leave Caja unselected and persists the actor as quote responsible", () => {
    expect(actionPresentation).toContain('quote: { label: "Responsable de Caja", users: "quote", optional: true');
    expect(migration).toContain("quote_id = v_actor");
    expect(migration).toContain("admin_route_quote_to_actor_command");
    expect(migration).toContain("p.role = 'admin'");
  });
});

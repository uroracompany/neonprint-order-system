import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const migration = readFileSync("supabase/migrations/20261216190000_foreign_key_lookup_indexes.sql", "utf8");

describe("Day 5 database contracts", () => {
  it("indexes the foreign keys read on hot paths, without touching data or policies", () => {
    for (const [table, column] of [
      ["public.push_subscriptions", "user_id"],
      ["private.push_delivery_jobs", "subscription_id"],
      ["public.order_production_files", "assigned_to"],
      ["public.delivery_rework_events", "delivery_id"],
      ["public.client_payment_allocations", "order_id"],
      ["public.order_asset_cleanup_queue", "order_id"],
      ["public.order_creation_commands", "order_id"],
    ]) {
      expect(migration).toMatch(new RegExp(`create index if not exists \\w+\\s+on ${table.replace(".", "\\.")} \\(${column}\\);`));
    }
    const statements = migration.replace(/--.*$/gm, "").split(";").map((s) => s.trim()).filter(Boolean);
    expect(statements.every((s) => s.startsWith("create index if not exists"))).toBe(true);
  });
});

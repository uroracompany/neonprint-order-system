/* global process */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path) => readFileSync(join(process.cwd(), path), "utf8");
const NAME = "20261227010000_live_changes_and_fast_reads.sql";
const migration = read(`supabase/migrations/${NAME}`);

// What it does is checked in supabase/tests/live_changes_and_fast_reads.sql; here, that it can be applied and undone safely.
describe("live changes and fast reads", () => {
  it("lets nobody without a session ask which orders they can see", () => {
    expect(migration).toMatch(/revoke all on function public\.my_production_orders\(\) from public, anon/);
  });

  it("only touches the rules to read", () => {
    expect(migration).toContain("cmd = 'SELECT'");
    expect(migration).not.toMatch(/drop policy|create policy|disable row level security/i);
  });

  it("stops telling about the files when it is undone", () => {
    expect(read(`supabase/rollback/${NAME}`)).toContain("drop trigger trg_broadcast_order_file_realtime_change on public.order_files");
  });

  it("never runs its tests against real data", () => {
    expect(read("supabase/tests/live_changes_and_fast_reads.sql").trim().endsWith("rollback;")).toBe(true);
  });

  // The private channel is the only one: a screen that listens to the tables of the orders makes the database check every window.
  it("no screen of orders listens to the tables", () => {
    for (const file of ["src/utils/realtimeCoordinator.js", "src/hooks/useOrdersRealtimeSync.js", "src/hooks/useOrderParticipation.js"]) {
      expect(read(file)).not.toContain("postgres_changes");
    }
  });
});

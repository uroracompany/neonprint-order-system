/* global process */
import { readFileSync, readdirSync } from "node:fs";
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

  // The private channel is the only one: with a screen that listens to a table, the database checks each change against every window.
  it("no screen listens to the tables", () => {
    const files = readdirSync(join(process.cwd(), "src"), { recursive: true }).filter((file) => /\.jsx?$/.test(file) && !file.includes("__tests__"));
    expect(files.length).toBeGreaterThan(100);
    expect(files.filter((file) => read(`src/${file}`).includes("postgres_changes"))).toEqual([]);
  });

  it("tells each person what is only theirs, and can stop telling it", () => {
    const name = "20261227020000_live_personal_changes.sql";
    const tables = ["notifications", "order_event_reviews", "order_assignment_receipts", "order_return_handoffs", "profiles"];
    for (const table of tables) {
      expect(read(`supabase/migrations/${name}`)).toMatch(new RegExp(`create trigger trg_broadcast_personal_change after [\\w ]+ on public\\.${table}\\b`));
      expect(read(`supabase/rollback/${name}`)).toContain(`drop trigger trg_broadcast_personal_change on public.${table};`);
    }
    expect(read(`supabase/migrations/${name}`)).toMatch(/revoke all on function public\.broadcast_personal_change\(\) from public, anon, authenticated/);
  });
});

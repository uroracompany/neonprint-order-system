/* global process */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path) => readFileSync(join(process.cwd(), path), "utf8");
const NAME = "20261226220000_admin_any_order.sql";
const migration = read(`supabase/migrations/${NAME}`);
const rollback = read(`supabase/rollback/${NAME}`);

// What it does is checked in supabase/tests/admin_any_order.sql; here, that it can be applied and undone safely.
describe("Administración works any order", () => {
  it("stops when a function is not as it expects, whatever its line endings", () => {
    expect(migration).toContain("chr(13)");
    expect(migration).toMatch(/raise exception 'Could not patch %/);
  });

  it("creates the order only for a signed-in person", () => {
    expect(migration).toMatch(/revoke all on function public\.admin_create_order\([^)]*\) from public, anon/);
    expect(migration).toMatch(/grant execute on function public\.admin_create_order\([^)]*\) to authenticated/);
  });

  it("can be undone: what it adds is removed", () => {
    const added = [...migration.matchAll(/create function ((?:public|private)\.\w+)/g)].map(([, name]) => name);
    expect(added.length).toBeGreaterThan(3);
    for (const name of added) expect(rollback).toContain(`drop function ${name}(`);
  });

  it("never runs its tests against real data", () => {
    expect(read("supabase/tests/admin_any_order.sql").trim().endsWith("rollback;")).toBe(true);
  });
});

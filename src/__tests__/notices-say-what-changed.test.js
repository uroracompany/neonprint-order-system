/* global process */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { matchesText } from "../utils/orderListFilters";

const read = (path) => readFileSync(join(process.cwd(), path), "utf8");
const NAME = "20261227030000_notices_say_what_changed.sql";
const patchesOf = (path) => [...read(path).matchAll(/select pg_temp\.patch\('([^']+)',\s*\$s\$([\s\S]*?)\$s\$,\s*\$s\$([\s\S]*?)\$s\$\);/g)].map(([, name, before, after]) => ({ name, before, after }));

// What it does is checked in supabase/tests/notices_say_what_changed.sql; here, that it can be applied and undone safely.
describe("notices that say what changed", () => {
  it("can be undone line by line", () => {
    const applied = patchesOf(`supabase/migrations/${NAME}`);
    expect(applied.length).toBeGreaterThan(5);
    expect(patchesOf(`supabase/rollback/${NAME}`)).toEqual(applied.map(({ name, before, after }) => ({ name, before: after, after: before })).reverse());
  });

  it("does not let anybody call what is only for the database", () => {
    expect(read(`supabase/migrations/${NAME}`)).toMatch(/revoke all on function private\.describe_order_changes\(jsonb, jsonb\), private\.short_day\(text\) from public, anon, authenticated/);
  });

  it("never runs its tests against real data", () => {
    expect(read("supabase/tests/notices_say_what_changed.sql").trim().endsWith("rollback;")).toBe(true);
  });
});

it("finds a name that was written with two spaces", () => {
  expect(matchesText("demo  uno", ["Demo Uno"])).toBe(true);
});

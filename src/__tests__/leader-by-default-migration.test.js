// What the migration that sends the work to the leader must keep. The behaviour is in supabase/tests/leader_by_default.sql.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const NAME = "20261227140000_leader_by_default.sql";
const [migration, reverse] = ["supabase/migrations", "supabase/rollback"].map((folder) => readFileSync(resolve(folder, NAME), "utf8"));
const patchedBy = (sql) => [...new Set([...sql.matchAll(/pg_temp\.patch\('([^']+)'/g)].map((match) => match[1]))].sort();

describe("migration that sends the work of an area to its leader", () => {
  it("does not lose anything that is saved", () => {
    expect(migration).not.toMatch(/\bdrop (table|column|function)\b|\btruncate\b|\bdelete from\b/i);
  });

  it("keeps its helper out of reach of the screens", () => {
    expect(migration).toMatch(/create function private\.hand_area_to_leader\([^)]*\)[\s\S]*?set search_path = ''/);
    expect(migration).toMatch(/revoke execute on function private\.hand_area_to_leader\(text, uuid\) from public, anon, authenticated/);
  });

  it("has a reverse step for every function it changes", () => {
    expect(patchedBy(migration)).toHaveLength(4);
    expect(patchedBy(reverse)).toEqual(patchedBy(migration));
    expect(reverse).toContain("drop function private.hand_area_to_leader(text, uuid)");
  });
});

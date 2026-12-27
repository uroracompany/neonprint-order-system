import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  resolve("supabase/migrations/20261020031249_allow_designer_material_insert.sql"),
  "utf8",
);
const canonicalPolicy = readFileSync(
  resolve("supabase/migrations/20260922160910_semi_admin_history_verified_quote_return.sql"),
  "utf8",
);

describe("designer direct client and material creation", () => {

  it("adds only designer insert eligibility and retains the active-area guard", () => {
    expect(canonicalPolicy).toContain("create policy materials_insert_admin");
    expect(migration).toContain("drop policy if exists materials_insert_admin on public.materials");
    expect(migration).toContain("public.current_profile_role() in ('admin', 'semi_admin', 'designer')");
    expect(migration).toContain("production_area_code is not null");
    expect(migration).toContain("where area.code = production_area_code and area.is_active");
    expect(migration).not.toMatch(/create policy .*materials_(update|delete)/i);
    expect(migration).not.toContain("clients_");
  });
});

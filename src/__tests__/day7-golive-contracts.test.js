import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");

describe("Day 7 go-live contracts", () => {
  it("closes the KPI functions to requests without a session, keeping signed-in users and the server (F7-01)", () => {
    const migration = read("supabase/migrations/20261216200000_revoke_anon_kpi_execute.sql");
    expect(migration).toContain("p.proname like 'kpi\\_%' or p.proname in ('_kpi_get_period_bounds', 'count_clients_without_orders')");
    expect(migration).toContain("revoke execute on function %s from public, anon");
    expect(migration).toContain("grant execute on function %s to authenticated, service_role");
    expect(migration).not.toMatch(/\b(drop|delete|truncate|alter table)\b/i);
  });

  it("checks text files out with LF so SQL and source contract tests behave the same on Windows and CI", () => {
    expect(read(".gitattributes")).toMatch(/^\* text=auto eol=lf$/m);
  });
});

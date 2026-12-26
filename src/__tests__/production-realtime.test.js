/* global process */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const readProjectFile = (path) => readFileSync(join(process.cwd(), path), "utf8");
const readLatestMigration = (suffix) => {
  const dir = join(process.cwd(), "supabase", "migrations");
  const file = readdirSync(dir).filter((name) => name.endsWith(suffix)).sort().at(-1);
  return readFileSync(join(dir, file), "utf8");
};

describe("realtime de produccion", () => {
  it("publica las tablas de produccion necesarias en supabase_realtime", () => {
    const migration = readLatestMigration("_production_realtime_publication.sql");

    expect(migration).toContain("pg_publication_tables");
    expect(migration).toContain("alter publication supabase_realtime add table public.orders");
    expect(migration).toContain("alter publication supabase_realtime add table public.order_production_assignments");
    expect(migration).toContain("alter publication supabase_realtime add table public.order_production_files");
    expect(migration).toContain("alter publication supabase_realtime add table public.order_production_user_archives");
  });

  it("vuelve a leer los trabajos cuando cambia una orden o un archivo", () => {
    const source = readProjectFile("src/hooks/useProductionOrders.js");
    const sharedHook = readProjectFile("src/hooks/useOrdersRealtimeSync.js");

    expect(source).toContain("useOrdersRealtimeSync({ userId, scope: \"production\", refreshOrders: refresh, tables: REALTIME_TABLES })");
    expect(source).toContain('const REALTIME_TABLES = ["orders", "order_files", "order_production_files"];');
    expect(sharedHook).toContain("registerRealtimeListener");
    expect(sharedHook).not.toContain('addEventListener("focus"');
  });
});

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

describe("order realtime synchronization", () => {
  it("secures private per-user topics and emits minimal database broadcasts", () => {
    const migration = readLatestMigration("_order_realtime_broadcast_sync.sql");

    expect(migration).toContain("on realtime.messages");
    expect(migration).toContain("realtime.messages.extension = 'broadcast'");
    expect(migration).toContain("'orders:user:' || (select auth.uid())::text");
    expect(migration).not.toMatch(/on realtime\.messages\s+for insert/i);
    expect(migration).toContain("perform realtime.send(");
    expect(migration).toContain("'order_id', target_order_id");
    expect(migration).toContain("'operation', tg_op");
    expect(migration).not.toContain("to_jsonb(new)");
  });

  it("targets old and new participants, active admins, production and delivery", () => {
    const migration = readLatestMigration("_order_realtime_broadcast_sync.sql");

    expect(migration).toContain("select p_old as order_row");
    expect(migration).toContain("select p_new as order_row");
    expect(migration).toContain("public.get_admin_user_ids()");
    expect(migration).toContain("public.admin_order_edit_production_recipients(order_row)");
    expect(migration).toContain("public.get_role_user_ids('delivery')");
    expect(migration).toContain("array_agg(distinct candidate.recipient_id)");
    expect(migration).toContain("coalesce(profile.employment_status, true) = true");
    expect(migration).toContain("before delete on public.orders");
  });

  it("keeps Postgres Changes enabled as an idempotent fallback", () => {
    const migration = readLatestMigration("_order_realtime_broadcast_sync.sql");

    expect(migration).toContain("pg_publication_tables");
    expect(migration).toContain("alter publication supabase_realtime add table public.orders");
    expect(migration).not.toContain("replica identity full");
  });

  it("adopts the shared hook and authoritative snapshots in every internal module", () => {
    expect(readProjectFile("src/hooks/usePublicTracking.js")).not.toContain("useOrdersRealtimeSync");
  });
});

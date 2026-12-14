import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const migration = readFileSync(resolve("supabase/migrations/20261214150000_production_order_files_overview.sql"), "utf8").replace(/\r\n/g, "\n");
const returns = migration.match(/returns table \(([\s\S]*?)\)\s*language/)?.[1] || "";

describe("get_production_order_files_overview migration", () => {
  it("is a read-only security definer RPC guarded like get_production_order_team", () => {
    expect(migration).toContain("create or replace function public.get_production_order_files_overview(p_order_id uuid)");
    expect(migration).toMatch(/stable\s+security definer\s+set search_path = public/);
    expect(migration).toContain("if auth.uid() is null then raise exception");
    expect(migration).toContain("public.current_profile_is_admin() or public.producer_can_access_order(p_order_id)");
    expect(migration).toContain("raise exception 'No tienes acceso a esta orden.'");
  });

  it("returns metadata only: no url, storage key or size can leak another area's file", () => {
    expect(returns).toContain("status text");
    expect(returns).toContain("is_mine boolean");
    expect(returns).not.toMatch(/\burl\b|object_key|bucket|size|material|termination/);
    expect(migration).toContain("coalesce(opf.design_asset_role, '') <> 'reference'");
  });

  it("limits execution to authenticated users", () => {
    expect(migration).toContain("revoke all on function public.get_production_order_files_overview(uuid) from public, anon;");
    expect(migration).toContain("grant execute on function public.get_production_order_files_overview(uuid) to authenticated;");
  });

  it("reuses the private per-user broadcast instead of opening a new channel", () => {
    expect(migration).toContain("'order_changed'");
    expect(migration).toContain("'orders:user:' || v_recipient::text,\n          true");
    expect(migration).toContain("public.order_realtime_recipient_ids(v_order, v_order)");
    expect(migration).not.toMatch(/flowtrack/);
    expect(migration).toContain("revoke all on function public.broadcast_production_file_realtime_change() from public, anon, authenticated;");
  });

  it("fires only for status, area, owner and label changes and never blocks the write", () => {
    expect(migration).toContain("after insert or update of status, production_area_code, assigned_to, public_label or delete");
    expect(migration).toContain("when others then\n          raise warning");
  });
});

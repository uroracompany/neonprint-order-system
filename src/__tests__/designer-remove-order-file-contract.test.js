import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  resolve("supabase/migrations/20260829145756_designer_remove_order_file.sql"),
  "utf8",
);

describe("designer persisted-file removal contract", () => {
  it("keeps the removal command scoped, versioned and storage-safe", () => {
    expect(migration).toContain("create or replace function public.designer_remove_order_file(");
    expect(migration).toContain("v_order.designer_id is distinct from v_actor");
    expect(migration).toContain("v_order.status <> 'in_Design'");
    expect(migration).toContain("v_order.updated_at is distinct from p_expected_updated_at");
    expect(migration).toContain("where id = p_file_id");
    expect(migration).toContain("and order_id = p_order_id");
    expect(migration).toContain("perform public.enqueue_admin_order_asset_deletion(p_order_id, v_file.url, 'order-docs')");
    expect(migration).toContain("revoke all on function public.enqueue_admin_order_asset_deletion(uuid, text, text) from public, anon, authenticated");
    expect(migration).toContain("delete from public.order_production_files where id = v_file.id and order_id = p_order_id");
    expect(migration).toContain("revoke all on function public.designer_remove_order_file(uuid, uuid, timestamptz) from public, anon");
  });

  it("keeps both canonical and legacy Supabase references resolvable by the internal cleanup queue", () => {
    expect(migration).toContain("('supabase://' || f.bucket || '/' || f.object_key) = v_url");
    expect(migration).toContain("'^https?://[^/]+/storage/v1/object/[^/]+/[^/]+/([^?]+).*$','\\1'");
    expect(migration).toContain("v_object_path := v_parts[2]");
  });
});


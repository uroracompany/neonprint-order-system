import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const sql = readFileSync(resolve("supabase/migrations/20261215120000_designer_remove_unattached_order_file.sql"), "utf8").replace(/\r\n/g, "\n");

describe("designer_remove_unattached_order_file", () => {
  it("is limited to the responsible active designer on an in-design order", () => {
    expect(sql).toContain("p.role = 'designer'");
    expect(sql).toContain("v_order.designer_id is distinct from v_actor");
    expect(sql).toContain("v_order.status <> 'in_Design'");
    expect(sql).toContain("f.uploaded_by = v_actor");
  });

  it("refuses files that are already attached to the order", () => {
    expect(sql).toContain("pf.order_file_id = v_file.id or pf.url = v_ref");
    expect(sql).toContain("El archivo ya está asociado a la orden.");
  });

  it("deletes through the existing outbox and is callable only by signed-in users", () => {
    expect(sql).toContain("public.enqueue_admin_order_asset_deletion(p_order_id, v_ref, 'order-docs')");
    expect(sql).toContain("revoke all on function public.designer_remove_unattached_order_file(uuid, uuid) from public, anon;");
    expect(sql).toContain("grant execute on function public.designer_remove_unattached_order_file(uuid, uuid) to authenticated;");
  });
});

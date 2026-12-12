import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { validateOrderAssetAction } from "../../server/storage-gateway.js";

const migration = readFileSync(
  resolve("supabase/migrations/20261211210001_designer_file_commands_and_voucher.sql"),
  "utf8",
);
const reworkMigration = readFileSync(
  resolve("supabase/migrations/20260830120629_delivery_return_rework.sql"),
  "utf8",
);
const lastFileGuardMigration = readFileSync(
  resolve("supabase/migrations/20260630000002_admin_protect_last_file_and_preview.sql"),
  "utf8",
);
const productionPage = readFileSync(resolve("src/pages/page-production.jsx"), "utf8");
const activityMigration = readFileSync(
  resolve("supabase/migrations/20261211210002_designer_file_activity_timeline.sql"),
  "utf8",
);

describe("Designer file backend contract", () => {
  it("allows the assigned Designer to edit design files on a closed order", () => {
    expect(validateOrderAssetAction({
      order: {
        id: "order-1",
        status: "in_Completed",
        designer_id: "designer-1",
        is_archived: false,
        is_archived_admin: false,
        is_archived_designer: false,
        operational_status: "active",
      },
      role: "designer",
      userId: "designer-1",
      category: "design",
      action: "write",
    })).toBeNull();
  });

  it("still rejects closed-order edits from another Designer or to the Voucher", () => {
    const order = {
      status: "in_Delivered",
      designer_id: "designer-1",
      is_archived: false,
      is_archived_admin: false,
      is_archived_designer: false,
      operational_status: "active",
    };
    expect(validateOrderAssetAction({ order, role: "designer", userId: "designer-2", category: "design", action: "write" })?.status).toBe(409);
    expect(validateOrderAssetAction({ order, role: "designer", userId: "designer-1", category: "preview", action: "write" })?.status).toBe(409);
  });

  it("keeps Caja gated by a valid Voucher and a separate production file with an active area", () => {
    expect(migration).toContain("Adjunta un Voucher válido antes de enviar a Caja.");
    expect(migration).toContain("'r2://' || f.bucket || '/' || f.object_key");
    expect(migration).toContain("'supabase://' || f.bucket || '/' || f.object_key");
    expect(migration).toContain("join public.order_production_files pf");
    expect(migration).toContain("join public.production_areas pa on pa.code = pf.production_area_code and pa.is_active");
  });

  it("preserves the legacy file RPC and accepts a public tracking label for current uploads", () => {
    expect(migration).toMatch(/designer_mutate_order_file\([\s\S]*?p_assigned_to uuid,\s+p_public_label text\s*\)/);
    expect(migration).toContain("create or replace function public.designer_mutate_order_file(");
    expect(migration).toContain("nullif(trim(p_public_label), '')");
    expect(migration).toContain("revoke all on function public.designer_mutate_order_file(uuid, text, uuid, uuid, text, text, uuid) from public, anon");
    expect(migration).toContain("grant execute on function public.designer_mutate_order_file(uuid, text, uuid, uuid, text, text, uuid, text) to authenticated");
  });

  it("replaces file assets in place so closed one-file orders and Delivery rework history remain valid", () => {
    const replaceStart = migration.indexOf("if p_action = 'replace' then");
    const removeStart = migration.indexOf("-- Remove only detaches design assets.", replaceStart);
    const replaceBlock = migration.slice(replaceStart, removeStart);

    expect(replaceBlock).toContain("update public.order_production_files");
    expect(replaceBlock).toContain("where id = v_file.id and order_id = p_order_id");
    expect(replaceBlock).not.toMatch(/delete\s+from\s+public\.order_production_files/i);
    expect(replaceBlock).toContain("status = case when v_closed then v_file.status else 'pending' end");
    expect(replaceBlock).toContain("production_area_code = v_area_target");
    expect(replaceBlock).toContain("order_file_id = v_new_file.id");
    expect(replaceBlock).toContain("perform public.enqueue_admin_order_asset_deletion(p_order_id, v_file.url, 'order-docs')");
    expect(replaceBlock).toContain("'old_file_status', v_file.status");
    expect(replaceBlock).toContain("'closed_order', v_closed");
    expect(replaceBlock).toContain("values (p_order_id, v_actor, 'designer_file_replaced'");
    expect(replaceBlock).toContain("'old_order_file_id', v_file.order_file_id");
    expect(replaceBlock).toContain("'old_url', v_file.url, 'url', v_url");
    expect(replaceBlock).toContain("'file_status', case when v_closed then v_file.status else 'pending' end");
    expect(lastFileGuardMigration).toContain("before delete on public.order_production_files");
    expect(reworkMigration).toContain("production_file_id uuid not null references public.order_production_files(id) on delete restrict");
    expect(migration).toContain("if exists (select 1 from public.order_production_files pf");

    const retryGate = migration.indexOf("-- A committed replacement may be retried after the client loses its ACK");
    expect(retryGate).toBeGreaterThan(-1);
    expect(retryGate).toBeLessThan(replaceStart);
    expect(migration.slice(retryGate, replaceStart)).toContain("where f.id = p_order_file_id");
    expect(migration.slice(retryGate, replaceStart)).toContain("return v_order");
  });

  it("prevents a stale Production action from advancing a replaced pending row to termination", () => {
    const statusRpcStart = migration.lastIndexOf("create or replace function public.update_production_file_status(");
    const statusRpc = migration.slice(statusRpcStart);
    expect(statusRpcStart).toBeGreaterThan(-1);
    expect(statusRpc).toContain("if p_next_status = 'in_termination' and file_row.status <> 'in_production' then");
    expect(statusRpc).toContain("if p_next_status = 'completed' and file_row.status <> 'in_termination' then");
    expect(statusRpc).toContain("if p_next_status = 'in_production' and file_row.status <> 'in_termination' then");
  });

  it("allows the authorized Designer RPC to remove the last advanced-order file without changing order status", () => {
    const removeStart = migration.indexOf("-- Remove only detaches design assets.");
    const removeEnd = migration.indexOf("return v_updated;", removeStart);
    const removeBlock = migration.slice(removeStart, removeEnd);
    const triggerStart = migration.indexOf("create or replace function public._admin_prevent_last_file_delete()");
    const triggerEnd = migration.indexOf("revoke all on function public._admin_prevent_last_file_delete()", triggerStart);
    const trigger = migration.slice(triggerStart, triggerEnd);

    expect(removeBlock).toContain("set_config('app.neonprint_order_command', 'designer_file_remove', true)");
    expect(removeBlock).toContain("delete from public.order_production_files where id = v_file.id and order_id = p_order_id");
    expect(removeBlock).toContain("set_config('app.neonprint_order_command', 'on', true)");
    expect(removeBlock).not.toMatch(/set\s+status\s*=/i);
    expect(removeBlock).toContain("'designer_file_removed'");
    expect(removeBlock).toContain("item.production_file_id = v_file.id");
    expect(removeBlock).toContain("handoff.cancelled_at is null");
    expect(removeBlock).toContain("item.cancelled_at is null");
    expect(removeBlock).toContain("v_cancelled_rework_items > 0");
    expect(removeBlock).toContain("and not exists (");
    expect(trigger).toContain("v_file_count = 0 and v_command = 'designer_file_remove'");
    expect(trigger).toContain("p.role = 'designer'");
    expect(trigger).toContain("o.designer_id = v_actor");
    expect(trigger).toContain("p.deleted_at is null");
    expect(trigger).toContain("o.operational_status is distinct from 'blocked'");
    expect(trigger).toContain("raise exception 'No se puede eliminar el único archivo de áreas.");
  });

  it("cancels only the removed active rework item and preserves its snapshot and history", () => {
    expect(migration).toContain("add column if not exists production_file_name text");
    expect(migration).toContain("add column if not exists cancelled_at timestamptz");
    expect(migration).toContain("add column if not exists cancelled_by uuid references public.profiles(id)");
    expect(migration).toContain("production_file_id = v_file.id");
    expect(migration).toContain("set cancelled_at = now(), cancelled_by = v_actor");
    expect(migration).toContain("item.recipient_id = v_actor");
    expect(migration).toContain("where item.event_id = handoff.event_id and item.cancelled_at is null");
    expect(migration).toContain("drop index if exists public.delivery_rework_handoffs_one_active_order_idx");
    expect(migration).toContain("where returned_to_delivery_at is null and cancelled_at is null");
    expect(migration).toContain("capture_delivery_rework_file_snapshot");
    expect(migration).toContain("production_file_name");
    expect(migration).toContain("'production_area_code', item.production_area_code");
    expect(migration).toContain("and item.cancelled_at is null");
    expect(migration).toContain("and handoff.cancelled_at is null");
    expect(migration).toContain("update public.delivery_rework_handoffs handoff");
    expect(migration).toMatch(/handoff\.returned_to_delivery_at is null\s+and handoff\.cancelled_at is null/);
    expect(migration).toContain("item.event_id = handoff.event_id and item.cancelled_at is null");
    expect(migration).toContain("where order_id = order_row.id and returned_to_delivery_at is null and cancelled_at is null for update");
    expect(productionPage).toContain('.is("cancelled_at", null)');
    expect(migration).toContain("and item.recipient_id = v_actor");
    expect(migration).not.toMatch(/drop\s+function\s+public\.get_order_participation_timeline/i);
    expect(migration).not.toMatch(/create\s+or\s+replace\s+function\s+public\.get_order_participation_timeline/i);
    const timelineMigration = readFileSync(
      resolve("supabase/migrations/20261211210002_designer_file_activity_timeline.sql"),
      "utf8",
    );
    expect(timelineMigration).toContain("p.employment_status IS DISTINCT FROM false");
  });

  it("returns active rework notes only to the exact recipient", () => {
    expect(migration).toContain("and item.recipient_id = v_actor");
    expect(migration).toContain("and item.cancelled_at is null");
    expect(migration).toContain("and handoff.cancelled_at is null");
  });

  it("records a Designer upload only once in the activity timeline", () => {
    const productionFileLoopStart = activityMigration.indexOf("-- 3. Production file events");
    const productionFileLoopEnd = activityMigration.indexOf("-- 4. Production area assignments", productionFileLoopStart);
    const productionFileLoop = activityMigration.slice(productionFileLoopStart, productionFileLoopEnd);
    expect(productionFileLoop).toContain("'designer_file_added', 'designer_file_replaced'");
    expect(productionFileLoop).toContain("opf.order_file_id");
    expect(productionFileLoop).toContain("Archivo agregado:");
    expect(activityMigration).toContain("'role', CASE WHEN v_event.event_type = 'production_file_status_changed' THEN 'production' ELSE 'design' END");
    expect(productionFileLoop).toContain("added_event.changes ->> 'file_id' = v_prod.id::text");
    expect(productionFileLoop).toContain("added_event.changes ->> 'order_file_id' = v_prod.order_file_id::text");
  });
});

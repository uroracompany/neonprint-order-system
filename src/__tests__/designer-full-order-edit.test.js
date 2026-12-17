import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { getProductionFiles } from "../utils/production";
import { buildDesignerGeneralChanges, canEditDesignerFullOrder, getActiveDesignerFiles, DESIGN_ASSET_ROLE } from "../utils/designerFullOrderEdit";

const migration = readFileSync(resolve("supabase/migrations/20261205052358_designer_full_order_edit_and_asset_roles.sql"), "utf8");
const internalEditGuardMigration = readFileSync(resolve("supabase/migrations/20261205132917_designer_internal_edit_asset_guard.sql"), "utf8");
const migrationNames = readdirSync(resolve("supabase/migrations"));
const designerCaseTypeFixName = migrationNames.find((name) => /^\d+_designer_update_order_case_types\.sql$/.test(name));
const designerCaseTypeFixMigration = designerCaseTypeFixName
  ? readFileSync(resolve("supabase/migrations", designerCaseTypeFixName), "utf8")
  : "";
const designerFieldGuardName = migrationNames.find((name) => /^\d+_designer_order_field_guard\.sql$/.test(name));
const designerFieldGuardMigration = designerFieldGuardName
  ? readFileSync(resolve("supabase/migrations", designerFieldGuardName), "utf8")
  : "";
const designerPage = readFileSync(resolve("src/pages/page-designer.jsx"), "utf8");
const editModal = readFileSync(resolve("src/components/orders/DesignerEditOrderModal.jsx"), "utf8");
const editModalCss = readFileSync(resolve("src/components/orders/DesignerEditOrderModal.css"), "utf8");
const sharedFields = readFileSync(resolve("src/components/orders/OrderFormFields.jsx"), "utf8");

describe("Designer full order editing", () => {
  it("builds only general order changes and never serializes design assets in the internal editor payload", () => {
    expect(buildDesignerGeneralChanges({
      client_id: "client-42",
      order_type: "normal",
      description: "Vinil para fachada",
      delivery_date: "2026-12-05",
      order_design_type: "INTERNAL_DESING",
      order_file_url: '["r2://order-docs/keep.pdf"]',
      preview_image: "r2://order-previews/keep.png",
      reference_images: ["r2://order-docs/ref.jpg"],
    })).toEqual({
      client_id: "client-42",
      order_type: "normal",
      description: "Vinil para fachada",
      delivery_date: "2026-12-05",
      order_design_type: "INTERNAL_DESING",
    });
  });

  it("keeps historical reference files out of Production while retaining current deliverables", () => {
    const files = getProductionFiles({
      order_production_files: [
        { id: "active", url: "r2://order-docs/active.pdf", design_asset_role: "internal_deliverable" },
        { id: "history", url: "r2://order-docs/history.pdf", design_asset_role: "reference" },
      ],
    });

    expect(files.map((file) => file.id)).toEqual(["active"]);
  });

  it("excludes unclassified legacy files from Designer-origin Production but preserves seller-origin legacy files", () => {
    const designerOrder = getProductionFiles({
      created_by: "designer-1",
      designer_id: "designer-1",
      order_production_files: [
        { id: "active", url: "r2://order-docs/active.pdf", design_asset_role: "internal_deliverable" },
        { id: "legacy-null", url: "r2://order-docs/old-mode.pdf", design_asset_role: null },
      ],
    });
    const sellerOrder = getProductionFiles({
      created_by: "seller-1",
      designer_id: "designer-1",
      order_production_files: [
        { id: "seller-legacy", url: "r2://order-docs/seller.pdf", design_asset_role: null },
      ],
    });

    expect(designerOrder.map((file) => file.id)).toEqual(["active"]);
    expect(sellerOrder.map((file) => file.id)).toEqual(["seller-legacy"]);
  });

  it("allows full editing only for the assigned Designer of an unblocked in-Design order, whoever created it", () => {
    const order = { created_by: "designer-1", designer_id: "designer-1", status: "in_Design" };

    expect(canEditDesignerFullOrder(order, "designer-1")).toBe(true);
    // Plan 20261216-ventas-crea-diseno-completa: the designer completes the orders that Sales assigns.
    expect(canEditDesignerFullOrder({ ...order, created_by: "seller-1", seller_id: "seller-1" }, "designer-1")).toBe(true);
    expect(canEditDesignerFullOrder({ ...order, created_by: "seller-1" }, "seller-1")).toBe(false);
    expect(canEditDesignerFullOrder({ ...order, designer_id: "designer-2" }, "designer-1")).toBe(false);
    expect(canEditDesignerFullOrder({ ...order, status: "in_Quote" }, "designer-1")).toBe(false);
    expect(canEditDesignerFullOrder({ ...order, operational_status: "blocked" }, "designer-1")).toBe(false);
  });

  it("uses only the deliverables matching the order's current design modality", () => {
    const order = {
      order_design_type: "INTERNAL_DESING",
      order_production_files: [
        { id: "internal", url: "r2://order-docs/internal.pdf", design_asset_role: DESIGN_ASSET_ROLE.INTERNAL_DELIVERABLE },
        { id: "external", url: "r2://order-docs/external.pdf", design_asset_role: DESIGN_ASSET_ROLE.CLIENT_SOURCE },
        { id: "reference", url: "r2://order-docs/old.pdf", design_asset_role: DESIGN_ASSET_ROLE.REFERENCE },
      ],
    };

    expect(getActiveDesignerFiles(order).map((file) => file.id)).toEqual(["internal"]);
    expect(getActiveDesignerFiles({ ...order, order_design_type: "EXTERNAL_DESING" }).map((file) => file.id)).toEqual(["external"]);
    expect(getActiveDesignerFiles({ ...order, order_production_files: [...order.order_production_files, { id: "unknown", design_asset_role: null }] }).map((file) => file.id)).toEqual(["internal"]);
  });

  it("classifies every production-file insert and validates appended URLs against owned uploaded design assets", () => {
    expect(migration).toMatch(/create\s+or\s+replace\s+function\s+public\.classify_order_production_file_asset_role/i);
    expect(migration).toMatch(/before\s+insert\s+on\s+public\.order_production_files/i);
    expect(migration).toMatch(/where\s+o\.id\s*=\s*new\.order_id\s+for\s+update/i);
    expect(migration).toContain("design_asset_role is distinct from 'reference'");
    expect(migration).toContain("order_file_url contains an unregistered design asset");
    expect(migration).toMatch(/jsonb_array_elements_text\(v_next_urls\)[\s\S]*?f\.category = 'design'[\s\S]*?f\.status = 'uploaded'[\s\S]*?f\.deleted_at is null[\s\S]*?f\.bucket = 'order-docs'[\s\S]*?f\.object_key like/);
  });

  it("uses one column for narrow layouts and explicitly associates every editor field with a control", () => {
    expect(editModalCss).not.toContain(".designer-full-edit-modal {");
    expect(editModalCss).toContain(".designer-full-edit-file");
    expect(editModalCss).toContain(".ps-create-order-modal select[multiple]");
    expect(editModal).toContain("<OrderFormFields");
    expect(sharedFields).toContain("ps-form-grid");
    expect(sharedFields).toContain("ariaLabel=\"Cliente registrado\"");
    expect(sharedFields).toContain("${idPrefix}-order_type");
  });

  it("exposes one dedicated editor entry point in card and table views", () => {
    expect(designerPage).toContain("DesignerEditOrderModal");
    expect(designerPage).toContain("Editar orden");
    expect(designerPage.match(/aria-label="Editar orden"/g)?.length).toBeGreaterThanOrEqual(2);
  });

  it("enforces ownership, editable stage, optimistic concurrency, and mode lock in the database command", () => {
    expect(migration).toContain("designer_update_full_order");
    expect(migration).toContain("v_order.created_by is distinct from v_actor");
    expect(migration).toContain("v_order.designer_id is distinct from v_actor");
    expect(migration).toContain("v_order.updated_at is distinct from p_expected_updated_at");
    expect(migration).toContain("new_status = 'in_Quote'");
    expect(migration).toContain("design_asset_role");
    expect(migration).toContain("client_id");
    expect(migration).toMatch(/revoke all on function public\.designer_update_full_order[\s\S]*?from public, anon/i);
  });

  it("keeps Designer full-order updates free of file metadata gates and preserves omitted history", () => {
    const latestMetadataMigration = readdirSync(resolve("supabase/migrations"))
      .filter((name) => name.endsWith("_production_file_metadata_optional.sql"))
      .sort()
      .at(-1);
    expect(latestMetadataMigration).toBeTruthy();
    const sql = readFileSync(resolve("supabase/migrations", latestMetadataMigration), "utf8");
    const updateStart = sql.indexOf("create or replace function public.designer_update_full_order");
    const updateEnd = sql.indexOf("$$;", updateStart) + 3;
    const update = sql.slice(updateStart, updateEnd);

    expect(update).toContain("v_order.updated_at is distinct from p_expected_updated_at");
    expect(update).toContain("p_changes ? 'material'");
    expect(update).toContain("p_changes ? 'termination_type'");
    expect(update).not.toMatch(/Cada archivo[^\n]*(material|terminaci[oó]n)/i);
    expect(update).not.toMatch(/jsonb_array_length\(coalesce\(v_asset->'material_names'/);
    expect(update).toMatch(/material_names\s*=\s*case[\s\S]*?else material_names end/i);
    expect(update).toMatch(/termination_name\s*=\s*coalesce\(nullif\(trim\(v_asset->>'termination_name'\), ''\), termination_name\)/i);
    expect(sql).toMatch(/grant execute on function public\.designer_update_full_order[\s\S]*?to authenticated/i);
  });

  it("preserves existing materials when new metadata contains only blank names", () => {
    const latestMetadataMigration = readdirSync(resolve("supabase/migrations"))
      .filter((name) => name.endsWith("_production_file_metadata_optional.sql"))
      .sort()
      .at(-1);
    const sql = readFileSync(resolve("supabase/migrations", latestMetadataMigration), "utf8");
    const updateStart = sql.indexOf("create or replace function public.designer_update_full_order");
    const updateEnd = sql.indexOf("$$;", updateStart) + 3;
    const update = sql.slice(updateStart, updateEnd);
    for (const blankMaterials of [[""], ["   "]]) {
      expect(blankMaterials.map((name) => name.trim()).filter(Boolean)).toEqual([]);
    }
    expect((update.match(/public\.normalize_production_material_names\(array_agg\(item\.value\)\)/g) || [])).toHaveLength(2);
    expect((update.match(/where nullif\(btrim\(item\.value\), ''\) is not null/g) || [])).toHaveLength(2);
    expect((update.match(/material_names = case when coalesce\(cardinality\(v_materials\), 0\) > 0 then v_materials else (?:material_names|order_production_files\.material_names) end/gi) || [])).toHaveLength(2);
    expect(update).toMatch(/coalesce\(v_materials, '\{\}'::text\[\]\)/i);
  });

  it("rejects internal-mode asset mutations at the database boundary", () => {
    expect(internalEditGuardMigration).toMatch(/if\s+v_type\s*=\s*'INTERNAL_DESING'[\s\S]*?p_changes\s*\?\|\s*array\['order_file_url',\s*'preview_image',\s*'reference_images'\][\s\S]*?jsonb_array_length\(coalesce\(p_active_file_specs,\s*'\[\]'::jsonb\)\)\s*>\s*0[\s\S]*?jsonb_array_length\(coalesce\(p_new_production_files,\s*'\[\]'::jsonb\)\)\s*>\s*0[\s\S]*?raise exception/i);
    expect(internalEditGuardMigration).toMatch(/set\s+search_path\s*=\s*''/i);
    expect(internalEditGuardMigration).toMatch(/revoke all on function public\.designer_update_full_order[\s\S]*?from public, anon/i);
  });

  it("adds an ordered RPC migration that rejects order-level Material/Terminación without changing file specifications", () => {
    expect(designerFieldGuardName).toBeTruthy();
    expect(Number(designerFieldGuardName?.split("_")[0])).toBeGreaterThan(20261205132917);
    expect(designerFieldGuardMigration).toMatch(/if\s+p_changes\s*\?\s*'material'[\s\S]*?or\s+p_changes\s*\?\s*'termination_type'[\s\S]*?raise exception/i);
    expect(designerFieldGuardMigration.indexOf("p_changes ? 'material'")).toBeLessThan(designerFieldGuardMigration.indexOf("update public.orders set"));
    expect(designerFieldGuardMigration.indexOf("p_changes ? 'material'")).toBeLessThan(designerFieldGuardMigration.indexOf("update public.order_production_files"));
    expect(designerFieldGuardMigration).toMatch(/v_type\s*=\s*'INTERNAL_DESING'[\s\S]*?p_changes\s*\?\|\s*array\['order_file_url',\s*'preview_image',\s*'reference_images'\]/i);
    expect(designerFieldGuardMigration).toContain("material_names");
    expect(designerFieldGuardMigration).toContain("termination_name");
    expect(designerFieldGuardMigration).toMatch(/set\s+search_path\s*=\s*''/i);
    expect(designerFieldGuardMigration).toMatch(/grant execute on function public\.designer_update_full_order[\s\S]*?to authenticated/i);
  });

  it("routes external Designer-origin orders back to Design and preserves Sales-origin routing", () => {
    expect(migration).toContain("return_quote_order_for_correction");
    expect(migration).toContain("v_order.created_by = v_order.designer_id");
    expect(migration).toContain("v_recipient_role := 'designer'");
    expect(migration).toContain("v_target_status := 'in_Design'");
    expect(migration).toContain("v_recipient_role := 'seller'");
    expect(migration).toContain("v_target_status := 'Pending'");
  });
});
describe("Designer delivery date SQL types", () => {
  it("keeps persisted delivery_date CASE and comparison text-typed while validating the date separately", () => {
    expect(designerCaseTypeFixName).toBeTruthy();
    expect(designerCaseTypeFixMigration).toMatch(/v_delivery_date\s+date/i);
    expect(designerCaseTypeFixMigration).toMatch(/delivery_date\s*=\s*case\s+when\s+p_changes\s*\?\s*'delivery_date'\s+then\s+v_delivery_date_text\s+else\s+delivery_date\s+end/i);
    expect(designerCaseTypeFixMigration).toMatch(/v_delivery_date_text\s+is\s+distinct\s+from\s+v_order\.delivery_date/i);
  });
});

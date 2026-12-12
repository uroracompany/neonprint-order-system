import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  resolve("supabase/migrations/20260829155534_designer_required_assets_guard.sql"),
  "utf8",
);
const designerSendMigration = readFileSync(
  resolve("supabase/migrations/20261207112943_designer_file_specs_from_voucher.sql"),
  "utf8",
);
const designerPage = readFileSync(resolve("src/pages/page-designer.jsx"), "utf8");
const migrationsDir = resolve("supabase/migrations");
const migrations = readdirSync(migrationsDir).filter((name) => name.endsWith(".sql")).sort();
const latestFunction = (functionName) => {
  let latest = "";
  for (const file of migrations) {
    const sql = readFileSync(resolve(migrationsDir, file), "utf8");
    const match = sql.match(new RegExp(`create or replace function public\\.${functionName}\\([\\s\\S]*?\\n\\$\\$;`, "gi"));
    if (match?.length) latest = match.at(-1);
  }
  return latest;
};
const latestFunctionMigration = (functionName) => {
  for (const file of [...migrations].reverse()) {
    const sql = readFileSync(resolve(migrationsDir, file), "utf8");
    if (new RegExp(`create or replace function public\\.${functionName}\\(`, "i").test(sql)) return sql;
  }
  return "";
};

describe("designer required assets guard", () => {
  it("keeps preview removal versioned and routed through the durable cleanup outbox", () => {
    expect(migration).toContain("create or replace function public.designer_remove_order_preview(");
    expect(migration).toContain("v_order.updated_at is distinct from p_expected_updated_at");
    expect(migration).toContain("perform public.enqueue_admin_order_asset_deletion(");
    expect(migration).toContain("'order-previews'");
    expect(migration).toContain("event_type, old_status, new_status");
    expect(migration).toContain("designer_preview_removed");
  });

  it("enforces both a manifest-backed design file and a manifest-backed preview before Caja", () => {
    expect(migration).toContain("Falta una orden de trabajo valida. Adjuntala antes de enviar a Caja.");
    expect(migration).toContain("Falta un archivo de diseno valido. Adjuntalo antes de enviar a Caja.");
    expect(migration).toContain("join public.order_production_files pf");
    expect(migration).toContain("join public.order_files f");
  });

  it("keeps the generic writer additive and manifest-backed", () => {
    expect(migration).toContain("create or replace function public.designer_update_order_assets(");
    expect(migration).toContain("Usa el comando de retirada para eliminar un archivo existente.");
    expect(migration).toContain("Usa el comando de retirada para reemplazar la orden de trabajo existente.");
    expect(migration).toContain("Archivo de diseno invalido o no asociado a la orden.");
    expect(migration).toContain("f.category = 'design' and f.status = 'uploaded' and f.deleted_at is null");
    expect(migration).toContain("if jsonb_typeof(v_next_urls) = 'string' then");
    expect(migration).toContain("v_next_urls := (v_next_urls #>> '{}')::jsonb;");
    expect(migration).toContain("revoke all on function public.designer_update_order_assets(uuid, timestamptz, jsonb, jsonb) from public, anon;");
  });

  it("uses the PostgreSQL capture-group replacement for legacy Supabase URLs", () => {
    expect(migration).toContain(String.raw`'\1'`);
    expect(migration).not.toContain(String.raw`'\\1'`);
  });

  it("requires a persisted Voucher and a production file with an assigned area before Caja", () => {
    expect(designerPage).not.toContain("window.confirm(");
    expect(designerPage).toContain("const hasConfiguredDesignerFile = (order) => getActiveDesignerFiles(order).some((file) => Boolean(file.production_area_code));");
    expect(designerPage).toContain("const hasRequiredCashierAssets = (order) => Boolean(getPreviewImage(order)) && hasConfiguredDesignerFile(order);");
    expect(designerPage).toContain("const canSendToQuotation = canEditDesignerAssets && hasPersistedPreview && hasConfiguredFile && !hasChanges;");
    expect(designerPage).toContain("Guarda el Voucher antes de enviar a Caja.");
    expect(designerPage).toContain("Agrega al menos un archivo de producción con área antes de enviar a Caja.");
    expect(designerPage).toContain("disabled={!canSendToQuotation || quotationSending || saving}");
    expect(designerPage).toContain('rpc("designer_remove_order_preview", {');
  });

  it("allows omitted file metadata while preserving assigned Designer, area, lock and version guards", () => {
    const sql = latestFunction("save_order_production_file_specifications");
    expect(sql).toContain("v_actor in (v_order.created_by, v_order.seller_id, v_order.designer_id, v_order.quote_id)");
    expect(sql).toContain("v_order.status in ('in_Production', 'in_Termination', 'in_Completed', 'in_Delivered', 'cancelled')");
    expect(sql).toMatch(/material_names = case[\s\S]*?when coalesce\(cardinality\(v_materials\), 0\) = 0 then material_names/);
    expect(sql).toMatch(/termination_name = case[\s\S]*?when v_termination is null then termination_name/);
    expect(sql).not.toContain("v_allow_missing_specs");
    expect(sql).toContain("production_areas");
    expect(sql).toContain("v_order.updated_at is distinct from p_expected_updated_at");
    expect(sql).toContain("El archivo no pertenece a esta orden.");
    const migrationForFunction = latestFunctionMigration("save_order_production_file_specifications");
    expect(migrationForFunction).toContain("revoke all on function public.save_order_production_file_specifications");
    expect(migrationForFunction).toContain("grant execute on function public.save_order_production_file_specifications");
  });

  it("pins the SECURITY DEFINER specification writer to an empty search path and qualified objects", () => {
    const sql = latestFunction("save_order_production_file_specifications");
    expect(sql).toContain("set search_path = ''");
    expect(sql).toContain("public.normalize_production_material_names");
    expect(sql).toContain("public.refresh_order_file_specification_summary");
    expect(sql).not.toContain("set search_path = public");
  });

  it("requires a non-empty tracking label from the existing or incoming file value", () => {
    const sql = latestFunction("save_order_production_file_specifications");
    expect(sql).toMatch(/nullif\(trim\(coalesce\(v_public_label, v_existing_public_label\)\), ''\) is null/);
    expect(sql).toMatch(/select public_label into v_existing_public_label[\s\S]*?where order_id = p_order_id and url = v_url/);
  });

  it("keeps Caja eligibility guarded by voucher, owned uploaded files, tracking name, and area only", () => {
    const sql = latestFunction("designer_send_order_to_quote");
    expect(sql).toContain("role = 'designer'");
    expect(sql).toContain("v_order.designer_id is distinct from v_actor");
    expect(sql).toContain("v_order.status <> 'in_Design'");
    expect(sql).toContain("preview_image");
    expect(sql).toContain("production_area_code");
    expect(sql).toContain("public_label");
    expect(sql).toContain("order_production_files");
    expect(sql).not.toMatch(/material_names|termination_name/);
    expect(designerSendMigration).toContain("revoke all on function public.designer_send_order_to_quote");
    expect(designerSendMigration).toContain("grant execute on function public.designer_send_order_to_quote");
  });
});

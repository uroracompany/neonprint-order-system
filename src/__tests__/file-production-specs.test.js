import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildProductionCatalogs, buildProductionFileRows, isProductionFileDetailsComplete } from "../utils/production";

describe("production file specifications", () => {
  it("requires a visible label and production area, not materials or termination", () => {
    expect(isProductionFileDetailsComplete({ publicLabel: " Banner principal ", areaCode: " ploteo " })).toBe(true);
    for (const invalidDetails of [
      { publicLabel: " ", areaCode: "ploteo" },
      { publicLabel: "Banner", areaCode: " " },
      { publicLabel: 123, areaCode: "ploteo" },
    ]) {
      expect(isProductionFileDetailsComplete(invalidDetails)).toBe(false);
    }
  });

  it("builds new production rows without requiring unused metadata", () => {
    const [row] = buildProductionFileRows({
      orderId: "order-1",
      urls: ["https://example.com/banner.pdf"],
      files: [{ name: "banner.pdf" }],
      areaCodes: ["ploteo"],
      publicLabels: ["Banner principal"],
      userId: "user-1",
    });

    expect(row).toMatchObject({
      production_area_code: "ploteo",
      material_names: [],
      termination_name: null,
    });
  });

  it("groups catalog options by their production area", () => {
    expect(buildProductionCatalogs(
      [{ name: "Banner", production_area_code: "ploteo" }, { name: "DTF Film", production_area_code: "dtf" }],
      [{ name: "Ojales", production_area_code: "ploteo" }],
    )).toEqual({
      materials: { ploteo: ["Banner"], dtf: ["DTF Film"] },
      terminations: { ploteo: ["Ojales"] },
    });
  });

  it("keeps legacy order summaries until every file has file-level specifications", () => {
    const migration = readFileSync("supabase/migrations/20260830210000_file_materials_and_terminations_by_area.sql", "utf8");

    expect(migration).toContain("v_total <> v_complete");
    expect(migration).toContain("save_order_production_file_specifications");
    expect(migration).toContain("production_terminations");
  });

  it("uses transaction-safe wrappers instead of a follow-up client specification save", () => {
    const atomicMigration = readFileSync("supabase/migrations/20260831021500_atomic_production_file_specifications.sql", "utf8");
    const atomicSources = [
      "src/components/orders/CreateOrderModal.jsx",
      "src/components/orders/EditOrderModal.jsx",
      "src/components/orders/AdminManageFilesModal.jsx",
    ].map((file) => readFileSync(file, "utf8"));
    const designerSource = readFileSync("src/pages/page-designer.jsx", "utf8");

    expect(atomicMigration).toContain("create_seller_order_with_file_specifications");
    expect(atomicMigration).toContain("seller_update_order_with_files_and_specifications");
    expect(atomicMigration).toContain("admin_edit_order_with_file_specifications");
    expect(atomicMigration).toContain("designer_update_order_with_file_specifications");
    expect(atomicMigration).toContain("admin_add_production_file_with_specifications");
    expect(atomicMigration).toContain("save_order_production_file_specifications");
    expect(atomicSources.join("\n")).not.toContain('rpc("save_order_production_file_specifications"');
    // The Designer drawer autosaves each file through its own guarded RPC instead of a follow-up spec save.
    const designerFilesSource = readFileSync("src/components/designer/DesignerOrderFiles.jsx", "utf8");
    expect(designerSource).not.toContain('rpc("save_order_production_file_specifications"');
    expect(designerFilesSource).toContain('rpc("designer_configure_order_file"');
  });

  it("keeps Designer-to-Caja validation on label, preview and active production area", () => {
    const migrationFiles = readdirSync("supabase/migrations").filter((name) => name.endsWith(".sql")).sort();
    const migrationName = migrationFiles.findLast((name) => name.endsWith("_production_file_metadata_optional.sql"));
    expect(migrationName).toBeTruthy();
    const migration = readFileSync(`supabase/migrations/${migrationName}`, "utf8");
    const sendStart = migration.indexOf("create or replace function public.assert_order_ready_for_quote");
    const sendToQuote = migration.slice(sendStart, migration.indexOf("$$;", sendStart) + 3);

    expect(sendToQuote).toContain("pf.public_label");
    expect(sendToQuote).toContain("pf.production_area_code");
    expect(sendToQuote).toContain("preview");
    expect(sendToQuote).not.toMatch(/material_names|termination_name/);
  });
});

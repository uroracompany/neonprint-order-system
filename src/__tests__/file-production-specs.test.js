import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("production file specifications", () => {
  it("keeps legacy order summaries until every file has file-level specifications", () => {
    const migration = readFileSync("supabase/migrations/20260830210000_file_materials_and_terminations_by_area.sql", "utf8");

    expect(migration).toContain("v_total <> v_complete");
    expect(migration).toContain("save_order_production_file_specifications");
    expect(migration).toContain("production_terminations");
  });

  it("uses transaction-safe wrappers instead of a follow-up client specification save", () => {
    const atomicMigration = readFileSync("supabase/migrations/20260831021500_atomic_production_file_specifications.sql", "utf8");
    const designerSource = readFileSync("src/pages/page-designer.jsx", "utf8");

    expect(atomicMigration).toContain("create_seller_order_with_file_specifications");
    expect(atomicMigration).toContain("seller_update_order_with_files_and_specifications");
    expect(atomicMigration).toContain("admin_edit_order_with_file_specifications");
    expect(atomicMigration).toContain("designer_update_order_with_file_specifications");
    expect(atomicMigration).toContain("admin_add_production_file_with_specifications");
    expect(atomicMigration).toContain("save_order_production_file_specifications");
    // The Designer drawer autosaves each file through its own guarded RPC instead of a follow-up spec save.
    const designerFilesSource = readFileSync("src/services/designerFilesService.js", "utf8");
    expect(designerSource).not.toContain('rpc("save_order_production_file_specifications"');
    expect(designerFilesSource).toContain('call("designer_configure_order_file"');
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

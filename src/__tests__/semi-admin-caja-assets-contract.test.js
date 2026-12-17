import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path) => readFileSync(resolve(path), "utf8");
const migrations = readdirSync("supabase/migrations").filter((name) => name.endsWith(".sql")).sort();
const latestMetadataMigrationName = migrations.findLast((name) => name.endsWith("_production_file_metadata_optional.sql"));
const metadataMigration = latestMetadataMigrationName
  ? read(`supabase/migrations/${latestMetadataMigrationName}`)
  : "";
const migration = read("supabase/migrations/20260905171422_fix_semi_admin_caja_assets.sql");
const workbench = read("src/pages/pages-seller.jsx");
const panel = read("src/components/orders/SemiAdminOperationalPanel.jsx");

describe("Semi-Admin Caja and asset authority contract", () => {
  it("deduplicates repeated production-file URLs during external creation", () => {
    const creation = migration.slice(
      migration.indexOf("create or replace function public.semi_admin_create_order_with_client"),
      migration.indexOf("-- Design remains attributable")
    );

    expect(creation).toContain("on conflict (order_id, url) do update set");
    expect(creation).toContain("material_names = excluded.material_names");
    expect(creation).toContain("termination_name = excluded.termination_name");
    expect(creation).toContain("v_order_id, trim(v_file->>'url')");
  });

  it("keeps Semi-Admin production file creation without unused per-file specifications", () => {
    const creationStart = metadataMigration.indexOf("create or replace function public.semi_admin_create_order_with_client");
    const creation = metadataMigration.slice(creationStart, metadataMigration.indexOf("$$;", creationStart) + 3);

    expect(latestMetadataMigrationName).toBeTruthy();
    expect(creation).toContain("create or replace function public.semi_admin_create_order_with_client");
    expect(creation).toContain("production_area_code");
    expect(creation).not.toMatch(/v_termination is null or coalesce\(cardinality\(v_materials\), 0\) = 0/i);
    expect(creation).toMatch(/material_names\s*=\s*case when coalesce\(cardinality\(excluded\.material_names\), 0\) > 0 then excluded\.material_names else order_production_files\.material_names end/i);
    expect(creation).toMatch(/termination_name\s*=\s*coalesce\(nullif\(btrim\(excluded\.termination_name\), ''\), order_production_files\.termination_name\)/i);
    expect(creation).toContain("on conflict (order_id, url) do update set");
  });

  it("enforces the Design asset lock inside the responsibility RPC", () => {
    const assignment = migration.slice(migration.indexOf("create or replace function public.semi_admin_assign_stage_responsibility"));

    expect(assignment).toContain("p_stage = 'design'");
    expect(assignment).toContain("file.category in ('design', 'preview', 'reference')");
    expect(assignment).toContain("from public.order_production_files file");
    expect(assignment).toContain("No se puede reasignar Diseño mientras la orden tenga archivos u Orden de Trabajo");
    expect(assignment).toContain("for update");
  });

  it("routes Semi-Admin modal selections through the audited commands", () => {
    expect(workbench).toContain("<SemiAdminOperationalPanel");
    expect(workbench).toContain("onAction={handleSemiAdminPanelAction}");
    // Stage responsibility from the panel goes through the takeover-reason check (owner decision D5).
    expect(workbench).toContain('action === "stage_responsibility"\n      ? requestSemiAdminStageResponsibility(selectedOrder, payload.stage, payload.assignee_id)\n      : handleSemiAdminOperation(action, payload)');
    expect(workbench).toContain("onOpenQuoteAssignment={() => setSemiAdminQuoteAssignment(selectedOrder)}");
    expect(workbench).toContain("onOpenDesignReassignment={() => setSemiAdminDesignReassignment(selectedOrder)}");
    expect(workbench).toContain("onOpenQuoteResponsibilityReassignment={() => setSemiAdminQuoteResponsibilityReassignment(selectedOrder)}");
    expect(panel).toContain('hasAction("send_design_to_quote") && canContinueToQuote');
    expect(panel).toContain('hasAction("stage_responsibility")');
    expect(workbench).toContain('handleSemiAdminOperation("send_design_to_quote", { quote_id: quoteId }, semiAdminQuoteAssignment)');
    expect(workbench).toContain('requestSemiAdminStageResponsibility(semiAdminDesignReassignment, "design", designerId)');
    expect(workbench).toContain('requestSemiAdminStageResponsibility(semiAdminQuoteResponsibilityReassignment, "quote", quoteId)');
    expect(workbench).toContain("onConfirm={handleConfirmSemiAdminQuoteAssignment}");
    expect(workbench).toContain("onConfirm={handleConfirmSemiAdminDesignReassignment}");
    expect(workbench).toContain("onConfirm={handleConfirmSemiAdminQuoteResponsibilityReassignment}");
    expect(workbench).toContain('defaultUserId={semiAdminDesignReassignment?.designer_id || ""}');
    expect(workbench).toContain('defaultUserId={semiAdminQuoteResponsibilityReassignment?.quote_id || ""}');
    expect(workbench).toContain('title="Enviar a Caja"');
  });
});

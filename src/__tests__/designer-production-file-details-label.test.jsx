import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const designerSource = readFileSync("src/pages/page-designer.jsx", "utf8");

describe("designer production file detail action labels", () => {
  it("shows the tracking label and production area of every file inline instead of a details modal", () => {
    const files = readFileSync("src/components/designer/DesignerOrderFiles.jsx", "utf8");
    expect(files).toContain("Nombre de referencia");
    expect(files).toContain("Área de producción");
    expect(files).toContain("Responsable asignado");
    expect(designerSource).toContain("<DesignerOrderFiles");
    expect(designerSource).not.toContain("<ProductionFileDetailsModal");
  });

  it("evaluates saved label and area from the production-file row and merges the physical file name", () => {
    expect(designerSource).toContain("if (configuredReference) existing.referenceName = configuredReference;");
    expect(designerSource).toContain("const physicalFileName = sourceFile?.filename || sourceFile?.original_filename;");
    expect(designerSource).toContain("if (physicalFileName) existing.name = physicalFileName;");
    expect(designerSource).toContain("productionFile.public_label");
    expect(designerSource).toContain("productionFile.production_area_code");
  });

  it("limits Designer file completeness to tracking label, active production area and assigned responsible", () => {
    const completeness = designerSource.match(/const hasConfiguredDesignerFile = \([\s\S]*?\n};/)[0];
    expect(completeness).toContain("public_label");
    expect(completeness).toContain("production_area_code");
    expect(completeness).toContain("assigned_to");
    expect(completeness).not.toMatch(/material_names|termination_name/);
  });

  it("omits unused fields when Designer saves label and area so the RPC preserves history", () => {
    const files = readFileSync("src/components/designer/DesignerOrderFiles.jsx", "utf8");
    expect(files).toContain("p_public_label: value.name.trim() || null");
    expect(files).toContain("p_area_code: value.area || null");
    expect(files).not.toContain("material_names");
    expect(files).not.toContain("termination_name");
  });

  it("keeps Designer-to-Caja and Production eligibility at tracking label and area", () => {
    const cajaEligibility = designerSource.match(/const canDesignerSendInternalOrderToQuote = \([\s\S]*?\n};/)[0];
    const productionEligibility = designerSource.match(/const canDesignerRouteInternalOrderToProduction = \([\s\S]*?\n};/)[0];
    expect(cajaEligibility).toContain("production_area_code");
    expect(cajaEligibility).toContain("public_label");
    expect(cajaEligibility).not.toMatch(/material_names|termination_name/);
    expect(productionEligibility).toContain("production_area_code");
    expect(productionEligibility).not.toMatch(/material_names|termination_name/);
  });
});

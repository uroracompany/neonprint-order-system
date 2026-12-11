import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const designerSource = readFileSync("src/pages/page-designer.jsx", "utf8");

describe("designer production file detail action labels", () => {
  it("evaluates pending file label and area and keeps the existing details modal action", () => {
    expect(designerSource).toContain('fileDetailsTarget?.type === "pending"');
    expect(designerSource).toContain("publicLabel: pendingFileLabels[fileDetailsTarget.index] || \"\"");
    expect(designerSource).toContain("areaCode: pendingFileAreas[fileDetailsTarget.index] || \"\"");
    expect(designerSource).toContain('const actionLabel = isComplete ? "Editar" : "Detalles";');
    expect(designerSource).toContain('setFileDetailsTarget({ type: "pending", index: i, file })');
    expect(designerSource).toContain("ariaLabel: actionName");
    expect(designerSource).toContain("referenceName={pendingFileLabels[i]}");
    expect(designerSource).toContain("name={file.name}");
  });

  it("evaluates saved label and area and retains the saved-file details callback", () => {
    expect(designerSource).toContain("fileDetailsTarget?.file?.productionFile");
    expect(designerSource).toContain("publicLabel: fileDetailsTarget.file.productionFile.public_label || \"\"");
    expect(designerSource).toContain("areaCode: fileDetailsTarget.file.productionFile.production_area_code || \"\"");
    expect(designerSource).toContain('setFileDetailsTarget({ type: "saved", file })');
    expect(designerSource.match(/const isComplete = Boolean\(/g)).toHaveLength(2);
    expect(designerSource.match(/const actionLabel = isComplete \? "Editar" : "Detalles";/g)).toHaveLength(2);
    expect(designerSource).toContain("referenceName={file.productionFile?.public_label || file.referenceName}");
    expect(designerSource).toContain("if (configuredReference) existing.referenceName = configuredReference;");
    expect(designerSource).toContain("const physicalFileName = sourceFile?.filename || sourceFile?.original_filename;");
    expect(designerSource).toContain("if (physicalFileName) existing.name = physicalFileName;");
    expect(designerSource).toContain("const productionFilesByUrl = new Map(");
    expect(designerSource).toContain("productionFilesByUrl.get(file.url)");
    expect(designerSource).toContain("getOrderFiles(order).forEach((url) => addFile(url, getFileNameFromUrl(url)))");
  });

  it("limits Designer file completeness to tracking label and active production area", () => {
    expect(designerSource).toContain("designerMode");
    expect(designerSource).toContain("Boolean(file.productionFile?.public_label?.trim())");
    expect(designerSource).toContain("Boolean(file.productionFile?.production_area_code)");
    expect(designerSource).not.toContain("file.productionFile?.material_names?.some");
    expect(designerSource).not.toContain("Boolean(file.productionFile?.termination_name?.trim())");
    expect(designerSource).toContain("Boolean(pendingFileLabels[index]?.trim())");
    expect(designerSource).not.toContain("pendingFileMaterials[index]?.length > 0");
    expect(designerSource).not.toContain("pendingFileTerminations[index]?.trim()");
    expect(designerSource).toContain("<ProductionFileDetailsModal");
    expect(designerSource).toMatch(/<ProductionFileDetailsModal[\s\S]*?designerMode/);
  });

  it("omits unused fields when Designer saves label and area so the RPC preserves history", () => {
    expect(designerSource).toContain("public_label: details.publicLabel");
    expect(designerSource).toContain("production_area_code: details.areaCode");
    expect(designerSource).not.toContain("material_names: details.materialNames");
    expect(designerSource).not.toContain("termination_name: details.terminationName");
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

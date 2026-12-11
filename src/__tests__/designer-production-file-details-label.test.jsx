import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const designerSource = readFileSync("src/pages/page-designer.jsx", "utf8");

describe("designer production file detail action labels", () => {
  it("retains editing specifications for existing files without reassigning their area", () => {
    const panel = readFileSync("src/components/designer/DesignerOrderFiles.jsx", "utf8");
    expect(panel).toContain('title: "Detalles de producción"');
    expect(designerSource).toContain('onDetails={canEditDesignerAssets ? setFileDetailsTarget : undefined}');
    expect(designerSource).toContain('lockArea');
    expect(designerSource).toContain('rpc("save_order_production_file_specifications", {');
    expect(designerSource).toContain('production_area_code: file.production_area_code');
  });
});
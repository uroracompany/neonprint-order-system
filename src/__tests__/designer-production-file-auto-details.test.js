import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const source = readFileSync(resolve("src/pages/page-designer.jsx"), "utf8");
const panel = readFileSync(resolve("src/components/designer/DesignerOrderFiles.jsx"), "utf8");

describe("Designer production-file selection contract", () => {
  it("attaches a completed upload before offering production details", () => {
    expect(panel).toContain('onFilesAccepted={(selected)');
    expect(panel.indexOf('await uploadOrderAsset')).toBeLessThan(panel.indexOf('supabase.rpc("designer_mutate_order_file"'));
    expect(panel).toContain('p_order_file_id: orderFileId');
  });

  it("routes voucher selection through its own auto-save", () => {
    expect(source).toContain("void saveVoucher(file)");
    expect(source).toContain("p_changes: { preview_image: url }");
  });
});
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const source = readFileSync(resolve("src/pages/page-designer.jsx"), "utf8");
const panel = readFileSync(resolve("src/components/designer/DesignerOrderFiles.jsx"), "utf8");

describe("Designer production-file selection contract", () => {
  it("attaches a completed upload before registering the file", () => {
    expect(panel).toContain("onFilesAccepted={addFiles}");
    expect(panel.indexOf("await uploadOrderAsset")).toBeLessThan(panel.indexOf('await rpc("designer_mutate_order_file"'));
    expect(panel).toContain("p_order_file_id: uploaded.fileId");
  });

  it("routes voucher changes through the order edit modal instead of the files tab", () => {
    const editModal = readFileSync(resolve("src/components/orders/DesignerEditOrderModal.jsx"), "utf8");
    expect(source).toContain("onClick={() => onEditOrder(order)}");
    expect(editModal).toContain("p_changes: changes");
    expect(panel).not.toContain("preview_image");
  });
});
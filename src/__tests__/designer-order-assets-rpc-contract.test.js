import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";

const page = fs.readFileSync(
  path.resolve(process.cwd(), "src/pages/page-designer.jsx"),
  "utf8",
);

describe("designer order asset command contract", () => {
  it("loads and sends the current optimistic-lock version required by the RPC", () => {
    expect(page).toMatch(/const DESIGNER_ORDER_SELECT = \[[\s\S]*?"updated_at"/);
    // Voucher/order edits now go through DesignerEditOrderModal, which sends the loaded version.
    const editModal = fs.readFileSync(path.resolve(process.cwd(), "src/components/orders/DesignerEditOrderModal.jsx"), "utf8");
    expect(editModal).toContain("p_expected_updated_at: order.updated_at");
    expect(editModal).toContain("p_changes: changes");
  });
});

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const sellerPage = readFileSync(
  resolve("src/pages/pages-seller.jsx"),
  "utf8",
);

describe("seller edit order contract", () => {
  it("routes every seller edit control to the window that only sends what changed", () => {
    // Cards and rows name the action; the page runs it. The list already brings every field of that window.
    expect(sellerPage).toContain("edit: setOrderToEdit,");
    expect(sellerPage).toContain('runSellerOrderAction("update", { order_id: order.id, expected_updated_at: order.updated_at, changes })');
  });

  it("opens the full editor, which rewrites the whole order, only with the detail loaded", () => {
    expect(sellerPage.match(/setEditingOrder\(selectedOrder\)/g)).toHaveLength(2);
    expect(sellerPage).not.toContain("setEditingOrder(order)");
  });
});

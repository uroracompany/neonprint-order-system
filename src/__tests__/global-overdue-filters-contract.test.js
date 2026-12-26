import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { describe, expect, it } from "vitest";

const readProjectFile = (relativePath) => fs.readFileSync(path.resolve(process.cwd(), relativePath), "utf8");

describe("global overdue order filters contract", () => {
  it("keeps overdue as a predicate and removes the shared priority sorter", () => {
    const deadlineHelper = readProjectFile("src/utils/orderDeadline.js");

    expect(deadlineHelper).toContain("export const isOrderOverdue");
    expect(deadlineHelper).not.toContain("sortOrdersByDeadlinePriority");
  });

  it("sends Sales overdue filtering to the authenticated server list and resets it with the toolbar", () => {
    // What each option sends and how it is removed is tested in seller-orders-screen.test.jsx.
    const sellerPage = readProjectFile("src/pages/pages-seller.jsx");
    const sellerOrders = readProjectFile("src/components/seller/SellerOrders.jsx");

    expect(sellerOrders).toContain('{ value: "overdue", label: "Atrasadas" }');
    expect(sellerPage).toContain("delivery: filters.delivery,");
    expect(sellerPage).toContain("changeFilters(SELLER_FILTER_DEFAULTS);");
  });

  it("filters Sales overdue rows before exact count, created-at ordering, and range", () => {
    const handler = readProjectFile("server/seller-order-actions-handler.js");

    expect(handler).toContain("timeZone: BUSINESS_TIME_ZONE");
    expect(handler).not.toContain("America/Asuncion");
    expect(handler).toContain('payload.overdue === true ? "overdue"');
    expect(handler).toContain('.lt("delivery_date", getBusinessDateKey(payload.now))');
    expect(handler).toContain('.not("delivery_date", "is", null)');
    expect(handler).toContain('.neq("status", ORDER_STATUS.IN_DELIVERED)');
    expect(handler).toContain('.neq("status", ORDER_STATUS.CANCELLED)');
    expect(handler.indexOf("applySellerListFilters")).toBeLessThan(handler.indexOf('.order("created_at", { ascending: false })'));
  });
});

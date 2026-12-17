import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const sellerPage = readFileSync(resolve("src/pages/pages-seller.jsx"), "utf8");
const sellerStyles = readFileSync(resolve("src/css-components/page-seller.css"), "utf8");

describe("Sales order loading skeletons", () => {
  it("uses fifteen skeleton rows for the main table (the recent-orders panel was removed in stage 1B)", () => {
    expect(sellerPage).not.toContain("<OrderTableSkeletonRows columns={4} rows={5} />");
    expect(sellerPage).toContain("<OrderTableSkeletonRows columns={7} rows={SELLER_ORDER_PAGE_SIZE} />");
    expect(sellerPage).toContain("const SELLER_ORDER_PAGE_SIZE = 15;");
  });

  it("renders ten accessible skeleton cards in card mode", () => {
    // Stage 1B: cards use the shared workbench skeleton (accessible status + aria-busy region).
    expect(sellerPage).toContain("<WorkbenchOrderCardsSkeleton count={SELLER_CARD_PAGE_SIZE} />");
    expect(sellerPage).toContain("const SELLER_CARD_PAGE_SIZE = 10;");
    expect(sellerPage).toContain("role=\"status\" aria-live=\"polite\">Cargando órdenes...");
    expect(sellerPage.match(/aria-busy=\{loading\}/g)).toHaveLength(1);
    expect(readFileSync(resolve("src/components/workbench/WorkbenchPrimitives.jsx"), "utf8")).toContain('aria-busy="true" aria-label="Cargando órdenes"');
  });

  it("keeps existing error and empty branches after the loading branches", () => {
    expect(sellerPage).toContain(") : ordersError ? (");
    expect(sellerPage).toContain("{orders.length === 0 && (");
    expect(sellerPage).toContain(") : orders.length === 0 ? (");
    expect(sellerPage).not.toContain("Cargando Ordenes...");
  });

  it("styles skeleton shimmer locally and respects reduced-motion preferences", () => {
    expect(sellerStyles).toContain(".ps-orders-skeleton-row td");
    expect(sellerStyles).toContain("@keyframes ps-orders-skeleton-shimmer");
    expect(sellerStyles).toContain("@media (prefers-reduced-motion: reduce)");
  });
});

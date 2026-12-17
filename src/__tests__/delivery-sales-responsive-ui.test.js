import { describe, expect, it } from "vitest";
import { readProjectFile } from "../test-utils/read-project-file.js";

describe("Delivery and Sales responsive UI contracts", () => {
  const deliveryCss = readProjectFile("src/css-components/page-delivery.css");
  const sellerCss = readProjectFile("src/css-components/page-seller.css");
  const sellerPage = readProjectFile("src/pages/pages-seller.jsx");

  it("keeps Delivery content, navigation, and long file names contained on narrow screens", () => {
    expect(deliveryCss).toContain(".pd-rework-file-toggle > span");
    expect(deliveryCss).toContain("flex: 1 1 auto;");
    expect(deliveryCss).toContain("max-height: min(92dvh, 860px)");
    expect(deliveryCss).toContain("padding-bottom: max(8px, env(safe-area-inset-bottom))");
    expect(deliveryCss).toContain(".pd-header-left > .pd-icon-btn");
    expect(deliveryCss).toContain("display: none;");
    expect(deliveryCss).toContain("@media (max-width: 360px)");
  });

  it("keeps Sales actions labelled while their mobile representation is compact", () => {
    // Stage 1B: Sales uses the Designer's workbench top bar ("Recargar", "Nueva orden") plus its own labelled buttons.
    const topbar = readProjectFile("src/components/workbench/WorkbenchTopbar.jsx");
    expect(topbar).toContain('aria-label="Recargar"');
    expect(topbar).toContain('aria-label="Nueva orden"');
    expect(sellerPage).toContain('aria-label="Agregar cliente"');
    expect(sellerPage).not.toContain("<span>Mi perfil</span>");
  });

  it("contains the dense Sales table and workbench instead of overflowing the viewport", () => {
    expect(sellerCss).toContain(".ps-table-wrap {");
    expect(sellerCss).toContain("overscroll-behavior-inline: contain;");
    expect(sellerCss).toContain(".ps-table {\n  min-width: 760px;");
  });

  it("preserves existing operational handlers and shared status badges", () => {
    const deliveryPage = readProjectFile("src/pages/page-delivery.jsx");
    expect(deliveryPage).toContain('rpc("delivery_mark_order_delivered"');
    expect(deliveryPage).toContain('rpc("delivery_return_completed_files_to_production"');
    expect(sellerPage).toContain('<StatusBadge status={o.status} order={o} labelOverride={isSemiAdmin && o.status === ORDER_STATUS.IN_COMPLETED ? "Lista para entregar" : undefined} />');
    expect(sellerPage).toContain("<StatusBadge status={o.payment_status} type=\"payment\" />");
  });

  it("stacks Delivery identity above badges when an alert makes the card header too dense", () => {
    expect(deliveryCss).toContain("@container (max-width: 380px) {");
    expect(deliveryCss).toContain(".dlv-root .pd-order-card-header:has(.pd-new-order-badge)");
    expect(deliveryCss).toContain(".dlv-root .pd-order-card-header:has(.pd-returned-production-badge)");
  });

  it("aligns Delivery card badges to the same top edge", () => {
    expect(deliveryCss).toMatch(/\.dlv-root \.pd-order-card-badges \{\s*align-items: flex-start;/);
  });
});

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const page = readFileSync(resolve("src/pages/page-designer.jsx"), "utf8");
const styles = readFileSync(resolve("src/css-components/page-designer.css"), "utf8");
const reviewDrawer = readFileSync(resolve("src/components/designer/DesignerAssetReviewDrawer.jsx"), "utf8");
const orderFiles = readFileSync(resolve("src/components/designer/DesignerOrderFiles.jsx"), "utf8");

describe("Designer workbench drawer UX", () => {
  it("opens order details in a right-side dialog while keeping the order list mounted", () => {
    expect(page).toContain('designer-order-detail-drawer${drawerClosing ? " is-closing" : ""}');
    expect(page).toContain("selectedOrder && (");
    expect(styles).toMatch(/\.ps-modal-overlay\.designer-order-detail-drawer-overlay\s*\{[^}]*justify-content:\s*flex-end/s);
    expect(styles).toMatch(/\.ps-modal\.designer-order-detail-drawer\s*\{[^}]*height:\s*100dvh/s);
  });

  it("keeps the asset viewer above any screen\u0027s detail drawer regardless of stylesheet load order", () => {
    const viewerCss = readFileSync(resolve("src/components/designer/DesignerAssetReviewDrawer.css"), "utf8");
    const overlay = viewerCss.match(/\.ps-modal-overlay\.designer-asset-review-drawer-overlay\s*\{([^}]*)\}/)?.[1] || "";
    const quoteDetailOverlayZ = Number(readFileSync(resolve("src/css-components/page-quote.css"), "utf8")
      .match(/\.pq-overlay\s*\{[^}]*z-index:\s*(\d+)/s)?.[1]);

    // A single-class selector would lose to .ps-modal-overlay (page-seller.css) wherever that sheet loads later.
    expect(overlay).not.toBe("");
    expect(Number(overlay.match(/z-index:\s*(\d+)/)?.[1])).toBeGreaterThan(quoteDetailOverlayZ);
  });

  it("does not depend on page-seller.css: the viewer overlay is fixed and owns its modal chrome", () => {
    // Production never loads page-seller.css, which is where .ps-modal-overlay gets position: fixed. Without these rules
    // the viewer was laid out at the end of <body> and never showed over the Production detail.
    const viewerCss = readFileSync(resolve("src/components/designer/DesignerAssetReviewDrawer.css"), "utf8");
    const overlay = viewerCss.match(/\.ps-modal-overlay\.designer-asset-review-drawer-overlay\s*\{([^}]*)\}/)?.[1] || "";
    const productionCss = readFileSync(resolve("src/css-components/page-production.css"), "utf8");
    const productionZ = Number(productionCss.match(/\.ps-modal-overlay\.production-order-detail-overlay\s*\{[^}]*z-index:\s*(\d+)/s)?.[1]);

    expect(overlay).toMatch(/position:\s*fixed/);
    expect(overlay).toMatch(/inset:\s*0/);
    expect(overlay).toMatch(/display:\s*flex/);
    expect(Number(overlay.match(/z-index:\s*(\d+)/)?.[1])).toBeGreaterThan(productionZ);
    expect(viewerCss).toMatch(/\.designer-asset-review-drawer \.ps-modal-header\s*\{[^}]*display:\s*flex/s);
    expect(viewerCss).toMatch(/\.designer-asset-review-drawer \.ps-modal-close\s*\{/);
  });

  it("provides an in-app asset review drawer for saved design assets", () => {
    expect(page).toContain("DesignerAssetReviewDrawer");
    expect(page).toContain("<DesignerOrderFiles");
    expect(orderFiles).toContain("onReview?.({ url: file.url, name: file.name, centered: true })");
    expect(orderFiles).toContain("aria-label={`Ver ${file.name}`}");
    expect(reviewDrawer).toContain("designer-asset-review-drawer");
    expect(reviewDrawer).toContain("useSecureFileUrl(managed && !preResolvedUrl ? asset?.url : null, { download: false, variant })");
    expect(reviewDrawer).toContain('kind === "unsupported" || fallbackToOriginal ? "original" : "preview"');
  });

  it("keeps category semantics and clears secondary filters only on explicit request", () => {
    expect(page).toContain('(filterArchive === "active" && !order.is_archived_designer)');
    expect(page).toContain("clearDesignerFilters");
    expect(page).toContain('setFilterArchive("all");');
  });

  it("memoizes order filtering and does not navigate to the unrendered notifications tab", () => {
    expect(page).toMatch(/const filteredOrders = useMemo\(/);
    expect(page).not.toContain('onViewAll={() => setActiveTab("notifications")}');
    expect(page).not.toContain('setActiveTab("notifications")');
  });

  it("keeps eligible card actions visible and right-aligned while table actions stay in a disclosure", () => {
    expect(page.match(/<details className="ps-order-action-menu"/g)).toHaveLength(1);
    expect(page).toContain("Más acciones para la orden");

    const cardStart = page.indexOf("initialOrdersPending ? <DesignerOrderCardsSkeleton count={DESIGNER_CARD_PAGE_SIZE} />");
    const cardActions = page.slice(cardStart, page.indexOf("<Pagination currentPage", cardStart));
    expect(cardActions).toContain("<WorkbenchCardActions");
    // ADR 0008 stage 4: the footer is the base WorkbenchCard's (Diseño adds no footer class).
    expect(readFileSync(resolve("src/components/workbench/WorkbenchCard.jsx"), "utf8")).toContain('<div className={actionsClassName ? `ps-order-card-actions ${actionsClassName}` : "ps-order-card-actions"}>');
    expect(cardActions).not.toContain('<details className="ps-order-action-menu"');
    expect(cardActions).toContain("canDesignerSendInternalOrderToQuote(order, user?.id)");
    expect(cardActions).toContain("canDesignerRouteInternalOrderToProduction(order, user?.id)");
    expect(cardActions).toContain("canDesignerReturnInternalOrderToSales(order, user?.id)");
    expect(cardActions).toContain("_canArchiveDesignerOrder(order)");
    expect(cardActions).toContain('aria-label="Archivos"');
    expect(cardActions).toContain('aria-label="Enviar a Caja"');
    expect(cardActions).toContain('aria-label="Archivar orden"');
    expect(cardActions).toContain('aria-label="Editar orden"');
    expect(cardActions).toContain('aria-label="Enviar a producción"');
    expect(cardActions).toContain('aria-label="Devolver a Ventas"');
    expect(styles).toMatch(/\.ps-order-card-actions\s*\{[^}]*justify-content:\s*space-between/s);
    expect(styles).toMatch(/\.ps-order-card-action-buttons\s*\{[^}]*margin-left:\s*auto/s);
    expect(styles).toMatch(/\.ps-order-card-action-buttons\s+\.ps-order-action-menu__tracking\s*\{[^}]*gap:\s*0;[^}]*padding:\s*0;/s);
  });

});

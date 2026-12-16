import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const page = readFileSync("src/pages/page-delivery.jsx", "utf8");
const styles = readFileSync("src/css-components/page-delivery.css", "utf8");
const productionStyles = readFileSync("src/css-components/page-production.css", "utf8");

describe("Delivery card layout parity with Production", () => {
  it("renders the card list and pagination below the heading and filter surface", () => {
    const workbenchStart = page.indexOf('className="dlv-workbench"');
    const ordersRegionStart = page.indexOf('className="dlv-orders-container"');
    const workbench = page.slice(workbenchStart, ordersRegionStart);
    const ordersRegion = page.slice(ordersRegionStart, page.indexOf("</main>", ordersRegionStart));

    expect(workbenchStart).toBeGreaterThanOrEqual(0);
    expect(ordersRegionStart).toBeGreaterThan(workbenchStart);
    expect(workbench).toContain("</section>");
    expect(workbench).not.toContain("renderOrderList(");
    expect(ordersRegion).toContain("renderOrderList(");
    expect(ordersRegion).toContain("<Pagination currentPage={safePage}");
  });

  it("uses a transparent card region and Production card hierarchy", () => {
    const ordersContainerStyles = styles.match(/\.dlv-orders-container\s*\{([^}]*)\}/s)?.[1] || "";
    expect(ordersContainerStyles).toMatch(/background:\s*transparent;/);
    expect(ordersContainerStyles).toMatch(/border:\s*0;/);
    expect(ordersContainerStyles).toMatch(/box-shadow:\s*none;/);
    expect(page).toContain('className={`pd-order-card pp-order-card dlv-order-card');
    expect(page).toContain('className="pp-order-card-fields dlv-order-card-fields"');
    expect(page).toContain('className="pp-order-card-field-content"');
    expect(page).toContain('className="pd-order-card-footer pp-order-card-footer"');
    expect(page).toContain("{getSellerName(order, sellerDirectory)}");
    expect(page).not.toContain("{order.description || \"Sin descripción\"}");
    expect(page).toContain("Entrega bloqueada por pago pendiente");
  });

  it("uses the Production primary color for delivery while preserving disabled gating and secondary actions", () => {
    expect(page).toContain('className="pd-card-main-btn pp-order-card-view dlv-order-card-primary"');
    expect(page).toContain('import "../css-components/page-production.css";');
    expect(productionStyles).toMatch(/\.pp-order-card-view\s*\{[^}]*background:\s*#091127;[^}]*color:\s*#ffffff;/s);
    expect(page).toContain("disabled={!canDeliver}");
    expect(page).toContain('title={deliverBlocked ? PAYMENT_DELIVERY_BLOCKED_MESSAGE : waitingForTermination ? TERMINATION_DELIVERY_WAIT_MESSAGE : "Registrar entrega"}');
    // F3-07: an order back in finishing says so instead of showing a dead "Registrar entrega".
    expect(page).toMatch(/const waitingForTermination = !order\.is_archived_delivery\s*&& isOrderStatus\(order\.status, ORDER_STATUS\.IN_TERMINATION\);/);
    expect(page).toContain('waitingForTermination ? "En terminación" : "Registrar entrega"');
    expect(page).toContain('className="table-action-btn view"');
    expect(page).toContain('className="table-action-btn archive"');
    expect(page).toContain('aria-label="Archivar orden"');
  });

  it("keeps disabled delivery styling on hover despite Production hover styles", () => {
    const disabledHoverStyles = styles.match(
      /\.dlv-root\s+\.pd-card-main-btn\.dlv-order-card-primary:disabled:hover\s*\{([^}]*)\}/s
    )?.[1] || "";

    expect(disabledHoverStyles).toMatch(/background:\s*#f1f5f9;/);
    expect(disabledHoverStyles).toMatch(/border-color:\s*var\(--pd-border\);/);
    expect(disabledHoverStyles).toMatch(/color:\s*var\(--pd-text-muted\);/);
    expect(disabledHoverStyles).toMatch(/box-shadow:\s*none;/);
    expect(disabledHoverStyles).toMatch(/transform:\s*none;/);
  });

  it("pins enabled delivery action colors across stylesheet load order", () => {
    const enabledStyles = styles.match(
      /\.dlv-root\s+\.pd-card-main-btn\.dlv-order-card-primary:not\(:disabled\)\s*\{([^}]*)\}/s
    )?.[1] || "";
    const enabledHoverStyles = styles.match(
      /\.dlv-root\s+\.pd-card-main-btn\.dlv-order-card-primary:hover:not\(:disabled\)\s*\{([^}]*)\}/s
    )?.[1] || "";

    expect(enabledStyles).toMatch(/background:\s*#091127;/);
    expect(enabledStyles).toMatch(/border-color:\s*#091127;/);
    expect(enabledStyles).toMatch(/color:\s*#ffffff;/);
    expect(enabledHoverStyles).toMatch(/background:\s*#1a3060;/);
    expect(enabledHoverStyles).toMatch(/border-color:\s*#1a3060;/);
  });

  it("preserves disabled delivery colors even when the base primary style is present", () => {
    const disabledStyles = styles.match(
      /\.dlv-root\s+\.pd-card-main-btn\.dlv-order-card-primary:disabled\s*\{([^}]*)\}/s
    )?.[1] || "";

    expect(disabledStyles).toMatch(/background:\s*#f1f5f9;/);
    expect(disabledStyles).toMatch(/border-color:\s*var\(--pd-border\);/);
    expect(disabledStyles).toMatch(/color:\s*var\(--pd-text-muted\);/);
    expect(disabledStyles).toMatch(/box-shadow:\s*none;/);
    expect(disabledStyles).toMatch(/transform:\s*none;/);
  });

  it("matches Production card sizing on desktop and mobile without fixed heights", () => {
    expect(styles).toMatch(/\.dlv-orders-container \.pd-orders-grid,\s*\.dlv-orders-container \.pd-skeleton-grid\s*\{[^}]*grid-template-columns:\s*repeat\(auto-fill,\s*minmax\(280px,\s*340px\)\);[^}]*gap:\s*20px/s);
    expect(styles).toMatch(/\.dlv-orders-container \.pd-orders-grid \.pd-order-card,\s*\.dlv-orders-container \.pd-skeleton-grid \.pd-skeleton-card\s*\{[^}]*max-width:\s*340px/s);
    const deliveryCard = styles.match(/\.dlv-root \.pd-order-card\s*\{([^}]*)\}/s)?.[1] || "";
    expect(deliveryCard).toMatch(/min-height:\s*212px/);
    expect(deliveryCard).not.toMatch(/(?:^|;)\s*height\s*:/);

    const mobileStart = styles.lastIndexOf("@media (max-width: 768px)");
    const mobileEnd = styles.indexOf("\n@media", mobileStart + 1);
    const mobileLayout = styles.slice(mobileStart, mobileEnd === -1 ? undefined : mobileEnd);
    expect(mobileLayout).toMatch(/\.dlv-orders-container \.pd-orders-grid,\s*\.dlv-orders-container \.pd-skeleton-grid\s*\{[^}]*grid-template-columns:\s*repeat\(auto-fill,\s*minmax\(min\(280px,\s*100%\),\s*1fr\)\);[^}]*gap:\s*16px/s);
    expect(mobileLayout).toMatch(/\.dlv-root \.pd-order-card,\s*\.dlv-orders-container \.pd-skeleton-grid \.pd-skeleton-card\s*\{[^}]*min-height:\s*200px/s);
    expect(styles).toMatch(/\.dlv-orders-container\s*\{[^}]*padding:\s*0 20px 18px/s);
  });

  it("omits delivery descriptions while keeping the shared card clamp elsewhere", () => {
    const deliveryDescription = styles.match(/\.dlv-root \.pd-order-card-body p\s*\{([^}]*)\}/s);
    expect(deliveryDescription).toBeNull();
    expect(styles).toMatch(/\.pd-order-card-body p\s*\{[^}]*display:\s*-webkit-box;[^}]*overflow:\s*hidden;[^}]*-webkit-box-orient:\s*vertical;[^}]*-webkit-line-clamp:\s*2;/s);
  });

  it("keeps the client name at card scale and gives the status and payment badges their border", () => {
    const source = page.replace(/\r\n/g, "\n");
    const css = styles.replace(/\r\n/g, "\n");
    const title = css.match(/\.dlv-root \.pd-order-card-body h3 \{([^}]*)\}/)?.[1] || "";

    expect(title).toMatch(/font-size: 16px/);
    expect(title).toMatch(/-webkit-line-clamp: 2/);
    expect(title).not.toMatch(/font-size: 20px/);
    expect(source).toContain('<StatusBadge status={order.status} className="pd-badge pp-badge" showDot={false} bordered order={order} />');
    expect(source).toContain('<PaymentBadge status={order.payment_status} className="pd-badge" bordered />');
  });
});

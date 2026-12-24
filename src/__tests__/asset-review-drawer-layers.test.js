import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("Viewer of an order's files", () => {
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
});

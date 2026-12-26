import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("Viewer of an order's files", () => {
  it("does not depend on page-seller.css: the viewer overlay is fixed and owns its modal chrome", () => {
    // A page that does not load page-seller.css, where .ps-modal-overlay gets position: fixed, laid the viewer out at the end
    // of <body>: it never showed.
    const viewerCss = readFileSync(resolve("src/components/designer/DesignerAssetReviewDrawer.css"), "utf8");
    const overlay = viewerCss.match(/\.ps-modal-overlay\.designer-asset-review-drawer-overlay\s*\{([^}]*)\}/)?.[1] || "";

    expect(overlay).toMatch(/position:\s*fixed/);
    expect(overlay).toMatch(/inset:\s*0/);
    expect(overlay).toMatch(/display:\s*flex/);
    expect(viewerCss).toMatch(/\.designer-asset-review-drawer \.ps-modal-header\s*\{[^}]*display:\s*flex/s);
    expect(viewerCss).toMatch(/\.designer-asset-review-drawer \.ps-modal-close\s*\{/);
  });
});

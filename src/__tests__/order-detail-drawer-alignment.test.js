import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const designerStyles = readFileSync(resolve("src/css-components/page-designer.css"), "utf8");
const productionStyles = readFileSync(resolve("src/css-components/page-production.css"), "utf8");
const quoteStyles = readFileSync(resolve("src/css-components/page-quote.css"), "utf8");
const deliveryStyles = readFileSync(resolve("src/css-components/page-delivery.css"), "utf8");

describe("order detail drawer alignment", () => {
  it.each([
    ["Designer", designerStyles, ".ps-modal-overlay.designer-order-detail-drawer-overlay"],
    ["Production", productionStyles, ".ps-modal-overlay.production-order-detail-overlay"],
  ])("keeps the %s drawer right aligned above the shared centered modal", (_area, styles, selector) => {
    const escapedSelector = selector.replaceAll(".", "\\.");
    expect(styles).toMatch(new RegExp(`${escapedSelector}\\s*\\{[^}]*justify-content:\\s*flex-end`, "s"));
  });

  it.each([
    ["Caja", quoteStyles, ".pq-order-detail-drawer-overlay"],
    ["Entrega", deliveryStyles, ".dlv-order-drawer-overlay"],
  ])("preserves the existing right alignment in %s", (_area, styles, selector) => {
    const escapedSelector = selector.replaceAll(".", "\\.");
    expect(styles).toMatch(new RegExp(`${escapedSelector}\\s*\\{[^}]*justify-content:\\s*flex-end`, "s"));
  });
});

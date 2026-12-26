import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const designerStyles = readFileSync(resolve("src/css-components/page-designer.css"), "utf8");

describe("order detail drawer alignment", () => {
  it.each([
    ["Designer", designerStyles, ".ps-modal-overlay.designer-order-detail-drawer-overlay"],
  ])("keeps the %s drawer right aligned above the shared centered modal", (_area, styles, selector) => {
    const escapedSelector = selector.replaceAll(".", "\\.");
    expect(styles).toMatch(new RegExp(`${escapedSelector}\\s*\\{[^}]*justify-content:\\s*flex-end`, "s"));
  });
});

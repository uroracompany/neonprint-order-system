import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync("src/css-components/page-delivery.css", "utf8").replace(/\r\n/g, "\n");
const rule = (selector) => css.match(new RegExp(`${selector.replace(/[.>]/g, "\\$&")}\\s*\\{([^}]*)\\}`))?.[1] || "";

describe("Delivery page vertical scroll", () => {
  it("keeps a scrollable .pd-content inside a shrinkable .pd-main under a row root", () => {
    expect(rule(".dlv-root")).toMatch(/flex-direction:\s*row/);
    expect(rule(".dlv-root > .pd-main")).toMatch(/min-height:\s*0/);
    expect(rule(".dlv-root .pd-content.dlv-content")).toMatch(/overflow-y:\s*auto/);
    expect(rule(".dlv-root .pd-content.dlv-content")).toMatch(/min-height:\s*0/);
  });
});

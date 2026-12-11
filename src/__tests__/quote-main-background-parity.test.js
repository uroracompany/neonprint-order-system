import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const quoteCss = readFileSync(resolve("src/css-components/page-quote.css"), "utf8");
const designerCss = readFileSync(resolve("src/css-components/page-designer.css"), "utf8");

const getBlock = (source, selector) => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`${escaped}\\s*\\{([^}]*)\\}`).exec(source)?.[1] || "";
};

const normalize = (value) => value
  .replace(/var\(--pq-bg\)/g, "#F0F2F7")
  .replace(/var\(--pd-bg\)/g, "#F0F2F7")
  .replace(/\s+/g, " ")
  .trim();

const getBackground = (source, selector) => {
  const block = getBlock(source, selector);
  return block.match(/background:\s*([\s\S]*?);/)?.[1] || "";
};

describe("Caja main background parity", () => {
  it("uses the same layered content background as Designer", () => {
    const quoteBackground = getBackground(quoteCss, ".pq-main");
    const designerBackground = getBackground(designerCss, ".pd-main-wrap");

    expect(quoteCss).toContain("--pq-bg: #F0F2F7;");
    expect(designerCss).toContain("--pd-bg: #F0F2F7;");
    expect(quoteBackground).not.toBe("");
    expect(normalize(quoteBackground)).toBe(normalize(designerBackground));
  });

  it("uses matching cyan and violet ambient glows behind Caja content", () => {
    for (const [quoteSelector, designerSelector] of [
      [".pq-main::before", ".pd-main-content::before"],
      [".pq-main::after", ".pd-main-content::after"],
    ]) {
      expect(normalize(getBackground(quoteCss, quoteSelector)))
        .toBe(normalize(getBackground(designerCss, designerSelector)));
    }

    const quoteMain = getBlock(quoteCss, ".pq-main");
    expect(quoteMain).toContain("position: relative;");
    expect(quoteMain).toContain("isolation: isolate;");
    expect(quoteMain).toContain("overflow-x: hidden;");
  });
});

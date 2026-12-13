import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8")
  .replace(/\/\*[\s\S]*?\*\//g, "");

// Selectors (outside @keyframes) written as `a, b { ... }`, one entry per selector.
function selectors(css) {
  const out = new Set();
  const re = /(?:^|[};{])\s*([^{};@]+?)\s*\{/g;
  let match;
  while ((match = re.exec(css))) {
    for (const part of match[1].split(",")) out.add(part.trim().replace(/\s+/g, " "));
  }
  return out;
}

describe("Designer vs Seller CSS cascade isolation", () => {
  it("never redefines a shared Seller card/action selector at equal specificity", () => {
    const seller = selectors(read("../css-components/page-seller.css"));
    const designer = selectors(read("../css-components/page-designer.css"));
    const shared = /\.(ps-order-card|ps-cards-|ps-panel--transparent|card-action-btn|table-action-btn)/;
    const clashes = [...designer].filter((sel) => seller.has(sel) && shared.test(sel));
    // Production splits CSS per page, so equal-specificity ties are decided by chunk
    // load order (Seller wins in prod, Designer in dev). Scope them under .pd-root.
    expect(clashes).toEqual([]);
  });

  it("keeps the Designer card grid capped with min/max widths and no fixed width", () => {
    const css = read("../css-components/page-designer.css");
    expect(css).toMatch(/\.pd-root\s+\.ps-cards-grid\s*\{[^}]*grid-template-columns:\s*repeat\(auto-fill,\s*minmax\(min\(240px,\s*100%\),\s*280px\)\)/s);
    expect(css).toMatch(/\.pd-dashboard-orders\s+\.ps-order-card\s*\{[^}]*min-width:\s*0;[^}]*max-width:\s*340px/s);
  });
});

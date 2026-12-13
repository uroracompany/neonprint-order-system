import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const quoteCss = readFileSync(resolve("src/css-components/page-quote.css"), "utf8");
const productionCss = readFileSync(resolve("src/css-components/page-production.css"), "utf8");

describe("separadores de filtros en Caja", () => {
  it("oculta los separadores heredados solo en los chips de Caja", () => {
    const scopedOverride = quoteCss.match(/\.pq-root \.pd-dashboard-orders \.pq-designer-filters \.pq-order-filter-groups\.pp-workbench-tabs\s*>\s*button::after\s*\{([^}]*)\}/)?.[1] || "";
    expect(scopedOverride).toMatch(/display:\s*none/);
    expect(quoteCss).toMatch(/\.pq-workbench-tabs button:not\(:last-child\)::after\s*\{[^}]*content:\s*''/s);
  });

  it("usa el fondo de insignias inactivas de Diseño en los filtros de Caja", () => {
    const cajaStrongRule = quoteCss.match(/\.pq-root \.pd-dashboard-orders \.pq-designer-filters \.pq-order-filter-groups\s*>\s*button strong\s*\{([^}]*)\}/)?.[1] || "";
    const designStrongRule = productionCss.match(/\.pp-workbench-tabs strong\s*\{([^}]*)\}/)?.[1] || "";
    expect(cajaStrongRule).toMatch(/background:\s*#e8edf8/);
    expect(cajaStrongRule.match(/background:\s*(#[\da-fA-F]+)/)?.[1]).toBe(designStrongRule.match(/background:\s*(#[\da-fA-F]+)/)?.[1]);
  });
});

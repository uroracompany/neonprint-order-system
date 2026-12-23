import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const readProjectFile = (path) => readFileSync(resolve(path), "utf8");

describe("KPI search design-system contract", () => {
  it("styles KPI search with focus, clear button and responsive-safe sizing", () => {
    const css = readProjectFile("src/css-components/page-kpi.css");

    expect(css).toContain(".kpi-search-box");
    expect(css).toContain(".kpi-search-box:focus-within .kpi-search-control");
    expect(css).toContain(".kpi-search-clear");
    expect(css).toContain(".kpi-search-meta");
    expect(css).toContain(".kpi-search-empty-hint");
    expect(css).toContain("flex: 1 1 280px;");
    expect(css).toContain("min-width: 220px;");
  });

  it("prevents the Clientes KPI search input from rendering a second focus border", () => {
    const css = readProjectFile("src/css-components/page-kpi.css");

    expect(css).toContain(".kpi-client-filter-row .kpi-search-control input:focus {");
    expect(css).toContain(".kpi-client-filter-row .kpi-search-box:focus-within .kpi-search-control {");
    expect(css).toContain("-webkit-appearance: none;");
    expect(css).toContain("box-shadow: none;");
  });
});

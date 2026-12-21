import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { countDesignerGridColumns, getOrderCardPage } from "../utils/designerCardPagination";

const quotePage = readFileSync(resolve("src/pages/page-quote.jsx"), "utf8");
const quoteCss = readFileSync(resolve("src/css-components/page-quote.css"), "utf8");

describe("paginación de tarjetas de Caja al estilo Diseñador", () => {
  it.each([1, 2, 3, 4, 5])("muestra cuatro filas completas por página con %i columna(s)", (columns) => {
    const orders = Array.from({ length: columns * 4 + 1 }, (_, index) => index);
    const firstPage = getOrderCardPage(orders, 1, countDesignerGridColumns(Array(columns).fill("260px").join(" ")));
    const secondPage = getOrderCardPage(orders, 2, columns);

    expect(firstPage.pageItems).toHaveLength(columns * 4);
    expect(firstPage.showCreateTile).toBe(false);
    expect(firstPage.totalPages).toBe(2);
    expect(secondPage.pageItems).toEqual([columns * 4]);
  });

  it("clamps to the last page when a responsive grid becomes wider", () => {
    const orders = Array.from({ length: 25 }, (_, index) => index);

    expect(getOrderCardPage(orders, 4, 3)).toMatchObject({
      page: 3,
      totalPages: 3,
      pageItems: [24],
    });
    expect(getOrderCardPage(orders, 3, 5)).toMatchObject({
      page: 2,
      totalPages: 2,
      pageItems: orders.slice(20),
    });
  });

  it("tracks rendered columns and uses Designer's card pager in Caja", () => {
    expect(quotePage).toContain("getOrderCardPage(filteredOrders, page, cardGridColumns)");
    expect(quotePage).toContain("window.getComputedStyle(grid).gridTemplateColumns");
    expect(quotePage).toContain("new ResizeObserver(updateColumnCount)");
    expect(quotePage).toContain('className="pd-card-pagination pq-order-cards-pagination"');
    expect(quotePage).toContain('className="pq-section pd-dashboard-orders"');
    // ADR 0008: the Caja order filters are the shared WorkbenchFilters; its category group is WorkbenchCategoryTabs
    // (which adds pp-workbench-tabs and role="group").
    expect(quotePage).toMatch(/<WorkbenchFilters\s+section="pq"\s+className="pq-designer-filters"/);
    expect(quotePage).toMatch(/categoriesClassName="pq-order-filter-groups"\s+categoriesLabel="Filtros de órdenes"/);
    expect(quoteCss).toContain(".pq-root .pd-dashboard-orders .pq-designer-filters .pq-order-filter-groups.pp-workbench-tabs");
    expect(quoteCss).toMatch(/\.pq-root \.ps-order-card\s*\{[^}]*border:\s*var\(--pd-banner-border\)/s);
    expect(quoteCss).toMatch(/\.pq-root \.ps-order-card\s*\{[^}]*box-shadow:\s*none/s);
    const cardHoverRules = [...quoteCss.matchAll(/\.pq-root \.ps-order-card:hover\s*\{([^}]*)\}/g)];
    const cardHoverRule = cardHoverRules.at(-1)?.[1] || "";
    expect(cardHoverRule).toMatch(/box-shadow:\s*none/);
    expect(cardHoverRule).toMatch(/transform:\s*none/);
    expect(quoteCss).toMatch(/@media\s*\(max-width:\s*1100px\)[\s\S]*?\.pq-root \.pd-metrics\.pq-metrics-grid\s*\{[^}]*grid-template-columns:\s*repeat\(4,/s);
  });

  it("lets scoped Caja order cards shrink below 250px while capped at 340px", () => {
    expect(quoteCss).toMatch(/\.pq-root \.ps-cards-grid\s*\{[^}]*grid-template-columns:\s*repeat\(auto-fill,\s*minmax\(0,\s*min\(280px,\s*100%\)\)\)[^}]*justify-content:\s*start/s);
    const orderCardRule = [...quoteCss.matchAll(/\.pq-root \.ps-order-card\s*\{([^}]*)\}/g)]
      .find(([, declarations]) => /max-width:\s*340px/.test(declarations))?.[1] || "";
    expect(orderCardRule).toMatch(/max-width:\s*340px/);
    expect(orderCardRule).toMatch(/min-width:\s*0(?:px)?\b/);
    expect(orderCardRule).not.toMatch(/(?:^|[;\s])width\s*:/);
    expect(orderCardRule).not.toMatch(/min-width:\s*(?!0(?:px)?\b)[1-9]\d*px/);
  });

  it("scopes narrow-card action wrapping to the Caja order-card container", () => {
    const orderCardRule = [...quoteCss.matchAll(/\.pq-root \.ps-order-card\s*\{([^}]*)\}/g)]
      .find(([, declarations]) => /max-width:\s*340px/.test(declarations))?.[1] || "";
    expect(orderCardRule).toMatch(/container-type:\s*inline-size/);
    expect(orderCardRule).toMatch(/container-name:\s*quote-order-card/);

    const narrowActions = quoteCss.match(/@container\s+quote-order-card\s*\(max-width:\s*310px\)\s*\{([^}]*)\}/)?.[1] || "";
    expect(narrowActions).not.toBe("");
    const narrowSelectors = narrowActions.slice(0, narrowActions.indexOf("{")).split(",").map((selector) => selector.trim());
    expect(narrowSelectors).toEqual([".pq-root .ps-order-card-actions", ".pq-root .ps-order-card-action-buttons"]);
    expect(narrowActions).toMatch(/flex-wrap:\s*wrap/);
    expect(narrowActions).toMatch(/min-width:\s*0(?:px)?\b/);
    expect(narrowActions).toMatch(/max-width:\s*100%/);

    const defaultActions = [...quoteCss.matchAll(/\.pq-root \.ps-order-card-actions\s*\{([^}]*)\}/g)]
      .find(([, declarations]) => /justify-content:\s*space-between/.test(declarations))?.[1] || "";
    expect(defaultActions).toMatch(/flex-wrap:\s*wrap/);
    expect(defaultActions).toMatch(/justify-content:\s*space-between/);
  });
});

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const quoteCss = readFileSync(resolve("src/css-components/page-quote.css"), "utf8");
const sellerCss = readFileSync(resolve("src/css-components/page-seller.css"), "utf8");
const quotePage = readFileSync(resolve("src/pages/page-quote.jsx"), "utf8");
const designerCss = readFileSync(resolve("src/css-components/page-designer.css"), "utf8");
const designerFilterCss = readFileSync(resolve("src/components/orders/DesignerOrderTypeFilter.css"), "utf8");
const productionCss = readFileSync(resolve("src/css-components/page-production.css"), "utf8");

const getCssBlock = (css, selector) => {
  const escapedSelector = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = new RegExp(`${escapedSelector}\\s*\\{([\\s\\S]*?)\\n\\}`).exec(css);
  return match?.[1] || "";
};

describe("Quote metric card visual parity", () => {
  it("matches Designer category filter button typography and dimensions", () => {
    const quoteButton = getCssBlock(quoteCss, ".pq-root .pd-dashboard-orders .pq-designer-filters .pq-order-filter-groups > button");
    const designerButton = getCssBlock(designerFilterCss, ".pd-dashboard-orders .pd-filter-switch-row > .pp-workbench-tabs > button:not(.pd-quick-filter-trigger)");
    const sharedButton = getCssBlock(productionCss, ".pp-workbench-tabs button");
    const quoteIcon = getCssBlock(quoteCss, ".pq-root .pd-dashboard-orders .pq-designer-filters .pq-order-filter-groups > button svg");

    for (const declaration of ["font: 600 11px/1 'Poppins', sans-serif;", "gap: 7px;", "padding: 0 12px;", "border-radius: 8px;"]) {
      expect(quoteButton).toContain(declaration);
    }
    expect(quoteButton).toContain("height: 38px;");
    expect(quoteButton).toContain("min-height: 38px;");
    expect(quoteButton).toContain("color: #4a5e80;");
    expect(sharedButton).toContain("font: 600 11px/1 'Poppins', sans-serif;");
    expect(designerButton).toContain("height: 38px;");
    expect(quoteIcon).toContain("width: 14px;");
    expect(quoteIcon).toContain("height: 14px;");
    expect(getCssBlock(quoteCss, ".pq-root .pd-dashboard-orders .pq-designer-filters .pq-order-filter-groups > button.active"))
      .toContain("box-shadow: 0 2px 8px rgba(9, 17, 39, .18);");
  });

  it("shows the same clipboard cue as Designer beside the result count", () => {
    // ADR 0008 stage 3: the counter (with its decorative clipboard icon) is the shared WorkbenchFilters one; Caja only
    // supplies what it says: a skeleton while loading, "—" after a failure, otherwise the result count.
    const filters = readFileSync(resolve("src/components/workbench/WorkbenchFilters.jsx"), "utf8");
    expect(filters).toContain('<span className="pp-filters-count"');
    expect(filters).toContain('{countIcon && <><Icons.Clipboard aria-hidden="true" />{" "}</>}');
    expect(quotePage).toMatch(/countContent=\{initialOrdersPending \? <WorkbenchSkeletonLine prefix="pq" className="pq-skeleton-counter" \/> : initialOrdersFailed \? "—" :/);
  });

  it("mixes all Caja category and quick filters in one accessible wrapping row", () => {
    // ADR 0008: the Caja order filters are the shared WorkbenchFilters bar, whose categories are one
    // WorkbenchCategoryTabs group (role="group", aria-pressed per category) with the quick filters as its children.
    // Anchored on the orders bar so the Créditos filters are not picked up.
    const filtersStart = quotePage.indexOf('<WorkbenchFilters\n              section="pq"\n              className="pq-designer-filters"');
    const filtersEnd = quotePage.indexOf("</WorkbenchFilters>", filtersStart);
    const filtersMarkup = quotePage.slice(filtersStart, filtersEnd);
    const sharedTabs = readFileSync(resolve("src/components/workbench/WorkbenchCategoryTabs.jsx"), "utf8");
    const filterRow = getCssBlock(quoteCss, ".pq-root .pd-dashboard-orders .pq-designer-filters .pq-order-filter-groups.pp-workbench-tabs");

    expect(filtersStart).toBeGreaterThan(-1);
    expect(filtersMarkup).not.toContain("pq-order-status-filters");
    expect(filtersMarkup).not.toContain("pq-order-quick-filters");
    expect(filtersMarkup.match(/\{ id: "(all|active|archived|cancelled|returned)"/g)).toHaveLength(5);
    expect(filtersMarkup).toContain("onCategoryChange={(category) => { setFilterArchive(category); setPage(1); }}");
    expect(filtersMarkup.match(/<DesignerOrderTypeFilter\b/g)).toHaveLength(1);
    expect(filtersMarkup.match(/<DesignerQuickFilter\b/g)).toHaveLength(6);
    expect(sharedTabs.match(/role="group"/g)).toHaveLength(1);
    expect(sharedTabs).toContain("aria-pressed={active}");
    expect(filterRow).toContain("display: flex;");
    expect(filterRow).toContain("flex-wrap: wrap;");
  });

  it("renders the four metrics in order without an empty grid slot", () => {
    const labels = [...quotePage.matchAll(/label: "([^"]+)"/g)]
      .map(([, label]) => label)
      .filter(label => ["Órdenes asignadas", "Pendientes de pago", "Crédito pendiente", "Pagadas hoy"].includes(label));

    expect(labels).toEqual(["Órdenes asignadas", "Pendientes de pago", "Crédito pendiente", "Pagadas hoy"]);
    expect(quotePage).toContain("{metrics.map(metric => <WorkbenchMetricCard section=\"pq\" accents={QUOTE_METRIC_ACCENTS} key={metric.label} {...metric} />)}");
    expect(quotePage).not.toContain("pq-metric-grid-spacer");
  });

  it("matches Designer metric grid and card dimensions, icon, and typography", () => {
    const quoteGrid = getCssBlock(quoteCss, ".pq-root .pd-metrics.pq-metrics-grid");
    const designerGrid = getCssBlock(designerCss, ".pd-metrics");
    const quoteCard = getCssBlock(quoteCss, ".pq-root .pd-metric-card");
    const designerCard = getCssBlock(designerCss, ".pd-metric-card");

    expect(quoteGrid).toContain("grid-template-columns: repeat(4, minmax(0, 1fr));");
    expect(quoteGrid).toContain("gap: 14px;");
    expect(designerGrid).toContain("grid-template-columns: repeat(4, minmax(0, 1fr));");
    for (const declaration of ["min-height: 112px;", "padding: 16px 20px;"]) {
      expect(quoteCard).toContain(declaration);
      expect(designerCard).toContain(declaration);
    }

    expect(getCssBlock(quoteCss, ".pq-root .pd-metric-icon.pq-metric-icon"))
      .toContain("width: 48px; height: 48px;");
    expect(getCssBlock(quoteCss, ".pq-root .pd-metric-value")).toContain("font-size: 28px;");
    expect(getCssBlock(quoteCss, ".pq-root .pd-metric-label")).toContain("font-size: 13px;");
    expect(getCssBlock(quoteCss, ".pq-root .pd-metric-sub")).toContain("font-size: 11px;");
  });

  it("uses the same responsive metric breakpoints as Designer", () => {
    expect(quoteCss).toMatch(/@media\s*\(max-width:\s*1100px\)[\s\S]*?\.pq-root \.pd-metrics\.pq-metrics-grid\s*\{\s*grid-template-columns:\s*repeat\(4,\s*minmax\(0,\s*1fr\)\);/);
    expect(quoteCss).toMatch(/@media\s*\(max-width:\s*700px\)\s*\{\s*\.pq-root \.pd-metrics\.pq-metrics-grid\s*\{\s*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\);/);
    expect(quoteCss).toMatch(/@media\s*\(max-width:\s*560px\)[\s\S]*?\.pq-root \.pd-metrics\.pq-metrics-grid\s*\{\s*grid-template-columns:\s*1fr;/);
    expect(quoteCss).not.toContain(".pq-root .pq-metric-grid-spacer");
  });

  it("keeps the header-to-metrics gap equal to the metrics-to-filters gap", () => {
    const dashboardSpacing = getCssBlock(quoteCss, ".pq-root .pd-dashboard-orders");
    const metricGrid = getCssBlock(quoteCss, ".pq-root .pd-metrics.pq-metrics-grid");
    const section = getCssBlock(quoteCss, ".pq-section");

    expect(dashboardSpacing).toContain("margin-top: 26px;");
    expect(dashboardSpacing).toContain("padding-top: 24px;");
    expect(Number.parseInt(dashboardSpacing.match(/margin-top:\s*(\d+)px/)?.[1], 10)
      + Number.parseInt(dashboardSpacing.match(/padding-top:\s*(\d+)px/)?.[1], 10))
      .toBe(50);
    expect(Number.parseInt(metricGrid.match(/margin:\s*0\s+0\s+(\d+)px/)?.[1], 10)
      + Number.parseInt(section.match(/gap:\s*(\d+)px/)?.[1], 10))
      .toBe(50);
  });

  it("uses the local parity tokens for its normal surface", () => {
    const metricCard = getCssBlock(quoteCss, ".pq-metric-card");

    expect(metricCard).toContain("background: var(--pq-surface);");
    expect(metricCard).toContain("border: var(--pq-card-border);");
    expect(metricCard).toContain("border-radius: var(--pq-card-radius);");
    expect(metricCard).toContain("box-shadow: var(--pq-card-shadow);");
  });

  it("keeps the hover elevation token without translating the card", () => {
    const metricCardHover = getCssBlock(quoteCss, ".pq-metric-card:hover");

    expect(metricCardHover).toContain("transform: none;");
    expect(metricCardHover).toContain("box-shadow: var(--pq-card-shadow-hover);");
  });

  it("keeps Quote tokens equivalent to the Seller card reference", () => {
    expect(quoteCss).toContain("--pq-card-border: 1px solid #dbe3ef;");
    expect(quoteCss).toContain("--pq-card-radius: 14px;");
    expect(quoteCss).toContain("--pq-card-shadow: 0 10px 28px rgba(15, 30, 64, .055);");
    expect(quoteCss).toContain("--pq-card-shadow-hover: 0 12px 30px rgba(15, 30, 64, .07);");

    expect(sellerCss).toContain("--seller-client-border: #dbe3ef;");
    expect(sellerCss).toContain("--seller-client-radius: 14px;");
    expect(sellerCss).toContain("--seller-client-shadow: 0 10px 28px rgba(15, 30, 64, .055);");
    expect(sellerCss).toContain("--seller-client-shadow-hover: 0 12px 30px rgba(15, 30, 64, .07);");
  });

  it("keeps credit summaries on the shared metric-card contour", () => {
    expect(getCssBlock(quoteCss, ".pq-credit-summary-card.pq-metric-card"))
      .toContain("min-height: 140px;");
  });
});

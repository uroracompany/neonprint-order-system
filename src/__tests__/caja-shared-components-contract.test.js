import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// ADR 0008 / plan 20261221-caja-reusable-components, stage 1: Caja composes the shared workbench pieces instead of
// keeping its own copies.
const read = (path) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const quote = read("src/pages/page-quote.jsx");

describe("Caja usa los componentes compartidos de la bandeja", () => {
  it("no declara copias locales de métricas, esqueletos, insignia, pestañas ni botón de vista", () => {
    for (const copy of ["MetricCard", "QuoteSkeletonLine", "QuoteOrderTableSkeleton", "QuoteOrderCardsSkeleton", "ReturnedBadge", "CreditStatusTabs", "CreditViewToggle"]) {
      expect(quote, copy).not.toMatch(new RegExp(`^(function|const) ${copy}\\b`, "m"));
    }
    expect(quote).not.toContain("<svg");
  });

  it("importa y usa las piezas compartidas", () => {
    expect(quote).toContain('from "../components/workbench/WorkbenchPrimitives"');
    expect(quote).toContain('import WorkbenchViewToggle from "../components/workbench/WorkbenchViewToggle"');
    expect(quote).toContain('<WorkbenchMetricCard section="pq"');
    expect(quote).toContain('<WorkbenchOrderCardsSkeleton prefix="pq" footerDate={false} actions={3} />');
    expect(quote.match(/<WorkbenchViewToggle /g)).toHaveLength(2);
  });

  it("usa la barra de filtros compartida en Mis órdenes, Créditos y el panel del cliente (etapa 3)", () => {
    expect(quote).toContain('import WorkbenchFilters from "../components/workbench/WorkbenchFilters"');
    expect(quote.match(/<WorkbenchFilters\b/g)).toHaveLength(3);
    expect(quote.match(/<WorkbenchFilters\s+section="pq"/g)).toHaveLength(3);
    // The category tabs and the search field come only through the shared bar.
    expect(quote).not.toContain("<WorkbenchCategoryTabs");
    expect(quote).not.toContain('className="pp-filters');
    expect(quote).not.toContain("pp-filter-search");
    const filters = read("src/components/workbench/WorkbenchFilters.jsx");
    expect(filters).toContain('pq: { row: "pd-search-row", switchRow: null, skeletonPrefix: "pq" }');
    expect(filters).toContain('section = "pd"');
  });

  it("usa la barra superior compartida con el estilo de Caja (etapa 2)", () => {
    expect(quote).toContain('import WorkbenchTopbar from "../components/workbench/WorkbenchTopbar"');
    expect(quote).toMatch(/<WorkbenchTopbar\s+section="pq"/);
    expect(quote).not.toContain("<header");
    const topbar = read("src/components/workbench/WorkbenchTopbar.jsx");
    expect(topbar).toContain('header: "pq-header"');
    expect(topbar).toContain('section = "pd"');
  });

  it("arma la tarjeta de órdenes y la de créditos con la tarjeta compartida (etapa 4)", () => {
    expect(quote).toContain('import WorkbenchCard from "../components/workbench/WorkbenchCard"');
    expect(quote).toContain('import OrderWorkbenchCard, { WorkbenchCardActions, WorkbenchCardField } from "../components/workbench/OrderWorkbenchCard"');
    expect(quote).toMatch(/<OrderWorkbenchCard\s+key=\{order\.id\}\s+as="article"/);
    expect(quote).toContain('<WorkbenchCard key={clientId} className="pq-credit-client-card"');
    // No hand-built card markup is left in the page.
    for (const piece of ['className="ps-order-card"', 'className="ps-order-card-header"', 'className="ps-order-card-field"', 'className="ps-order-card-actions', "<article key={order.id}"]) {
      expect(quote, piece).not.toContain(piece);
    }
    expect(quote.match(/<WorkbenchCardField section="pq"/g)).toHaveLength(8);
  });

  it("Diseño usa el botón de vista compartido", () => {
    // Sales changes view inside its order board (components/workbench/orderboard/OrderToolbar).
    const designer = read("src/pages/page-designer.jsx");
    expect(designer).toContain("<WorkbenchViewToggle mode={viewMode} onChange={setViewMode} />");
    expect(designer).not.toContain('<div className="pp-workbench-view-toggle"');
  });
});

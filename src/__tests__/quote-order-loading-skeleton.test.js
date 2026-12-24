import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const read = (path) => readFileSync(resolve(path), "utf8");
const quotePage = read("src/pages/page-quote.jsx");
const quoteCss = read("src/css-components/page-quote.css");

describe("Caja order loading skeleton contract", () => {
  it("limits placeholders to the first order response for the authenticated user", () => {
    expect(quotePage).toContain("const ordersInitializedRef = useRef(false)");
    expect(quotePage).toContain("ordersInitializedRef.current = false");
    expect(quotePage).toContain("ordersInitializedRef.current = true");
    expect(quotePage).toContain("const initialOrdersPending = loading && !ordersInitializedRef.current");
    expect(quotePage).toContain("const initialOrdersFailed = Boolean(ordersLoadError && !ordersInitializedRef.current)");
    expect(quotePage).toContain("aria-busy={initialOrdersPending}");
    expect(quotePage).not.toContain('{loading ? (\n                <div className="ps-cards-empty">Cargando órdenes...</div>');
  });

  it("preserves the agreed structural skeleton sizes and accessible announcements", () => {
    // ADR 0008: the skeletons are the shared workbench ones, with the Caja prefix and card layout.
    const shared = read("src/components/workbench/WorkbenchPrimitives.jsx");
    expect(shared).toContain('export function WorkbenchOrderTableSkeleton({ rows, columns, prefix = "pd", label = "Cargando órdenes..." })');
    expect(quotePage).toContain('<WorkbenchOrderTableSkeleton prefix="pq" rows={PER_PAGE} columns={6} />');
    expect(shared).toContain('export function WorkbenchOrderCardsSkeleton({ count = 10, prefix = "pd", footerDate = true, actions = 2 })');
    expect(shared).toContain('role="status" aria-live="polite">Cargando órdenes...');
    expect(quotePage).toContain('<WorkbenchOrderCardsSkeleton prefix="pq" footerDate={false} actions={3} />');
    expect(quotePage).toContain('aria-hidden="true"');
    expect(quotePage).toContain("!initialOrdersPending && !initialOrdersFailed && (viewMode === \"cards\"");
  });

  it("keeps initial error and empty branches distinct and does not touch credits", () => {
    expect(quotePage).toContain("initialOrdersFailed ? (");
    expect(quotePage).toContain("No se pudieron cargar las órdenes de Caja.");
    expect(quotePage).toContain("No hay órdenes que coincidan con los filtros.");
    expect(quotePage).toContain('value: accountsReceivableLoading ? "..." : creditPendingInvoicesCount');
  });

  it("renders the filtered empty message with a decorative search icon in both order views", () => {
    expect((quotePage.match(/<strong>No hay órdenes que coincidan con los filtros\.<\/strong>/g) || [])).toHaveLength(2);
    expect((quotePage.match(/<Icons\.Search aria-hidden="true" \/>/g) || [])).toHaveLength(2);
    expect(quotePage).toContain('<div className="ps-cards-empty">');
    expect(quotePage).toContain('<div className="acm-empty-state">');
    expect(quotePage).not.toContain("No hay �rdenes que coincidan con los filtros.");
  });

  it("shows metric skeletons while loading and dashes only after an initial failure", () => {
    const metricsStart = quotePage.indexOf('{ label: "Órdenes asignadas"');
    const metricsEnd = quotePage.indexOf("];", metricsStart);
    const metrics = quotePage.slice(metricsStart, metricsEnd);

    expect(metrics).toContain('initialOrdersPending ? <WorkbenchSkeletonLine prefix="pq" className="pq-skeleton-metric" />');
    expect(metrics).toContain('initialOrdersFailed ? "—"');
    expect(metrics).toContain('accountsReceivableLoading ? "..." : creditPendingInvoicesCount');
    expect(quotePage).toContain('<WorkbenchSkeletonLine prefix="pq" className="pq-skeleton-counter" />');
    // ADR 0008 stage 3: the category counter skeletons take the Caja prefix from the shared filter bar's "pq" preset.
    expect(quotePage).toMatch(/<WorkbenchFilters\s+section="pq"\s+className="pq-designer-filters"/);
    expect(read("src/components/workbench/WorkbenchFilters.jsx")).toContain('pq: { row: "pd-search-row", switchRow: null, skeletonPrefix: "pq" }');
  });

  it("defines local visual placeholders and a reduced-motion fallback", () => {
    expect(quoteCss).toContain(".pq-skeleton-shape");
    expect(quoteCss).toContain(".pq-order-card-skeleton { pointer-events: none;");
    expect(quoteCss).toContain("@keyframes pq-skeleton-shimmer");
    expect(quoteCss).toContain("@media (prefers-reduced-motion: reduce)");
    expect(quoteCss).toContain(".pq-sr-only");
  });
});

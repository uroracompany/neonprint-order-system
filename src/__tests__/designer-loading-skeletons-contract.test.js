import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path) => readFileSync(resolve(path), "utf8");
const page = read("src/pages/page-designer.jsx");
const designerCss = read("src/css-components/page-designer.css");
const sellerCss = read("src/css-components/page-seller.css");
const notifications = read("src/components/designer/DesignerNotificationsModule.jsx");
const notificationsCss = read("src/components/designer/DesignerNotificationsModule.css");

describe("Designer loading skeleton contracts", () => {
  it("renders dashboard metrics and keeps loading skeletons only in the workbench", () => {
    const dashboardStart = page.indexOf('{activeTab === "dashboard" && (');
    const dashboardEnd = page.indexOf("\n          )}", dashboardStart);
    expect(dashboardEnd).toBeGreaterThan(dashboardStart);
    const dashboard = page.slice(dashboardStart, dashboardEnd);
    const metricsStart = page.indexOf("const metrics = [");
    const metricDefinitions = page.slice(metricsStart, page.indexOf("\n  ];", metricsStart));

    expect((metricDefinitions.match(/label:/g) || [])).toHaveLength(4);
    expect(metricDefinitions).toContain("className=\"pd-skeleton-metric\"");
    expect(metricDefinitions).toContain("initialOrdersFailed ? \"—\" :");
    expect(dashboard).toContain("Cargando métricas de órdenes...");
    expect(dashboard).toContain('aria-busy={initialOrdersPending}');
    expect(dashboard).not.toContain("DesignerRecentOrderCardsSkeleton");
    expect(dashboard).not.toContain("pd-recent-section");
  });

  it("renders fifteen six-column table rows and ten cards, with initial error/retry and quiet refresh", () => {
    expect(page).toContain("<DesignerOrderTableSkeleton rows={PER_PAGE} columns={6}");
    expect(page).toContain("const DESIGNER_CARD_PAGE_SIZE = 10;");
    // Stage 1A: the card skeleton lives in the shared workbench and receives the Designer's page size.
    expect(page).toContain("<DesignerOrderCardsSkeleton count={DESIGNER_CARD_PAGE_SIZE} />");
    expect(read("src/components/workbench/WorkbenchPrimitives.jsx")).toContain("Array.from({ length: count }");
    expect(page).toContain("initialOrdersFailed ? (");
    expect(page).toContain("<OrdersLoadError onRetry={fetchOrders} />");
    expect(page).toContain("if (isInitialLoad) {");
    expect(page).toMatch(/finally\s*\{\s*if \(isInitialLoad\) setLoading\(false\);/);
    expect(page).toContain("console.warn(\"No se pudieron actualizar las órdenes de Diseño:");
  });

  it("opens order details from cached row data, guards stale responses and scopes history loading locally", () => {
    const handler = page.slice(page.indexOf("const handleViewOrder"), page.indexOf("const handleOpenProductionAssignment"));
    expect(handler.indexOf("setSelectedOrder(order)")).toBeLessThan(handler.indexOf("void supabase"));
    expect(handler).toContain("requestId !== detailRequestRef.current");
    expect(handler).toContain("current?.id === order.id ? data : current");
    const returnHandlerStart = page.indexOf("const handleReturnToOrderList = useCallback(");
    const returnHandlerEnd = page.indexOf("const handleViewOrder", returnHandlerStart);
    const returnHandler = page.slice(returnHandlerStart, returnHandlerEnd);
    expect(returnHandler).toContain("detailRequestRef.current += 1;");
    expect(returnHandler).toContain("setSelectedOrder(null);");
    expect(returnHandler).toContain("scrollContainer.scrollTop = detailScrollPositionRef.current;");
    expect(page).toContain("participation.loading ? <DesignerHistorySkeleton />");
    expect(page).toContain('sectionClassName="designer-order-modal__history"');
    expect(designerCss).toContain(".designer-order-modal__history.pd-history-skeleton");
  });

  it("keeps first-load notifications per tab and exposes loading semantics", () => {
    expect(notifications).toContain("const hasResolvedTab = resolvedTabs[tab]");
    expect(notifications).toContain("const showSkeleton = isLoading && !hasResolvedTab");
    expect(notifications).toContain("Array.from({ length: 15 }");
    expect(notifications).toContain('aria-busy={showSkeleton}');
    expect(notifications).toContain('role="status" aria-live="polite"');
    expect(notifications).toContain('className="dnm-skeleton-list" aria-hidden="true"');
  });

  it("keeps skeleton shimmer motion reduced and profile layout classes aligned to existing breakpoints", () => {
    expect(designerCss).toContain("@media (prefers-reduced-motion: reduce)");
    expect(designerCss).toMatch(/\.pd-skeleton-shape,\s*\.pd-profile-skeleton-avatar \{ animation: none/);
    expect(designerCss).not.toContain(".pd-profile-skeleton-analytics { grid-template-columns: 1fr;");
    expect(designerCss).toContain(".pd-profile-skeleton-metrics .ps-profile-metric-card");
    expect(designerCss).toContain(".pd-profile-skeleton-analytics .ps-profile-card-heading");
    expect(sellerCss).toMatch(/\.ps-profile-analytics-grid\s*\{\s*display: grid;\s*grid-template-columns: repeat\(3, minmax\(0, 1fr\)\)/);
    expect(sellerCss).toMatch(/@media \(max-width: 1040px\)[\s\S]*?\.ps-profile-analytics-grid\s*\{\s*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
    expect(sellerCss).toMatch(/@media \(max-width: 720px\)[\s\S]*?\.ps-profile-analytics-grid\s*\{\s*grid-template-columns: 1fr/);
    expect(notificationsCss).toContain("@media (prefers-reduced-motion: reduce)");
  });
});


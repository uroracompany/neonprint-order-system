import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const page = readFileSync(resolve("src/pages/page-designer.jsx"), "utf8");
const productionPage = readFileSync(resolve("src/pages/page-production.jsx"), "utf8");
const styles = readFileSync(resolve("src/css-components/page-designer.css"), "utf8");
const dashboardStart = page.indexOf('{activeTab === "dashboard" && (');
const dashboardEnd = page.indexOf("</main>", dashboardStart);
const dashboard = page.slice(dashboardStart, dashboardEnd);
const detailStart = page.indexOf("export function OrderDetailModal(");
const detailEnd = page.indexOf("export default function PageDesigner()", detailStart);
const detail = page.slice(detailStart, detailEnd);

describe("Designer order detail screen", () => {
  it("renders the selected order in the dashboard and exposes the detail drawer", () => {
    expect(dashboard).toContain("{selectedOrder && (");
    expect(dashboard).toContain("<OrderDetailModal");
    expect(detail).toContain('aria-label="Detalles de la orden"');
    expect(detail).toContain('className={`designer-order-detail-drawer');
    expect(page.slice(dashboardEnd)).not.toContain("<OrderDetailModal");
  });

  it("keeps list state in PageDesigner and returns without resetting it", () => {
    const pageDesigner = page.slice(page.indexOf("export default function PageDesigner()"));
    const handlerStart = pageDesigner.indexOf("const handleReturnToOrderList");
    const handlerEnd = pageDesigner.indexOf("const handleViewOrder", handlerStart);
    const returnHandler = pageDesigner.slice(handlerStart, handlerEnd);

    ["search", "filterType", "filterStatus", "filterClient", "filterArchive", "viewMode", "page"]
      .forEach((state) => expect(pageDesigner).toMatch(new RegExp(`const \\[${state}, set${state[0].toUpperCase()}${state.slice(1)}\\] = useState`)));
    expect(returnHandler).toContain("detailRequestRef.current += 1");
    expect(returnHandler).toContain("setSelectedOrder(null)");
    expect(returnHandler).toContain("detailScrollPositionRef.current");
    expect(returnHandler).not.toMatch(/set(Search|FilterType|FilterStatus|FilterClient|FilterArchive|ViewMode|Page)\(/);
  });

  it("returns focus to the viewed order action and reveals a list fallback when it disappears", () => {
    const pageDesigner = page.slice(page.indexOf("export default function PageDesigner()"));
    const handlerStart = pageDesigner.indexOf("const handleReturnToOrderList");
    const handlerEnd = pageDesigner.indexOf("const handleViewOrder", handlerStart);
    const returnHandler = pageDesigner.slice(handlerStart, handlerEnd);

    // Table row plus the card, which passes the attribute to the shared "Ver orden" button (stage 1A).
    expect(page.match(/data-designer-order-open={order\.id}/g)).toHaveLength(1);
    expect(page).toContain('viewButtonProps={{ "data-designer-order-open": order.id }}');
    expect(returnHandler).toContain("focusedOrderIdRef.current");
    expect(returnHandler).toContain("action.dataset.designerOrderOpen === focusedOrderIdRef.current");
    expect(returnHandler).toContain('fallback.scrollIntoView({ block: "nearest" })');
    expect(returnHandler).toContain("fallback.focus({ preventScroll: true })");
    expect(page).toContain('<h3 data-designer-orders-heading tabIndex={-1}>');
  });

  it("shows a visible focus indicator on the fallback list heading", () => {
    expect(page).toContain('<h3 data-designer-orders-heading tabIndex={-1}>');
    expect(styles).toMatch(/\[data-designer-orders-heading\]:focus-visible\s*\{[^}]*outline:\s*3px solid var\(--pd-primary-mid\)/s);
  });

  it("keeps the drawer responsive and places its tab panels in the detail body", () => {
    expect(styles).toMatch(/\.designer-order-detail-view\s*\{[^}]*width:\s*100%/s);
    expect(styles).toMatch(/\.designer-order-detail-view\s+\.designer-order-modal__body\s*\{[^}]*overflow:\s*visible/s);
    expect(styles).toMatch(/@media\s*\(max-width:\s*760px\)[\s\S]*?\.designer-order-detail-view/);
    // Stage 1A: tabs and panels are the shared workbench parts; the detail declares its three panels.
    const parts = readFileSync(resolve("src/components/workbench/WorkbenchDetailParts.jsx"), "utf8");
    expect(parts).toContain('role="tablist"');
    expect(parts).toContain('role="tabpanel"');
    expect(parts).toContain("aria-selected={activeTab === tab}");
    expect(parts).toContain("tabIndex={active ? 0 : -1}");
    expect(detail).toContain("<WorkbenchDetailTabs");
    for (const tab of ["history", "information", "files"]) {
      expect(detail).toContain(`<WorkbenchTabPanel tab="${tab}" activeTab={activeTab} idPrefix={tabsId}`);
    }
  });

  it("keeps the complete Designer detail content and actions available", () => {
    [
      "Progreso de la orden",
      'aria-label="Estado actual de la orden"',
      "<StatusBadge status={order.status}",
      "<OrderTrackingLink",
      "OrderParticipationTimelineContent",
      "Archivos",
      "<DesignerOrderFiles",
      "Enviar a Producción",
    ].forEach((content) => expect(detail).toContain(content));
    expect(detail).not.toContain('aria-label="Resumen de la orden"');
  });

  it("opens the Files tab directly and refreshes file changes in Designer and Production", () => {
    expect(detail).toContain('useState("information")');
    expect(detail).toContain("handleShowFiles();");
    expect(page).toContain("handleViewOrder(order, { focusDesignFiles: true })");
    expect(detail).toContain("useOrderParticipation(order?.id)");
    expect(detail).toContain("OrderParticipationTimelineContent");
    expect(page).toContain('tables: ["orders", "order_files", "order_production_files", "order_production_assignments"]');
    expect(productionPage).toContain('"orders", "order_files", "order_production_files", "order_production_assignments"');
  });
});

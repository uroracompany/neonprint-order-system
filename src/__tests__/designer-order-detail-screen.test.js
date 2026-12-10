import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const page = readFileSync(resolve("src/pages/page-designer.jsx"), "utf8");
const styles = readFileSync(resolve("src/css-components/page-designer.css"), "utf8");
const dashboardStart = page.indexOf('{activeTab === "dashboard" && (');
const dashboardEnd = page.indexOf("</main>", dashboardStart);
const dashboard = page.slice(dashboardStart, dashboardEnd);
const detailStart = page.indexOf("export function OrderDetailModal(");
const detailEnd = page.indexOf("export default function PageDesigner()", detailStart);
const detail = page.slice(detailStart, detailEnd);

describe("Designer order detail screen", () => {
  it("renders the selected order inside the dashboard content instead of an overlay", () => {
    expect(dashboard).toContain("selectedOrder ? (");
    expect(dashboard).toContain("<OrderDetailModal");
    expect(detail).toContain('aria-label="Detalles de la orden"');
    expect(detail).not.toContain("designer-order-modal-overlay");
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

    expect(page.match(/data-designer-order-open={order\.id}/g)).toHaveLength(2);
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

  it("uses an in-flow responsive detail layout with a single content scroll", () => {
    expect(styles).toMatch(/\.designer-order-detail-view\s*\{[^}]*width:\s*100%/s);
    expect(styles).toMatch(/\.designer-order-detail-view\s+\.designer-order-modal__body\s*\{[^}]*overflow:\s*visible/s);
    expect(styles).not.toMatch(/\.designer-order-detail-view[^{}]*position:\s*fixed/);
    expect(styles).toMatch(/@media\s*\(max-width:\s*760px\)[\s\S]*?\.designer-order-detail-view/);
    expect(styles).toMatch(/\.designer-order-detail-view__title h2:focus-visible\s*\{[^}]*outline:\s*(?!none)[^;]+;/s);
  });

  it("keeps the complete Designer detail content and actions available", () => {
    [
      "Progreso de la orden",
      "Resumen de la orden",
      "Enlace para el cliente",
      "OrderParticipationTimelineContent",
      "Archivos del Diseño",
      "Guardar cambios",
      "Enviar a Producción",
    ].forEach((content) => expect(detail).toContain(content));
  });
});

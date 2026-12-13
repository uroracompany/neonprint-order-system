/* global process */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const readProjectFile = (path) => readFileSync(join(process.cwd(), path), "utf8");

const getSourceSlice = (source, startToken, endToken) => {
  const start = source.indexOf(startToken);
  const end = source.indexOf(endToken, start);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  return source.slice(start, end);
};

describe("admin order modal consistency", () => {
  it("keeps configured reference labels separate from physical names in active detail cards", () => {
    const dashboard = readProjectFile("src/pages/dashboard.jsx");
    const detailModal = readProjectFile("src/components/orders/OrderDetailModal.jsx");

    expect(detailModal).toContain("(file?.url || file?.file_url) === url");
    expect(detailModal).toContain("const physicalName = productionFile?.filename || getFileNameFromUrl(url);");
    expect(detailModal).toContain("referenceName={referenceName}");
    expect(dashboard).toContain("(file?.url || file?.file_url) === url");
    expect(dashboard).toContain("referenceName: String(productionFile?.public_label ?? \"\").trim(),");
    expect(dashboard).toContain("referenceName={file.referenceName}");
  });

  it("admin and sales detail flows reuse the shared order detail modal", () => {
    const dashboard = readProjectFile("src/pages/dashboard.jsx");
    const seller = readProjectFile("src/pages/pages-seller.jsx");
    const detailModal = readProjectFile("src/components/orders/OrderDetailModal.jsx");

    expect(detailModal).toContain("export default function OrderDetailModal");
    expect(detailModal).toContain("Estado & Pago");
    expect(detailModal).toContain("Información del Sistema");
    expect(detailModal).toContain("Archivos Adjuntos");
    expect(detailModal).toContain("<OrderAssignmentAction");
    expect(seller).toContain('import SharedOrderDetailModal from "../components/orders/OrderDetailModal";');
    expect(seller).toContain("<SharedOrderDetailModal");
    expect(dashboard).toContain('import SharedOrderDetailModal from "../components/orders/OrderDetailModal";');
    expect(dashboard).toContain("<SharedOrderDetailModal");
    expect(dashboard).toContain('primaryActionLabel="Asignar Orden"');
    expect(dashboard).toContain("<AdminOrderActions");
    expect(dashboard).toContain("adminActions={selectedOrder ? (");
    expect(detailModal).toContain("adminActions = null");
    expect(detailModal).toContain('aria-label="Acciones de la orden"');
    expect(detailModal).toContain("(order.order_production_files || []).find((file) => (");
    expect(detailModal).toContain("referenceName={referenceName}");
    expect(detailModal).toContain("name={physicalName}");

    const activeDetailRender = getSourceSlice(
      dashboard,
      '{activeTab === "credits" ? (',
      "<AssignModal"
    );
    expect(activeDetailRender).not.toContain("<AdminOrderDetailModal");
    expect(activeDetailRender).toContain("onEdit={openEditOrder}");
    expect(activeDetailRender).toContain("onCancel={openCancelModal}");
    expect(activeDetailRender).not.toContain("onArchive={");
    expect(activeDetailRender).not.toContain("onDelete={");
  });

  it("admin and sales edit flows reuse the shared edit order modal", () => {
    const dashboard = readProjectFile("src/pages/dashboard.jsx");
    const seller = readProjectFile("src/pages/pages-seller.jsx");
    const editOrderModal = readProjectFile("src/components/orders/EditOrderModal.jsx");

    expect(editOrderModal).toContain("export default function EditOrderModal");
    expect(seller).toContain('import SharedEditOrderModal from "../components/orders/EditOrderModal";');
    expect(seller).toContain("<SharedEditOrderModal");
    expect(seller).toContain('editMode="seller"');
    expect(seller).not.toContain("export function EditOrderModal");
    expect(dashboard).toContain('import SharedEditOrderModal from "../components/orders/EditOrderModal";');
    expect(dashboard).toContain("<SharedEditOrderModal");
    expect(dashboard).not.toContain("./pages-seller");
    expect(dashboard).not.toContain("SellerEditOrderModal");
    expect(dashboard).not.toContain("<AdminOrderFormModal");
    expect(editOrderModal).toContain('adminApiFetch("/api/seller-orders"');
    expect(editOrderModal).toContain('editMode = "admin"');
  });

  it("admin and sales order assignment actions use the shared component", () => {
    const dashboard = readProjectFile("src/pages/dashboard.jsx");
    const seller = readProjectFile("src/pages/pages-seller.jsx");
    const action = readProjectFile("src/components/orders/OrderAssignmentAction.jsx");
    const actionCss = readProjectFile("src/components/orders/OrderDetailModal.css");

    expect(action).toContain("export default function OrderAssignmentAction");
    expect(action).toContain('className="pa-order-action pa-order-action-production"');
    expect(actionCss).toContain(".pa-order-action-production {");
    expect(actionCss).toContain("background: var(--primary);");
    expect(dashboard).toContain('import OrderAssignmentAction from "../components/orders/OrderAssignmentAction";');
    expect(seller).toContain('import OrderAssignmentAction from "../components/orders/OrderAssignmentAction";');
  });

  it("admin sidebar can collapse like sales and persists its state", () => {
    const dashboard = readProjectFile("src/pages/dashboard.jsx");
    const adminCss = readProjectFile("src/css-components/page-admin.css");

    expect(dashboard).toContain('const ADMIN_SIDEBAR_STORAGE_KEY = "neonprint_admin_sidebar_open";');
    expect(dashboard).toContain("getInitialAdminSidebarOpen");
    expect(dashboard).toContain("window.localStorage.getItem(ADMIN_SIDEBAR_STORAGE_KEY)");
    expect(dashboard).toContain("window.localStorage.setItem(ADMIN_SIDEBAR_STORAGE_KEY, String(sidebarOpen))");
    expect(dashboard).toContain("toggleAdminSidebar");
    expect(dashboard).toContain("<Icons.ChevronLeft />");
    expect(dashboard).toContain("<Icons.ChevronRight />");
    expect(adminCss).toContain(".pa-sidebar-toggle");
  });

  it("opens admin order details from free row clicks without hijacking row actions", () => {
    const dashboard = readProjectFile("src/pages/dashboard.jsx");
    const adminCss = readProjectFile("src/css-components/page-admin.css");

    expect(dashboard).toContain("isInteractiveOrderRowTarget");
    expect(dashboard).toContain('target?.closest?.("button, a, input, select, textarea, [data-row-action]")');
    expect(dashboard).toContain("handleOrderRowClick");
    expect(dashboard).toContain("handleOrderRowKeyDown");
    expect(dashboard).toContain('className="row-hover acm-client-row"');
    expect(dashboard).toContain("data-row-action");
    expect(dashboard).toContain("setSelectedOrder(order)");
    expect(adminCss).toContain(".pa-orders-panel .acm-client-row:focus-visible");
    expect(adminCss).toContain(".pa-orders-panel .acm-row-actions .table-action-btn:focus-visible");
    expect(dashboard).toMatch(/function AdminOrderFormModal\(\{[^}]*editingOrder = null[^}]*\}\)/s);
    expect(dashboard).toContain("(editingOrder?.order_production_files || []).find((file) => (");
    expect(dashboard).toContain("(order.order_production_files || []).find((file) => (");
    expect(dashboard).toContain("referenceName={referenceName}");
  });
});

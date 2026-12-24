import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const sellerCss = readFileSync(
  resolve("src/css-components/page-seller.css"),
  "utf8",
);

const sellerPage = readFileSync(
  resolve("src/pages/pages-seller.jsx"),
  "utf8",
);

const sellerOrders = readFileSync(
  resolve("src/components/seller/SellerOrders.jsx"),
  "utf8",
);

const orderDetailModal = readFileSync(
  resolve("src/components/orders/OrderDetailModal.jsx"),
  "utf8",
);

const viteConfig = readFileSync(
  resolve("vite.config.js"),
  "utf8",
);

const sellerOrderActionsHandler = readFileSync(
  resolve("server/seller-order-actions-handler.js"),
  "utf8",
);

const getCssBlock = (css, selector) => {
  const escapedSelector = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = new RegExp(`${escapedSelector}\\s*\\{([\\s\\S]*?)\\n\\}`).exec(css);
  return match?.[1] || "";
};

describe("Seller visual contract with Admin clients", () => {
  it("defines the client-management border, radius, and elevation tokens", () => {
    expect(sellerCss).toContain("--seller-client-border: #dbe3ef;");
    expect(sellerCss).toContain("--seller-client-radius: 14px;");
    expect(sellerCss).toContain("--seller-client-shadow: 0 10px 28px rgba(15, 30, 64, .055);");
    expect(sellerCss).toContain("--seller-client-shadow-hover: 0 12px 30px rgba(15, 30, 64, .07);");
  });

  it("matches client-management containers across heading, cards, filters, and panels", () => {
    const greeting = getCssBlock(sellerCss, ".ps-greeting");
    const card = getCssBlock(sellerCss, ".ps-card");
    const panel = getCssBlock(sellerCss, ".ps-panel");
    const filters = getCssBlock(sellerCss, ".ps-filters");
    const orderCard = getCssBlock(sellerCss, ".ps-order-card");

    expect(greeting).toContain("border: 1px solid var(--seller-client-border);");
    expect(greeting).toContain("border-left: 3px solid #091127;");
    expect(greeting).toContain("border-radius: var(--seller-client-radius);");
    expect(greeting).toContain("background: #ffffff;");
    expect(greeting).toContain("box-shadow: var(--seller-client-shadow);");

    for (const block of [card, panel, filters]) {
      expect(block).toContain("border: 1px solid var(--seller-client-border);");
      expect(block).toContain("border-radius: var(--seller-client-radius);");
      expect(block).toContain("box-shadow: var(--seller-client-shadow);");
    }
    expect(orderCard).toContain("border: var(--banner-border);");
    expect(orderCard).toContain("border-radius: var(--banner-radius);");
    expect(orderCard).toContain("box-shadow: var(--banner-shadow);");

    expect(getCssBlock(sellerCss, ".ps-panel-stripe")).toContain("display: none;");
    expect(sellerPage).not.toContain("onMouseEnter={e => e.currentTarget.style.borderColor");
  });

  it("uses the floating header of the order board and its own counters instead of the sidebar and greeting banner", () => {
    expect(sellerPage).not.toContain("<Sidebar");
    expect(sellerPage).not.toContain("<GreetingBanner");
    expect(sellerPage).toContain('<div className="pd-root ps-seller-workbench">');
    expect(sellerPage).toContain("<BoardHeader");
    expect(sellerPage).toContain('title={isSemiAdmin ? "Semi-Administrador" : "Ventas"}');
    expect(sellerPage).toContain("person={sellerDisplayName}");
    expect(sellerPage).toContain('{ label: "Nueva orden", icon: "plus", primary: true, onClick: () => setShowCreate(true) }');
    expect(sellerPage).toContain('{ label: "Agregar cliente", icon: "user", onClick: () => setShowNewClientModal(true) }');
    expect(sellerPage).toContain('isSemiAdmin ? [{ label: "Agregar material", icon: "box", onClick: openMaterialModal }] : []');
    expect(sellerPage).toContain("<SellerOrders");
    for (const label of ["Pendientes", "En diseño", "En caja", "Devueltas"]) {
      expect(sellerOrders).toContain(`label: "${label}"`);
    }
  });

  it("aligns seller filters and tables with the client-management surface states", () => {
    const input = getCssBlock(sellerCss, ".ps-input");
    const inputFocus = getCssBlock(sellerCss, ".ps-input:focus");
    const filtersCount = getCssBlock(sellerCss, ".ps-filters-count");

    expect(input).toContain("height: 40px;");
    expect(input).toContain("border: 1px solid color-mix(in srgb, var(--border) 86%, transparent);");
    expect(input).toContain("border-radius: 10px;");
    expect(input).toContain("background: var(--surface-alt);");
    expect(input).toContain("font: 600 12px/1 'Poppins', sans-serif;");
    expect(inputFocus).toContain("border-color: var(--primary-mid);");
    expect(inputFocus).toContain("box-shadow: 0 0 0 3px var(--primary-glow);");

    expect(sellerCss).toContain(".ps-table thead tr { background: color-mix(in srgb, var(--surface-alt) 94%, white); }");
    expect(sellerCss).toContain(".ps-table tr.row-hover:hover td { background: rgba(219, 227, 239, 0.12); }");
    expect(filtersCount).toContain("color: #1d4ed8;");
    expect(filtersCount).toContain("font-weight: 600;");
  });

  it("uses the client-management action colors for table and card order actions", () => {
    for (const selector of [".table-action-btn", ".card-action-btn"]) {
      expect(getCssBlock(sellerCss, `${selector}.view`)).toContain("color: #1d4ed8;");
      expect(getCssBlock(sellerCss, `${selector}.edit`)).toContain("color: #d97706;");
      expect(getCssBlock(sellerCss, `${selector}.cancel`)).toContain("color: #dc2626;");
    }
  });

  it("keeps the client avatar of the shared workbench lists", () => {
    const avatar = getCssBlock(sellerCss, ".ps-seller-workbench .acm-avatar");
    const avatarSmall = getCssBlock(sellerCss, ".ps-seller-workbench .acm-avatar-small");
    const clientCell = getCssBlock(sellerCss, ".ps-client-cell");
    const clientCellMain = getCssBlock(sellerCss, ".ps-client-cell-main");

    expect(avatar).toContain("display: inline-grid;");
    expect(avatar).toContain("border-radius: 50%;");
    expect(avatar).toContain("background: var(--primary);");
    expect(avatar).toContain("border: 2px solid transparent;");
    expect(avatar).toContain("letter-spacing: -.03em;");
    expect(avatarSmall).toContain("width: 34px;");
    expect(avatarSmall).toContain("height: 34px;");
    expect(avatarSmall).toContain("font-size: 11px;");
    expect(clientCell).toContain("display: flex;");
    expect(clientCell).toContain("gap: 10px;");
    expect(clientCellMain).toContain("flex-direction: column;");
  });

  it("opens seller order details from the list and keeps the focus of the shared rows", () => {
    // How each button of a row behaves is tested in seller-orders-screen.test.jsx; these styles are the shared rows'.
    const rowFocus = getCssBlock(sellerCss, ".ps-table tr.ps-order-row:focus-visible");

    expect(sellerPage).toContain("view: handleViewOrder,");
    expect(rowFocus).toContain("outline: 2px solid var(--cyan);");
    expect(rowFocus).toContain("background: rgba(6, 182, 212, 0.08);");
  });

  it("routes sensitive seller order actions through the authenticated server handler", () => {
    expect(sellerPage).toContain('adminApiFetch("/api/seller-orders"');
    expect(sellerPage).toContain('runSellerOrderAction("list"');
    expect(sellerPage).toContain('runSellerOrderAction("detail"');
    expect(sellerPage).toContain('runSellerOrderAction("cancel"');
    expect(sellerPage).toContain('runSellerOrderAction("send_to_designer"');
    expect(sellerPage).toContain('runSellerOrderAction("send_to_quote"');
    expect(sellerPage).toContain('runSellerOrderAction("archive"');
    expect(sellerPage).not.toContain("isDateFilterActive ? true");
    expect(sellerPage).not.toContain("SELLER_ORDERS_FETCH_LIMIT");
    expect(sellerPage).not.toContain("const filtered = useMemo");
    expect(sellerPage).not.toContain("const paginated =");
    expect(sellerPage).toContain("const [ordersTotal, setOrdersTotal] = useState(0);");
    // The server still returns recent_orders for other callers; the redesigned Sales page ignores it.
    expect(sellerPage).not.toContain("setRecentOrders");
    expect(sellerPage).toContain("const [sellerSummary, setSellerSummary] = useState(EMPTY_SELLER_SUMMARY);");
    // Both roles use the same pages; the first place of page 1 belongs to the "create order" card.
    expect(sellerPage).toContain("reserveFirstSlot,");
    expect(sellerOrderActionsHandler).toContain("reserveFirstSlot: payload.reserveFirstSlot === true,");
    expect(sellerOrderActionsHandler).toContain("pageSize: clampPageSize(payload.pageSize),");
    expect(sellerPage).toContain("search: debouncedSearch");
    expect(sellerPage).toContain("total={ordersTotal}");
    expect(sellerOrderActionsHandler).toContain("list: handleList");
    expect(sellerOrderActionsHandler).toContain("const SELLER_LIST_COLUMNS = [");
    expect(sellerOrderActionsHandler).toContain(".select(SELLER_LIST_SELECT, { count: \"exact\" })");
    expect(sellerOrderActionsHandler).not.toContain(".select(\"*\", { count: \"exact\" })");
    expect(sellerOrderActionsHandler).toContain("applySellerListFilters");
    expect(sellerOrderActionsHandler).toContain("recent_orders");
    expect(sellerOrderActionsHandler).toContain("summary: buildSummary");
    expect(viteConfig).toContain("import { handleSellerOrderAction } from './server/seller-order-actions-handler.js'");
    expect(viteConfig).toContain('createApiHandler("/api/seller-orders", handleSellerOrderAction)');
  });

  it("keeps seller order loading states stable and free of mojibake", () => {
    expect(sellerPage).not.toContain("Cargando Ã");
    expect(sellerPage).not.toContain("Cargando Ã³rdenes");
    expect(sellerPage).not.toContain("No hay Ã");
    expect(sellerPage).not.toContain("No hay Ã³rdenes");
    expect(sellerPage).not.toContain("Cargando Ordenes...");
    expect(sellerPage).toContain("const visibleOrdersLoadIdRef = useRef(0);");
    expect(sellerPage).toContain("const visibleOrdersLoadingRef = useRef(false);");
    expect(sellerPage).toContain("visibleOrdersLoadingRef.current = true;");
    expect(sellerPage).not.toContain("if (visibleOrdersLoadingRef.current) return;");
    expect(sellerPage).toContain("pendingSellerRealtimeChangesRef.current.set(key, {");
    expect(sellerPage).toContain("pendingSellerRealtimeChangesRef.current.clear();");
    expect(sellerPage).toContain("sellerRealtimeDrainRef.current = refreshSellerOrdersSilently;");
    expect(sellerPage).toContain("sellerRealtimeDrainRef.current?.({");
    expect(sellerPage).toContain("tables: new Set(queuedChanges.map((change) => change.table)),");
    expect(sellerPage).toContain("changes: queuedChanges,");
    expect(sellerPage).toContain('console.warn("No se pudo refrescar ordenes en segundo plano:"');
  });

  it("removes unused local legacy seller modals", () => {
    expect(sellerPage).not.toContain("function CreateOrderModal(");
    expect(sellerPage).not.toContain("function LegacyEditOrderModal");
    expect(sellerPage).not.toContain("function LegacyOrderDetailModal");
    expect(sellerPage).not.toContain("function TrackingLinkField");
    expect(sellerPage).not.toContain("const EMPTY_FORM");
    expect(sellerPage).not.toContain("function ProductionAreaSelect");
    expect(sellerPage).not.toContain("function Field(");
    expect(sellerPage).toContain('import SharedCreateOrderModal from "../components/orders/CreateOrderModal";');
    expect(sellerPage).not.toContain("function Modal(");
    expect(sellerPage).toContain('import SharedEditOrderModal from "../components/orders/EditOrderModal";');
    expect(sellerPage).toContain('import SharedOrderDetailModal from "../components/orders/OrderDetailModal";');
    expect(sellerPage).toContain('export { default as OrderDetailModal } from "../components/orders/OrderDetailModal";');
  });

  it("preserves the full details of the order in the modal", () => {
    // The columns of the list are tested in seller-orders-screen.test.jsx; the rest of the order lives in its detail.
    expect(orderDetailModal).toContain("{getOrderDescriptionText(order)}");
    expect(orderDetailModal).toContain('{ label: "Material", value: order.material');
  });

  it("removes the seller profile module (owner decision 2026-12-16)", () => {
    expect(sellerPage).not.toContain("SellerProfileModule");
    expect(existsSync(resolve("src/components/seller/SellerProfileModule.jsx"))).toBe(false);
  });
});

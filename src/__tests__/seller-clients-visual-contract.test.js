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

const getSourceSlice = (source, startToken, endToken) => {
  const start = source.indexOf(startToken);
  const end = source.indexOf(endToken, start);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  return source.slice(start, end);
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

  it("uses the Designer workbench header and compact metrics instead of the sidebar and greeting banner", () => {
    // Stage 1B (plan 20261216-seller-semiadmin-admin-modules): Sales looks like the Designer.
    expect(sellerPage).not.toContain("<Sidebar");
    expect(sellerPage).not.toContain("<GreetingBanner");
    expect(sellerPage).toContain('<div className="pd-root ps-seller-workbench">');
    expect(sellerPage).toContain("<WorkbenchTopbar");
    expect(sellerPage).toContain("title={`${sellerModuleTitle} — ${sellerDisplayName}`}");
    expect(sellerPage).toContain("onNewOrder={() => setShowCreate(true)}");
    expect(sellerPage).toContain('aria-label="Agregar cliente"');
    expect(sellerPage).toContain('<div className="pd-metrics" aria-busy={!ordersLoaded}>');
    expect(sellerPage).toContain("{sellerMetrics.map((metric) => <WorkbenchMetricCard key={metric.label} {...metric} />)}");
    for (const label of ["Pendientes", "En diseño", "En caja", "Devueltas"]) {
      expect(sellerPage).toContain(`label: "${label}"`);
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

  it("uses the order-management avatar pattern for seller client rows and cards", () => {
    const avatar = getCssBlock(sellerCss, ".ps-seller-workbench .acm-avatar");
    const avatarSmall = getCssBlock(sellerCss, ".ps-seller-workbench .acm-avatar-small");
    const clientCell = getCssBlock(sellerCss, ".ps-client-cell");
    const clientCellMain = getCssBlock(sellerCss, ".ps-client-cell-main");
    const avatarUsages = sellerPage.match(/className="acm-avatar acm-avatar-small"/g) || [];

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
    expect(sellerPage).toContain('import { getAvatarInitials } from "../utils/avatar-initials";');
    expect(sellerPage).toContain("{getAvatarInitials(o.client_name)}");
    // The table keeps the avatar; cards use the shared workbench card header (client icon + name), like the Designer.
    expect(avatarUsages.length).toBeGreaterThanOrEqual(1);
    expect(sellerPage).toContain("<OrderWorkbenchCard");
  });

  it("opens seller order details from rows while keeping row actions isolated", () => {
    const rowFocus = getCssBlock(sellerCss, ".ps-table tr.ps-order-row:focus-visible");

    expect(sellerPage).toContain("const isInteractiveOrderRowTarget = (target) => Boolean(");
    expect(sellerPage).toContain('target?.closest?.("button, a, input, select, textarea, [data-row-action]")');
    expect(sellerPage).toContain("const handleSellerOrderRowClick = useCallback((event, order) => {");
    expect(sellerPage).toContain("const handleSellerOrderRowKeyDown = useCallback((event, order) => {");
    expect(sellerPage).toContain('if (!["Enter", " "].includes(event.key)) return;');
    expect(sellerPage).toContain("handleViewOrder(order);");
    expect(sellerPage).toContain('className="row-hover ps-order-row"');
    expect(sellerPage).toContain("tabIndex={0}");
    expect(sellerPage).toContain("onClick={(event) => handleSellerOrderRowClick(event, o)}");
    expect(sellerPage).toContain("onKeyDown={(event) => handleSellerOrderRowKeyDown(event, o)}");
    expect(sellerPage).toContain("data-row-action");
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
    expect(sellerPage).toContain("responsiveCardPagination: true");
    expect(sellerPage).toContain("const responsiveSemiAdminCards = isSemiAdmin && viewMode === \"cards\";");
    expect(sellerPage).toContain("...(responsiveSemiAdminCards");
    expect(sellerPage).toContain("columns: cardGridColumns");
    expect(sellerPage).toContain("ref={cardGridRef}");
    expect(sellerPage).toContain("if (!isSemiAdmin || viewMode !== \"cards\") return undefined;");
    expect(sellerPage).toContain("if (!isSemiAdmin || viewMode !== \"cards\") return;");
    expect(sellerPage).toContain("new ResizeObserver(updateColumnCount)");
    expect(sellerPage).toContain("window.getComputedStyle(grid).gridTemplateColumns");
    expect(sellerPage).toContain("{(!isSemiAdmin || page === 1) && <WorkbenchCreateTile onCreate={() => setShowCreate(true)} />}");
    expect(sellerOrderActionsHandler).toContain("const responsiveMode = payload.responsiveCardPagination === true;");
    expect(sellerOrderActionsHandler).toContain("const pageSize = responsiveMode ? firstRange.pageSize : clampPageSize(payload.pageSize);");
    expect(sellerPage).toContain("search: debouncedSearch");
    expect(sellerPage).toContain("orders.map(o =>");
    expect(sellerPage).toContain("orders.map((o) =>");
    expect(sellerPage).toContain("resultCount={!ordersLoaded || ordersError ? 0 : ordersTotal}");
    expect(sellerOrderActionsHandler).toContain("list: handleList");
    expect(sellerOrderActionsHandler).toContain("const SELLER_LIST_COLUMNS = [");
    expect(sellerOrderActionsHandler).toContain(".select(SELLER_LIST_COLUMNS, { count: \"exact\" })");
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
    expect(sellerPage).toContain("Cargando órdenes...");
    expect(sellerPage).toContain("<OrderTableSkeletonRows columns={7} rows={SELLER_ORDER_PAGE_SIZE} />");
    expect(sellerPage).toContain("<WorkbenchOrderCardsSkeleton count={SELLER_CARD_PAGE_SIZE} />");
    expect(sellerPage).not.toContain("Cargando Ordenes...");
    expect(sellerPage).toContain("No hay órdenes disponibles");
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
    expect(sellerPage).toContain('import SharedCreateOrderModal, { Modal } from "../components/orders/CreateOrderModal";');
    expect(sellerPage).not.toContain("function Modal(");
    expect(sellerPage).toContain('import SharedEditOrderModal from "../components/orders/EditOrderModal";');
    expect(sellerPage).toContain('import SharedOrderDetailModal from "../components/orders/OrderDetailModal";');
    expect(sellerPage).toContain('export { default as OrderDetailModal } from "../components/orders/OrderDetailModal";');
  });

  it("keeps seller order tables compact while preserving full details in the modal", () => {
    // The recent-orders panel was removed with the dashboard (stage 1B); the orders table keeps its compact columns.
    expect(sellerPage).not.toContain('<thead><tr>{["Cliente", "Facturacion", "Estado", ""].map');
    const ordersTable = getSourceSlice(
      sellerPage,
      '<thead><tr>{["Cliente", "Facturación", "Estado", "Pago", "Tipo", "Fecha", "Acciones"].map',
      ") : loading ? ("
    );

    expect(ordersTable).not.toContain('"Descripcion"');
    expect(ordersTable).not.toContain('"Material"');
    expect(ordersTable).not.toContain('"ID"');
    expect(ordersTable).not.toContain("td-desc");
    expect(ordersTable).not.toContain("td-mat");
    expect(ordersTable).not.toContain("td-id");
    expect(ordersTable).toContain("td-invoice");
    expect(ordersTable).toContain("o.invoice_number");
    expect(ordersTable).toContain("colSpan={7}");

    expect(orderDetailModal).toContain("{getOrderDescriptionText(order)}");
    expect(orderDetailModal).toContain('{ label: "Material", value: order.material');
  });

  it("uses the shared returned-order indicator in the seller table and cards", () => {
    expect(sellerPage.match(/\{isReturnedOrder\(o\) && <ReturnedBadge compact \/>\}/g)).toHaveLength(2);
  });

  it("removes the seller profile module (owner decision 2026-12-16)", () => {
    expect(sellerPage).not.toContain("SellerProfileModule");
    expect(existsSync(resolve("src/components/seller/SellerProfileModule.jsx"))).toBe(false);
  });
});

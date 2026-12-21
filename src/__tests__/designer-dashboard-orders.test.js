import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const page = readFileSync(resolve("src/pages/page-designer.jsx"), "utf8");
const stylesheet = readFileSync(resolve("src/css-components/page-designer.css"), "utf8");
const typeFilterStylesheet = readFileSync(resolve("src/components/orders/DesignerOrderTypeFilter.css"), "utf8");
const dashboardStart = page.indexOf('{activeTab === "dashboard" && (');
const dashboard = page.slice(dashboardStart, page.indexOf("</main>", dashboardStart));
const workbenchStart = dashboard.indexOf('<section className="pq-section pd-dashboard-orders">');
const workbench = dashboard.slice(workbenchStart);

describe("Designer orders dashboard integration", () => {
  it("derives archive counters only from values initialized before the counters", () => {
    expect(page).toContain("const activeOrdersCountTab = activeDesignerOrders.length;");
    expect(page).toContain("const archivedOrdersCount = useMemo(() => orders.filter((order) => order.is_archived_designer).length, [orders]);");
    expect(page).toContain("const cancelledOrdersCount = useMemo(() => orders.filter((order) => isOrderStatus(order.status, ORDER_STATUS.CANCELLED)).length, [orders]);");
    expect(page).not.toContain("const activeOrders = useMemo(");
    expect(page).not.toContain("const archivedOrders = useMemo(");
    expect(page).not.toContain("const cancelledOrders = useMemo(");
  });

  it("renders one orders workbench without a separate recent orders section", () => {
    expect(workbenchStart).toBeGreaterThan(-1);
    expect(dashboard).not.toContain("pd-recent-section");
    expect((page.match(/className="pq-section pd-dashboard-orders"/g) || [])).toHaveLength(1);
    expect(page).not.toContain('{activeTab === "orders" && (');
  });

  it("removes the separate Mis Órdenes sidebar destination", () => {
    const sidebarStart = page.indexOf("<Sidebar");
    const menuStart = page.indexOf("menuItems={[", sidebarStart);
    const menuItems = page.slice(menuStart, page.indexOf("onLogout={handleLogout}", menuStart));

    expect(menuItems).not.toContain('id: "orders"');
    expect(menuItems).not.toContain("Mis Órdenes");
    expect(dashboard).not.toContain('className="pd-link-btn" onClick={() => setActiveTab("orders")}');
  });

  it("preserves the management filters, archive tabs, views, pagination and row actions", () => {
    // Stage 1A: the search row and the category tabs are the shared WorkbenchFilters; the Designer passes its
    // categories and its own quick filters as children.
    const filtersStart = workbench.indexOf("<WorkbenchFilters");
    const workbenchPanelStart = workbench.indexOf('<div className={`pp-workbench-panel');
    const filters = workbench.slice(filtersStart, workbenchPanelStart);
    const sharedFilters = readFileSync(resolve("src/components/workbench/WorkbenchFilters.jsx"), "utf8");
    const workbenchHeading = workbench.slice(workbenchPanelStart, workbench.indexOf('<div className="pp-workbench-body">', workbenchPanelStart));
    ["search={search}", "value={filterType}", "value={filterStatus}", "value={filterClient}"]
      .forEach((control) => expect(filters).toContain(control));
    expect(page).not.toContain("filterDate");
    expect(page).toContain("filterOverdue");
    expect(filters).not.toContain("<FilterSelect");
    expect(filters).toContain("Todas las fechas");
    expect(filters).toContain("Atrasadas");
    // ADR 0008 stage 3: the row layout comes from the section preset; Diseño uses the default "pd" one (search and
    // counter in the toolbar row, categories in the switch row). The rendered layout is covered in
    // workbench-components.test.jsx.
    expect(sharedFilters).toContain('pd: { row: "pd-filter-toolbar-row", switchRow: "pd-filter-switch-row", skeletonPrefix: "pd" }');
    expect(sharedFilters).toContain('section = "pd"');
    const searchRow = sharedFilters.slice(sharedFilters.indexOf("<div className={layout.row}>"), sharedFilters.indexOf("{layout.switchRow ?"));
    const switchRow = sharedFilters.slice(sharedFilters.indexOf("{layout.switchRow ?"));
    expect(searchRow).toContain("{searchField}");
    expect(sharedFilters).toContain('<label className="pp-filter-control pp-filter-search">');
    expect(searchRow).toContain("pp-filters-count");
    expect(switchRow).not.toContain("pp-filters-count");
    expect(filters).toContain("<DesignerOrderTypeFilter");
    expect(filters.match(/<DesignerQuickFilter/g)).toHaveLength(3);
    expect(filters).toContain('prefix="Estado"');
    expect(filters).toContain('prefix="Cliente"');
    expect(filters).toContain("scrollable");
    expect(switchRow).toContain("<div className={layout.switchRow}>{tabs}</div>");
    // ADR 0008: the category group is the shared WorkbenchCategoryTabs; the module's quick filters render after the
    // category buttons, inside the same group.
    const sharedTabs = readFileSync(resolve("src/components/workbench/WorkbenchCategoryTabs.jsx"), "utf8");
    expect(sharedFilters).toContain("<WorkbenchCategoryTabs");
    expect(sharedTabs).toContain('"pp-workbench-tabs"} role="group"');
    expect(sharedTabs.indexOf("{children}")).toBeGreaterThan(sharedTabs.indexOf("categories.map"));
    expect(filters.indexOf("<DesignerOrderTypeFilter")).toBeGreaterThan(filters.indexOf('label: "Devueltas"'));
    expect(filters.indexOf('prefix="Estado"')).toBeGreaterThan(filters.indexOf("<DesignerOrderTypeFilter"));
    expect(filters.indexOf('prefix="Cliente"')).toBeGreaterThan(filters.indexOf('prefix="Estado"'));
    expect(workbenchHeading).not.toContain('<div className="pp-workbench-tabs"');
    expect(workbenchHeading).toContain("<WorkbenchViewToggle mode={viewMode} onChange={setViewMode} />");
    ["id: \"all\"", "id: \"active\"", "id: \"archived\"", "id: \"cancelled\"", "id: \"returned\""]
      .forEach((category) => expect(filters).toContain(category));
    expect(filters).toContain("onCategoryChange={(category) => { setFilterArchive(category); setPage(1); }}");
    expect(workbench).toContain("<Pagination currentPage={safePage} totalPages={totalPages} onPageChange={setPage} />");
    expect(workbench).toContain("setEditingOrder(order)");
    expect(workbench).toContain("handleOpenSendToQuotation(order)");
    expect(workbench).toContain("handleOpenProductionAssignment(order)");
    expect(workbench).toContain("handleOpenArchiveOrder(order)");
    expect(workbench).toContain("<OrdersLoadError onRetry={fetchOrders} />");
  });

  it("places filters in a separate card above the workbench card", () => {
    // Stage 1A: the filter card is the shared WorkbenchFilters (its root is <div className="pp-filters">).
    const filtersStart = workbench.indexOf("<WorkbenchFilters");
    const panelStart = workbench.indexOf('<div className={`pp-workbench-panel');
    expect(filtersStart).toBeGreaterThanOrEqual(0);
    expect(panelStart).toBeGreaterThan(filtersStart);
    expect(workbench.slice(filtersStart, panelStart)).toMatch(/<\/WorkbenchFilters>\s*$/);
    expect(workbench.slice(panelStart)).not.toContain("<WorkbenchFilters");
    expect((workbench.match(/<WorkbenchFilters\b/g) || [])).toHaveLength(1);
    // ADR 0008 stage 3: the root is pp-filters plus the section's classes (none for Diseño).
    expect(readFileSync(resolve("src/components/workbench/WorkbenchFilters.jsx"), "utf8")).toContain('<div className={className ? `pp-filters ${className}` : "pp-filters"}>');
    expect(workbench).toContain("Todos los estados");
    expect(workbench).toContain("Todos los clientes");
    expect(workbench).toContain("resultCount={filteredOrders.length}");
  });

  it("styles the standalone filter card locally and keeps its responsive layout", () => {
    expect(stylesheet).toMatch(/\.pd-dashboard-orders\s*\{[^}]*margin-top:\s*26px/);
    expect(stylesheet).toMatch(/\.pd-dashboard-orders > \.pp-filters\s*\{[^}]*flex-wrap:\s*wrap/);
    expect(stylesheet).toMatch(/\.pd-dashboard-orders > \.pp-filters\s*\{[^}]*background:\s*#fff(?:fff)?/i);
    expect(stylesheet).not.toMatch(/\.pd-dashboard-orders \.pp-workbench-panel\s*\{[^}]*overflow:\s*visible/);
    expect(stylesheet).toContain("@media (max-width: 768px)");
  });

  it("preserves the archive switch button sizing while only moving its container", () => {
    expect(stylesheet).not.toMatch(/\.pd-dashboard-orders[^{}]*\.pp-workbench-tabs button\s*\{/);
  });

  it("places the Type trigger alongside switches and styles a compact popover", () => {
    expect(typeFilterStylesheet).toMatch(/\.pd-filter-switch-row\s*\{[^}]*display:\s*flex/);
    expect(typeFilterStylesheet).not.toMatch(/\.pd-quick-filter\s*\{[^}]*border-left:/);
    expect(typeFilterStylesheet).toMatch(/\.pd-quick-filter-popover\s*\{[^}]*width:\s*248px/);
    expect(typeFilterStylesheet).toMatch(/\.pd-quick-filter-options\.is-scrollable\s*\{[^}]*max-height:\s*220px/);
    expect(typeFilterStylesheet).toContain("max-width: 560px");
  });

  it("gives the all-status option the full row without changing the shared grid", () => {
    expect(typeFilterStylesheet).toMatch(
      /\.pd-dashboard-orders \.pd-quick-filter-options\[aria-label="Estado de la orden"\]\s*>\s*\.pd-quick-filter-option\[data-filter-value="all"\]\s*\{[^}]*grid-column:\s*1\s*\/\s*-1/s,
    );
    expect(typeFilterStylesheet).toMatch(/\.pd-dashboard-orders \.pd-quick-filter-options\s*\{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/s);
  });

  it("keeps Search compact and quick-filter buttons equal in size", () => {
    expect(stylesheet).toMatch(/\.pd-filter-toolbar-row\s*\{[^}]*display:\s*flex/);
    expect(stylesheet).toMatch(/\.pd-dashboard-orders \.pp-filters \.pp-filter-search\s*\{[^}]*flex:\s*1 1 480px/);
    expect(stylesheet).toMatch(/\.pd-dashboard-orders \.pp-filters \.pp-filter-search\s*\{[^}]*max-width:\s*480px/);
    expect(typeFilterStylesheet).toMatch(/\.pd-dashboard-orders \.pd-filter-switch-row\s*\{[^}]*justify-content:\s*flex-start/);
    expect(stylesheet).toMatch(/\.pd-filter-toolbar-row\s*\{[^}]*flex-wrap:\s*nowrap/);
    expect(stylesheet).not.toMatch(/\.pd-dashboard-orders \.pd-filter-toolbar-row\s*\{[^}]*flex-wrap:\s*wrap/);
    expect(stylesheet).toMatch(/\.pd-dashboard-orders \.pp-filters \.pp-filter-search\s*\{[^}]*min-width:\s*0/);
    expect(stylesheet).toMatch(/\.pd-dashboard-orders \.pp-filters \.pp-filters-count\s*\{[^}]*width:\s*auto/);
    expect(typeFilterStylesheet).toMatch(/\.pd-dashboard-orders \.pd-filter-switch-row\s*\{[^}]*width:\s*100%/);
    expect(typeFilterStylesheet).toMatch(/\.pd-quick-filter-trigger\s*\{[^}]*width:\s*150px/);
    expect(typeFilterStylesheet).toMatch(/\.pd-quick-filter-trigger\s*\{[^}]*min-height:\s*38px/);
    expect(typeFilterStylesheet).toMatch(/\.pd-filter-switch-row > \.pp-workbench-tabs\s*\{[^}]*align-items:\s*flex-start/);
    expect(typeFilterStylesheet).toMatch(/\.pd-filter-switch-row > \.pp-workbench-tabs > button:not\(\.pd-quick-filter-trigger\)\s*\{[^}]*height:\s*38px/);
    expect(typeFilterStylesheet).toMatch(/\.pd-quick-filter\s*\{[^}]*height:\s*38px/);
    expect(typeFilterStylesheet).toMatch(/\.pd-quick-filter-trigger\s*\{[^}]*height:\s*38px/);
    expect(typeFilterStylesheet).toMatch(/\.pd-dashboard-orders \.pd-filter-switch-row\s*\{[^}]*justify-content:\s*flex-start/);
    expect(typeFilterStylesheet).toMatch(/\.pd-filter-switch-row > \.pp-workbench-tabs\s*\{[^}]*width:\s*100%/);
    expect(typeFilterStylesheet).toMatch(/\.pd-filter-switch-row > \.pp-workbench-tabs\s*\{[^}]*max-width:\s*100%/);
    expect(typeFilterStylesheet).toMatch(/\.pd-filter-switch-row > \.pp-workbench-tabs\s*\{[^}]*border:\s*0/);
    expect(typeFilterStylesheet).toMatch(/\.pd-filter-switch-row > \.pp-workbench-tabs\s*\{[^}]*background:\s*transparent/);
    expect(typeFilterStylesheet).toMatch(/\.pd-filter-switch-row > \.pp-workbench-tabs\s*\{[^}]*gap:\s*8px/);
    expect(typeFilterStylesheet).toMatch(/\.pd-filter-switch-row > \.pp-workbench-tabs\s*\{[^}]*flex-wrap:\s*wrap/);
    expect(typeFilterStylesheet).toMatch(/\.pd-filter-switch-row > \.pp-workbench-tabs > button:not\(\.pd-quick-filter-trigger\)\s*\{[^}]*border-radius:\s*8px/);
    expect(typeFilterStylesheet).toMatch(/\.pd-filter-switch-row > \.pp-workbench-tabs > button:not\(\.pd-quick-filter-trigger\)\s*\{[^}]*background:\s*#f8fafc/);
    expect(typeFilterStylesheet).toMatch(/\.pd-filter-switch-row > \.pp-workbench-tabs > button:not\(\.pd-quick-filter-trigger\)::after\s*\{[^}]*display:\s*none/);
    expect(typeFilterStylesheet).toMatch(/\.pd-quick-filter-trigger\s*\{[^}]*border-radius:\s*8px/);
    expect(typeFilterStylesheet).toMatch(/\.pd-dashboard-orders \.pp-workbench-tabs \.pd-quick-filter-trigger\s*\{[^}]*border-radius:\s*8px/);
  });
});


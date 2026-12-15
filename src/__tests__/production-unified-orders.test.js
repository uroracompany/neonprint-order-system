import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const page = readFileSync(resolve("src/pages/page-production.jsx"), "utf8");
const styles = readFileSync(resolve("src/css-components/page-production.css"), "utf8");

describe("Production unified orders experience", () => {
  it("opens on the complete assigned-order workbench instead of a five-order dashboard", () => {
    expect(page.includes('const [activeTab, setActiveTab] = useState("orders")')).toBe(true);
    expect(page.includes("Todas las órdenes")).toBe(true);
    expect(page.includes("activeOrders.slice(0, 5)")).toBe(false);
    expect(page.includes("Órdenes Recientes")).toBe(false);
    expect(page.includes("filterProductionOrdersForRoleParticipation(orders, profileRole, user?.id)")).toBe(true);
  });

  it("places metrics, filters and the view switch in the Design page hierarchy", () => {
    const metricsIndex = page.indexOf('<div className="pp-metrics"', page.indexOf("export default function PageProduction()"));
    const filtersIndex = page.indexOf('<div className="pp-filters', metricsIndex);
    const headingIndex = page.indexOf('<div className="pp-workbench-heading">', filtersIndex);

    expect(metricsIndex).toBeGreaterThan(-1);
    expect(filtersIndex).toBeGreaterThan(metricsIndex);
    expect(headingIndex).toBeGreaterThan(filtersIndex);
    expect(page.includes('const [viewMode, setViewMode] = useState("cards")')).toBe(true);
    expect(page.includes('onClick={() => setViewMode("table")}')).toBe(true);
    expect(page.includes('onClick={() => setViewMode("cards")}')).toBe(true);
  });

  it("places the active and archived filters inside the filter container", () => {
    const filtersStart = page.indexOf('<div className="pp-filters');
    const workbenchStart = page.indexOf('className={`pp-workbench-panel', filtersStart);
    const filters = page.slice(filtersStart, workbenchStart);
    const workbenchToolsStart = page.indexOf('<div className="pp-workbench-tools">', workbenchStart);
    const workbenchBodyStart = page.indexOf('<div className="pp-workbench-body">', workbenchStart);
    const workbenchTools = page.slice(workbenchToolsStart, workbenchBodyStart);

    expect(filters).toContain('role="group" aria-label="Filtrar órdenes por archivo"');
    expect(filters).toContain('aria-pressed={filterArchive === "active"}');
    expect(filters).toContain('aria-pressed={filterArchive === "archived"}');
    expect(filters).toContain("{activeOrders.length}");
    expect(filters).toContain("{archivedOrders.length}");
    expect(filters).toContain('className="pp-production-filter-toolbar-row"');
    expect(filters).toContain('className="pp-production-filter-options-row"');
    expect(workbenchTools).not.toContain("Filtro de archivo de órdenes");
    expect(workbenchTools).toContain('onClick={() => setViewMode("cards")}');
  });

  it("makes only the card-mode workbench transparent and keeps filter rows responsive", () => {
    expect(page).toContain('className={`pp-workbench-panel${viewMode === "cards" ? " pp-workbench-panel--cards" : ""}`}');
    expect(styles).toMatch(/\.pp-workbench-panel--cards\s*\{[^}]*border:\s*none;[^}]*background:\s*transparent;[^}]*box-shadow:\s*none/s);
    expect(styles).toMatch(/\.pp-workbench-panel--cards\s*>\s*\.pp-workbench-heading\s*\{[^}]*margin-bottom:\s*16px;[^}]*background:\s*#ffffff/s);
    expect(styles).toMatch(/\.pp-workbench-panel--cards\s*>\s*\.pp-workbench-body\s*\{[^}]*background:\s*transparent/s);
    expect(styles).toMatch(/\.pp-production-filter-options-row\s*\{[^}]*display:\s*flex;[^}]*flex-wrap:\s*wrap/s);
    expect(styles).toMatch(/@media\s*\(max-width:\s*768px\)[\s\S]*?\.pp-production-filter-toolbar-row\s*\{[^}]*flex-wrap:\s*wrap/s);
  });

  it("styles only the Production table's horizontal scrollbar to match Design", () => {
    expect(page).toContain('className="pp-table-wrap pp-workbench-list"');
    expect(styles).toMatch(/\.pp-workbench-list\s*\{[^}]*overflow-x:\s*auto/s);
    expect(styles).toMatch(/\.pp-table-wrap\.pp-workbench-list\s*\{[^}]*scrollbar-width:\s*thin;[^}]*scrollbar-color:\s*#CBD5E1\s+transparent/s);
    expect(styles).toMatch(/\.pp-table-wrap\.pp-workbench-list::?-webkit-scrollbar\s*\{[^}]*width:\s*8px;[^}]*height:\s*8px/s);
    expect(styles).toMatch(/\.pp-table-wrap\.pp-workbench-list::?-webkit-scrollbar-track\s*\{[^}]*background:\s*transparent/s);
    expect(styles).toMatch(/\.pp-table-wrap\.pp-workbench-list::?-webkit-scrollbar-thumb\s*\{[^}]*background:\s*linear-gradient\(180deg, #94A3B8 0%, #64748B 100%\);[^}]*border-radius:\s*4px;[^}]*border:\s*2px solid transparent;[^}]*background-clip:\s*padding-box/s);
    expect(styles).toMatch(/\.pp-table-wrap\.pp-workbench-list::?-webkit-scrollbar-thumb:hover\s*\{[^}]*background:\s*linear-gradient\(180deg, #64748B 0%, #475569 100%\);[^}]*background-clip:\s*padding-box/s);
    expect(styles).toMatch(/\.pp-table-wrap\.pp-workbench-list::?-webkit-scrollbar-corner\s*\{[^}]*background:\s*transparent/s);
    expect(styles).not.toMatch(/(?:body|\.pp-root)\s*::-webkit-scrollbar/);
    expect(styles).not.toMatch(/(?:body|\.pp-root)\s*\{[^}]*overflow-x:\s*(?:auto|scroll)/s);
  });

  it("matches the Designer scrollbar only on the Production content scrollport", () => {
    expect(styles).toMatch(/\.pp-content\s*\{[^}]*overflow-y:\s*auto/s);
    expect(styles).toMatch(/\.pp-content\s*\{[^}]*scrollbar-width:\s*thin;[^}]*scrollbar-color:\s*#CBD5E1\s+transparent/s);
    expect(styles).toMatch(/\.pp-content::-webkit-scrollbar\s*\{[^}]*width:\s*8px;[^}]*height:\s*8px/s);
    expect(styles).toMatch(/\.pp-content::-webkit-scrollbar-track\s*\{[^}]*background:\s*transparent/s);
    expect(styles).toMatch(/\.pp-content::-webkit-scrollbar-thumb\s*\{[^}]*background:\s*linear-gradient\(180deg, #94A3B8 0%, #64748B 100%\);[^}]*border-radius:\s*4px;[^}]*border:\s*2px solid transparent;[^}]*background-clip:\s*padding-box/s);
    expect(styles).toMatch(/\.pp-content::-webkit-scrollbar-thumb:hover\s*\{[^}]*background:\s*linear-gradient\(180deg, #64748B 0%, #475569 100%\);[^}]*background-clip:\s*padding-box/s);
    expect(styles).toMatch(/\.pp-content::-webkit-scrollbar-corner\s*\{[^}]*background:\s*transparent/s);
    expect(styles).toMatch(/\.pp-workbench-list\s*\{[^}]*overflow-x:\s*auto/s);
    expect(styles).toMatch(/\.pp-table-wrap\.pp-workbench-list::-webkit-scrollbar-thumb\s*\{[^}]*linear-gradient\(180deg, #94A3B8 0%, #64748B 100%\)/s);
    expect(styles).not.toMatch(/(?:body|\.pp-root)\s*::-webkit-scrollbar/);
  });

  it("matches the Designer background and the reference order-card scale", () => {
    const mainStart = styles.lastIndexOf(".pp-main {");
    const mainRule = styles.slice(mainStart, styles.indexOf("}", mainStart) + 1);

    expect(mainRule).toMatch(/radial-gradient\(circle at top left, rgba\(139, 92, 246, 0\.10\) 0%, rgba\(139, 92, 246, 0\) 28%\)/);
    expect(mainRule).toMatch(/radial-gradient\(circle at top right, rgba\(6, 182, 212, 0\.10\) 0%, rgba\(6, 182, 212, 0\) 30%\)/);
    expect(mainRule).toMatch(/linear-gradient\(180deg, #f7f8fc 0%, var\(--pp-bg\) 34%, #edf1f8 100%\)/);
    expect(styles).toMatch(/\.pp-cards-grid\s*\{[^}]*grid-template-columns:\s*repeat\(auto-fill,\s*minmax\(280px,\s*340px\)\);[^}]*gap:\s*20px;[^}]*padding:\s*0 20px 20px/s);
    expect(styles).toMatch(/\.pp-order-card\s*\{[^}]*display:\s*flex;[^}]*min-height:\s*212px;[^}]*flex-direction:\s*column;[^}]*overflow:\s*hidden;[^}]*padding:\s*0;[^}]*border-radius:\s*14px/s);
    expect(styles).toMatch(/\.pp-order-card-fields\s*\{[^}]*display:\s*grid;[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/s);
    expect(styles).toMatch(/\.pp-order-card \.pp-client-cell-main strong\s*\{[^}]*font-size:\s*16px;[^}]*font-weight:\s*700/s);
    expect(styles).toMatch(/\.pp-order-card \.pp-badge\s*\{[^}]*padding:\s*6px 12px;[^}]*font-size:\s*13px/s);
    expect(styles).toMatch(/\.pp-order-card-action-buttons \.table-action-btn\s*\{[^}]*width:\s*44px;[^}]*height:\s*44px;[^}]*padding:\s*0/s);
    expect(styles).toMatch(/@media\s*\(max-width:\s*768px\)[\s\S]*?\.pp-cards-grid\s*\{[^}]*grid-template-columns:\s*1fr/s);
  });

  it("presents Production cards with the requested fields and left-side text action", () => {
    const cardStart = page.indexOf('<div key={order.id} className="pp-order-card"');
    const cardEnd = page.indexOf("\n                    })}", cardStart);
    expect(cardStart).toBeGreaterThanOrEqual(0);
    expect(cardEnd).toBeGreaterThan(cardStart);
    const card = page.slice(cardStart, cardEnd);

    expect(page).toContain('  getProductionFiles,');
    expect(page).toContain('const [productionProfileNames, setProductionProfileNames] = useState({})');
    expect(page).toContain('const productionProfileIdsKey = [...new Set(paginatedOrders.flatMap((order) => (');
    expect(page).toContain('getProductionFiles(order).length');
    expect(card).not.toContain("acm-avatar");
    expect(card).not.toContain("pp-order-card-date");
    expect(card).toContain('className="pp-order-card-fields"');
    expect(card).toContain('Icons.Package className="pp-order-card-icon"');
    expect(card).toContain('className="pp-order-card-field-label">Tipo</span>');
    expect(card).toContain('productionProfileNames[order.designer_id] || "Sin asignar"');
    // Ownership comes from the per-area/per-file model, never the legacy column.
    expect(card).not.toContain("order.production_id");
    expect(page).not.toContain("order.production_id");
    expect(page).toContain("const assigneeSummary = getAssigneeSummary(order);");
    expect(card).toContain("{assigneeSummary}");
    expect(page).toContain("getProductionCardAssignees(order, user?.id)");
    expect(card).toContain("Ver equipo en la orden");
    // Identity: order code, delivery date and description.
    expect(card).toContain('<span className="pp-order-card-code">Orden {orderCode}</span>');
    expect(page).toContain("const delivery = getProductionDeliveryInfo(order);");
    expect(card).toContain("{delivery.label}");
    expect(card).toContain('className="pp-order-card-description"');
    expect(card).toContain('className="pp-order-card-footer"');
    expect(card).toContain('className="pp-order-card-action-buttons"');
    expect(card).toContain('className={`table-action-btn play ${isOrderStatus(order.status, ORDER_STATUS.IN_TERMINATION) ? "completed" : ""}`}');
    expect(card).toContain('className="table-action-btn archive"');
    expect(card).toContain('className="table-action-btn unarchive"');
    const viewButton = card.match(/<button[\s\S]*?className="pp-order-card-view"[\s\S]*?<\/button>/)?.[0] || "";
    expect(viewButton).toMatch(/className="pp-order-card-view"[\s\S]*?onClick=\{event => \{ event\.stopPropagation\(\); handleViewOrder\(order\); \}\}[\s\S]*?title="Ver orden"[\s\S]*?aria-label=\{`Ver orden \$\{orderCode\} de \$\{order\.client_name \|\| "cliente sin nombre"\}`\}[\s\S]*?>\s*Ver orden\s*<Icons\.Eye aria-hidden="true" \/>/);
    expect(styles).toMatch(/\.pp-order-card-view\s*\{[^}]*display:\s*inline-flex;[^}]*align-items:\s*center;[^}]*gap:\s*6px/s);
    expect(card.indexOf('className="pp-order-card-view"')).toBeLessThan(card.indexOf('className="pp-order-card-action-buttons"'));
  });

  it("removes the text navigation and retains compact notification and profile controls", () => {
    expect(page.includes('className="pp-main-nav"')).toBe(false);
    expect(page.includes('activeTab === "notifications"')).toBe(false);
    expect(page.includes("DesignerNotificationsModule")).toBe(false);
    expect(page.includes("<NotificationCenter")).toBe(true);
    expect(page.includes('pp-profile-btn')).toBe(true);
    expect(page.includes('onClick={() => setActiveTab((current) => current === "profile" ? "orders" : "profile")}')).toBe(true);
  });

  it("matches the Design header, logo and metric-card geometry without changing KPI values", () => {
    const styleStart = styles.lastIndexOf(".pp-root {");
    const fidelityStyles = styles.slice(styleStart);
    const desktopStyles = fidelityStyles.slice(0, fidelityStyles.indexOf("@media"));

    expect(page.includes("<h2>Producción — {productionUserName}</h2>")).toBe(true);
    expect(page.includes('<span className="pp-header-date">{dateStr}</span>')).toBe(true);
    expect(desktopStyles).toMatch(/\.pp-header\s*\{[^}]*height:\s*62px;[^}]*padding:\s*0 26px;/s);
    expect(desktopStyles).toMatch(/\.pp-header-logo\s*\{[^}]*width:\s*40px;[^}]*height:\s*40px;[^}]*border-radius:\s*50%/s);
    expect(desktopStyles).toMatch(/\.pp-header-title-group\s*\{[^}]*gap:\s*10px/s);
    expect(desktopStyles).toMatch(/\.pp-metrics\s*\{[^}]*grid-template-columns:\s*repeat\(4,\s*minmax\(0,\s*1fr\)\)[^}]*gap:\s*14px;[^}]*margin-bottom:\s*28px/s);
    expect(desktopStyles).toMatch(/\.pp-card\s*\{[^}]*display:\s*flex;[^}]*min-height:\s*112px;[^}]*align-items:\s*center;[^}]*gap:\s*16px;[^}]*padding:\s*16px 20px/s);
    expect(desktopStyles).toMatch(/\.pp-card-icon\s*\{[^}]*width:\s*48px;[^}]*height:\s*48px;[^}]*margin:\s*0/s);
    expect(desktopStyles).toMatch(/\.pp-card-glow\s*\{[^}]*display:\s*none/s);
    expect(desktopStyles).toMatch(/\.pp-card-value\s*\{[^}]*font-size:\s*28px;[^}]*font-weight:\s*700/s);
    expect(desktopStyles).toMatch(/\.pp-card-label\s*\{[^}]*font-size:\s*13px;[^}]*font-weight:\s*700/s);
    expect(desktopStyles).toMatch(/\.pp-card-sub\s*\{[^}]*font-size:\s*11px;[^}]*font-weight:\s*500/s);
    expect(desktopStyles).toMatch(/\.pp-content\s*\{[^}]*display:\s*flex;[^}]*flex-direction:\s*column;[^}]*padding:\s*54px 26px 26px/s);
    expect(desktopStyles).toMatch(/\.pp-filters\s*\{[^}]*margin-top:\s*26px;[^}]*margin-bottom:\s*22px/s);
    expect(styles).not.toMatch(/\.pp-header-date\s*\{[^}]*display:\s*none/s);
    expect(fidelityStyles).toMatch(/@media\s*\(max-width:\s*1100px\)[\s\S]*?\.pp-metrics\s*\{[^}]*repeat\(2,\s*minmax\(0,\s*1fr\)\)/s);
    expect(fidelityStyles).toMatch(/@media\s*\(max-width:\s*560px\)[\s\S]*?\.pp-metrics\s*\{[^}]*grid-template-columns:\s*1fr/s);
    expect(page).toContain('label: "Producción", value: activeOrders.filter(o => isOrderStatus(o.status, ORDER_STATUS.IN_PRODUCTION)).length');
  });

  it("uses the shared modal shell while keeping production controls and the final-file dialog", () => {
    const detail = page.slice(page.indexOf("export function OrderDetailModal("), page.indexOf("const getInitials"));

    expect(detail.includes("<Modal")).toBe(true);
    expect(detail.includes('className="production-order-detail-drawer"')).toBe(true);
    [
      "update_production_file_status",
      "will_complete_production_order",
      "ProductionFileTransferModal",
      "showLastFileConfirm",
      "pendingTransferReceipts",
      "OrderReviewCard",
    ].forEach((feature) => expect(detail.includes(feature)).toBe(true));
  });

  it("styles the unified layout and detail modal responsively with visible keyboard focus", () => {
    expect(/\.ps-modal\.production-order-detail-drawer\s*\{[^}]*height:\s*100dvh/s.test(styles)).toBe(true);
    expect(/\.pp-header-actions \.pp-refresh-btn:focus-visible,[\s\S]*?outline:/s.test(styles)).toBe(true);
  });
});

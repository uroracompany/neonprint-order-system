import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const page = readFileSync(resolve("src/pages/page-designer.jsx"), "utf8");
const css = readFileSync(resolve("src/css-components/page-designer.css"), "utf8");
const sellerCss = readFileSync(resolve("src/css-components/page-seller.css"), "utf8");
const quoteCss = readFileSync(resolve("src/css-components/page-quote.css"), "utf8");
// Stage 1A: the card markup lives in the shared workbench card; the Designer composes it with its fields and actions.
// ADR 0008 stage 4: OrderWorkbenchCard fills the base WorkbenchCard (markup, fields and actions live there).
const baseCardSource = readFileSync(resolve("src/components/workbench/WorkbenchCard.jsx"), "utf8");
const orderCardSource = readFileSync(resolve("src/components/workbench/OrderWorkbenchCard.jsx"), "utf8");
const cardSource = baseCardSource + "\n" + orderCardSource;
const baseCardComponent = baseCardSource.slice(baseCardSource.indexOf("export default function WorkbenchCard"), baseCardSource.indexOf("export function WorkbenchCardField"));
const orderCardComponent = orderCardSource.slice(orderCardSource.indexOf("export default function OrderWorkbenchCard"), orderCardSource.indexOf("export function WorkbenchCreateTile"));
const cardComponent = baseCardComponent + orderCardComponent;
const designerCard = page.slice(page.indexOf("<OrderWorkbenchCard"), page.indexOf("</WorkbenchCardActions>"));
const card = cardComponent + designerCard;

function rule(selector, source = css) {
  const escaped = selector.replaceAll(".", "\\.");
  const cleanSource = source.replace(/\/\*[\s\S]*?\*\//g, "");
  const match = cleanSource.match(new RegExp("(?:^|})\\s*(?:\\.pd-root\\s+)?" + escaped + "\\s*\\{([^}]*)\\}", "m"));
  expect(match, "Missing CSS rule: " + selector).not.toBeNull();
  return match[1];
}

describe("Designer order Cards", () => {
  it("defaults to Cards while retaining the table toggle", () => {
    expect(page).toMatch(/const \[viewMode, setViewMode\] = useState\("cards"\);/);
    // ADR 0008: the table/cards switch is the shared WorkbenchViewToggle.
    expect(page).toContain("<WorkbenchViewToggle mode={viewMode} onChange={setViewMode} />");
    const toggle = readFileSync(resolve("src/components/workbench/WorkbenchViewToggle.jsx"), "utf8");
    expect(toggle).toContain('{ mode: "table", title: "Vista de tabla"');
    expect(toggle).toContain('{ mode: "cards", title: "Vista de tarjetas"');
    expect(toggle).toContain("onClick={() => onChange(option)}");
    expect(page).toMatch(/<div className="ps-cards-grid"[^>]*ref=\{cardGridRef\}/);
  });

  it("keeps the order header, information fields and actions organized", () => {
    expect(cardComponent).toContain('className="ps-order-card-header"');
    expect(cardComponent).toContain('className="ps-order-card-fields"');
    expect(cardComponent).toContain(': "ps-order-card-actions"}');
    expect(page).toContain("<OrderWorkbenchCard");
    expect(cardComponent).toContain('const clientName = order?.client_name || "Sin cliente";');
    expect(baseCardComponent).toMatch(/ps-order-card-title-row[\s\S]*?ps-order-card-client-name" title=\{title\}>\s*\{title\}[\s\S]*?ps-order-card-status-item">\s*\{status\}/);
    expect(baseCardComponent).toMatch(/ps-order-card-id-row[\s\S]*?<strong className="ps-order-card-id">\{idLabel\}<\/strong>/);
    expect(orderCardComponent).toContain("title={clientName}");
    expect(orderCardComponent).toContain("status={<StatusBadge status={order?.status}");
    expect(orderCardComponent).toContain("idLabel={`Orden #${order?.id?.slice(0, 8).toUpperCase()}`}");
    const fields = [...designerCard.matchAll(/<WorkbenchCardField icon=\{Icons\.\w+\} label=(?:\{([^}]+\))\}|"([^"]+)")>/g)].map((m) => m[1] || m[2]);
    // The first field says "Vendedor" only when a seller exists; otherwise "Creada por" (F1-11).
    expect(fields).toEqual(["getOrderOriginLabel(order)", "Tipo", "Archivos", "Entrega"]);
    expect(page).toMatch(/import \{[^}]*\bgetOrderOriginLabel\b[^}]*\} from "\.\.\/utils\/constants"/);
    // The voucher is shown apart from the production files count: blue when present, neutral gray when absent.
    const voucherBadge = /\{getPreviewImage\(order\)\s*\?\s*<span className="acm-badge info" title="Voucher adjunto">\+ Voucher<\/span>\s*:\s*<span className="acm-badge neutral">Sin voucher<\/span>\}/;
    expect(card).toMatch(voucherBadge);
    expect([...page.matchAll(new RegExp(voucherBadge.source, "g"))]).toHaveLength(2);
  });

  it("shows seven field icons and excludes avatar, phone and creation date", () => {
    for (const icon of ["User", "Hash"]) {
      expect(cardComponent).toContain('<Icons.' + icon + ' className="ps-order-card-icon" aria-hidden="true" />');
    }
    expect(cardComponent.match(/className="ps-order-card-icon"/g)).toHaveLength(2);
    const fieldIcons = [...designerCard.matchAll(/<WorkbenchCardField icon=\{Icons\.(\w+)\}/g)].map((m) => m[1]);
    expect(fieldIcons).toEqual(["Users", "Package", "Paperclip", "Calendar"]);
    expect(cardSource).toContain('createElement(icon, { className: "ps-order-card-icon", "aria-hidden": "true" })');
    expect(card).not.toContain("acm-avatar");
    expect(card).not.toContain("client_contact");
    expect(card).not.toContain("order.created_at");
    expect(card).toContain("order.delivery_date");
    expect(card).toContain("T12:00:00");
    expect(card).toContain('toLocaleDateString("es-DO")');
    expect(card).toContain("Sin fecha");
    expect(page).toContain("sellerNames[order.seller_id] || sellerNames[order.created_by]");
    expect(page).toContain('from "../services/profilesService"');
    expect(page).toContain("listProfileNames(sellerIds)");
    expect(page).not.toContain('.from("profiles")');
  });

  it("preserves card actions, permission gates and copy-link action", () => {
    const actions = designerCard.slice(designerCard.indexOf("<WorkbenchCardActions"));
    const viewButton = cardSource.match(/<button className="card-action-btn view-text"[\s\S]*?<\/button>/)?.[0] || "";
    expect(viewButton).toMatch(/className="card-action-btn view-text" \{\.\.\.viewButtonProps\} onClick=\{\(event\) => \{ event\.stopPropagation\(\); onView\?\.\(event\); \}\} title="Ver orden" aria-label="Ver orden">[\s\S]*?<span className="ps-order-card-view-label">Ver orden<\/span>\}\s*<Icons\.Eye aria-hidden="true" \/>/);
    // Diseño uses the default ("pd") section, which wraps the label.
    expect(cardSource).toContain('section = "pd"');
    expect(actions).toContain("onView={() => handleViewOrder(order)}");
    expect(actions).toContain('viewButtonProps={{ "data-designer-order-open": order.id }}');
    expect(css).toMatch(/\.pd-dashboard-orders \.ps-order-card-actions \.card-action-btn\.view-text\s*\{[^}]*display:\s*inline-flex;[^}]*align-items:\s*center;[^}]*gap:\s*6px/s);
    for (const permission of ["canEditDesignerFullOrder(order, user?.id)", "canDesignerSendInternalOrderToQuote(order, user?.id)", "canDesignerRouteInternalOrderToProduction(order, user?.id)", "canDesignerReturnInternalOrderToSales(order, user?.id)", "_canArchiveDesignerOrder(order)"]) {
      expect(actions).toContain(permission);
    }
    expect(page).toMatch(/<OrderTrackingLink orderId=\{order\.id\} trackingToken=\{order\.tracking_token\} compact \/>/);
    expect(page).toContain("event.stopPropagation(); setEditingOrder(order)");
  });

  it("keeps fields divider-free and responsive", () => {
    expect(rule(".pd-dashboard-orders .ps-order-card-field")).not.toMatch(/border-(?:right|bottom)\s*:/);
    const fieldRules = [...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, selector]) =>
      [".ps-order-card-fields", ".ps-order-card-field", ".ps-order-card-value", ".ps-order-card-icon"].some((fieldSelector) => selector.includes(fieldSelector)),
    );
    fieldRules.forEach(([, selector, declarations]) => {
      for (const scopedSelector of selector.split(",")) {
        expect(scopedSelector.trim()).toMatch(/^(?:\.pd-root\s+)?\.pd-dashboard-orders\b/);
      }
      if (selector.includes(".pd-dashboard-orders .ps-order-card-field:first-child")) {
        expect(declarations).toMatch(/border-right:\s*none/i);
      } else {
        expect(declarations).not.toMatch(/border-(?:right|bottom)\s*:/i);
      }
    });
    expect(rule(".pd-dashboard-orders .ps-order-card-fields")).toMatch(/grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)/);
    expect(css).toMatch(/@media\s*\(max-width:\s*480px\)[\s\S]*?\.pd-dashboard-orders\s+\.ps-order-card-fields[\s\S]*?grid-template-columns:\s*minmax\(0,\s*1fr\)/);
    expect(css).toMatch(/\.pd-dashboard-orders\s+\.ps-order-card:hover\s*\{[^}]*transform:\s*none/s);
    expect(rule(".pd-dashboard-orders .ps-order-card-action-buttons")).toMatch(/margin-left:\s*auto/);
    const gridRule = css.match(/\.ps-cards-grid\s*\{([^}]*)\}/)?.[1] || "";
    expect(gridRule).toMatch(/justify-content:\s*start/);
  });

  it("lets scoped Designer order cards shrink below 250px while capped at 280px", () => {
    const gridRule = css.match(/\.ps-cards-grid\s*\{([^}]*)\}/)?.[1] || "";
    expect(gridRule).toMatch(/grid-template-columns:\s*repeat\(auto-fill,\s*minmax\(min\(264px,\s*100%\),\s*1fr\)\)/);
    const orderCardRule = rule(".pd-dashboard-orders .ps-order-card");
    expect(orderCardRule).toMatch(/max-width:\s*(?:280|340)px/);
    expect(orderCardRule).toMatch(/min-width:\s*0(?:px)?\b/);
    expect(orderCardRule).not.toMatch(/(?:^|[;\s])width\s*:/);
    expect(orderCardRule).not.toMatch(/min-width:\s*(?!0(?:px)?\b)[1-9]\d*px/);
  });

  it("keeps the eye-only view action and utility actions on one row", () => {
    const orderCardRule = rule(".pd-dashboard-orders .ps-order-card");
    expect(orderCardRule).toMatch(/container-type:\s*inline-size/);
    expect(orderCardRule).toMatch(/container-name:\s*designer-order-card/);

    const footerRule = rule(".pd-dashboard-orders .ps-order-card-actions");
    expect(footerRule).toMatch(/display:\s*flex/);
    expect(footerRule).toMatch(/align-items:\s*center/);
    expect(footerRule).toMatch(/flex-wrap:\s*nowrap/);
    expect(footerRule).toMatch(/gap:\s*4px/);
    expect(footerRule).toMatch(/padding-right:\s*12px/);
    expect(footerRule).toMatch(/padding-left:\s*12px/);

    const utilityRule = rule(".pd-dashboard-orders .ps-order-card-action-buttons");
    expect(utilityRule).toMatch(/display:\s*flex/);
    expect(utilityRule).toMatch(/flex-wrap:\s*nowrap/);
    expect(utilityRule).toMatch(/align-items:\s*center/);
    expect(utilityRule).toMatch(/gap:\s*4px/);
    expect(utilityRule).toMatch(/min-width:\s*0(?:px)?\b/);
    expect(utilityRule).toMatch(/max-width:\s*100%/);
    expect(utilityRule).toMatch(/margin-left:\s*auto/);
    expect(utilityRule).toMatch(/padding-left:\s*0/);

    expect(css).toMatch(/\.pd-root\s+\.ps-order-card-actions\s+\.card-action-btn,\s*\.pd-root\s+\.ps-order-card-actions\s+\.order-tracking-link__compact-button\s*\{[^}]*width:\s*36px;[^}]*height:\s*36px/s);

    const primaryRule = rule(".ps-order-card-actions .card-action-btn.view-text");
    expect(primaryRule).toMatch(/width:\s*36px/);
    expect(primaryRule).toMatch(/min-width:\s*36px/);
    expect(primaryRule).toMatch(/padding:\s*0/);
    expect(css).toMatch(/\.pd-dashboard-orders\s+\.ps-order-card-actions\s+\.ps-order-card-view-label\s*\{[^}]*display:\s*none/s);
    const normalCardContentWidth = 280 - (2 * 12) - 2;
    const primaryAndThreeIconsMinimum = 36 + 4 + (3 * 36) + (2 * 4);
    expect(primaryAndThreeIconsMinimum).toBeLessThanOrEqual(normalCardContentWidth);

    // The action row never wraps or needs a label-to-icon breakpoint.
    expect(css).not.toMatch(/\.ps-order-card-action-buttons\s*\{[^}]*flex-wrap:\s*wrap/);
    expect(css).toMatch(/@container\s+designer-order-card\s*\(max-width:\s*250px\)/);

    const mobileFooterRule = css.match(/@media\s*\(max-width:\s*480px\)[\s\S]*?\.pd-dashboard-orders\s+\.ps-order-card-actions\s*\{([^}]*)\}/)?.[1] || "";
    expect(mobileFooterRule).toMatch(/display:\s*flex/);
    expect(mobileFooterRule).toMatch(/flex-wrap:\s*nowrap/);
  });

  it("keeps Designer field icons left of vertically stacked field text", () => {
    const field = rule(".pd-dashboard-orders .ps-order-card-field");
    const content = rule(".pd-dashboard-orders .ps-order-card-field-content");
    expect(field).toMatch(/display:\s*flex/i);
    expect(field).toMatch(/flex-direction:\s*row/i);
    expect(field).toMatch(/align-items:\s*flex-start/i);
    expect(field).toMatch(/gap:\s*8px/i);
    expect(content).toMatch(/display:\s*flex/i);
    expect(content).toMatch(/flex-direction:\s*column/i);
    expect(content).toMatch(/align-items:\s*flex-start/i);
    expect(content).toMatch(/gap:\s*4px/i);
  });

  it("slightly enlarges all card text only in Designer", () => {
    const sizes = [
      [".pd-dashboard-orders .ps-order-card-client-name", 14],
      [".pd-dashboard-orders .ps-order-card-header .ps-order-card-id", 12],
      [".pd-dashboard-orders .ps-order-card-field-label", 12],
      [".pd-dashboard-orders .ps-order-card-value", 13],
      [".pd-dashboard-orders .ps-order-card .acm-badge", 11],
      [".pd-dashboard-orders .ps-order-card-actions .card-action-btn.view-text", 12],
    ];
    for (const [selector, size] of sizes) expect(rule(selector)).toContain("font-size: " + size + "px");
    expect(rule(".ps-order-card .acm-badge")).toMatch(/font-size:\s*10px/);
    expect(rule(".ps-order-card-field-label", sellerCss)).toMatch(/font-size:\s*10px/);
    expect(rule(".pq-root .ps-order-card-field-label", quoteCss)).toMatch(/font-size:\s*10px/);
    expect(rule(".pq-root .ps-order-card .acm-badge", quoteCss)).toMatch(/font-size:\s*10px/);
  });
});

describe("Designer card overdue presentation", () => {
  const pageSrc = page;
  const cssSrc = css;

  it("keeps the overdue pill out of the card header and shows it only in the detail modal", () => {
    const headerStart = cardSource.indexOf('className="ps-order-card-header"');
    const headerEnd = cardSource.indexOf('<div className="ps-order-card-fields">', headerStart);
    expect(headerStart).toBeGreaterThan(-1);
    expect(cardSource.slice(headerStart, headerEnd)).not.toMatch(/<StatusBadge[^>]*\border=\{order\}/);
    expect(orderCardSource).not.toMatch(/<StatusBadge[^>]*\border=\{order\}/);
    expect(pageSrc).toMatch(/<StatusBadge status=\{order\.status\} className="acm-badge" bordered order=\{order\} \/>/);
  });

  it("paints an overdue delivery date red on the card", () => {
    expect(pageSrc).toMatch(/ps-order-card-delivery\$\{isOrderOverdue\(order\) \? " is-overdue" : ""\}/);
    expect(cssSrc).toMatch(/\.pd-root \.ps-order-card-delivery\.is-overdue\s*\{[^}]*color:\s*#b91c1c/);
  });
});

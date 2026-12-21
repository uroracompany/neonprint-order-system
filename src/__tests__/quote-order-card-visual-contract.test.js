import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const quotePage = readFileSync(resolve("src/pages/page-quote.jsx"), "utf8");
const quoteCss = readFileSync(resolve("src/css-components/page-quote.css"), "utf8");
const designerCss = readFileSync(resolve("src/css-components/page-designer.css"), "utf8");

function latestRule(selector, source = quoteCss) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const rules = [...source.matchAll(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`, "g"))];
  expect(rules, `Missing CSS rule: ${selector}`).not.toHaveLength(0);
  return rules.at(-1)[1];
}

describe("tarjetas de órdenes de Caja", () => {
  it("matches Designer's view button sizing and typography", () => {
    const quoteButton = latestRule(".pq-root .ps-order-card-actions .card-action-btn.view-text");
    const designerButton = latestRule(".ps-order-card-actions .card-action-btn.view-text", designerCss);
    // The narrow-card @container override also targets this selector (label hidden, icon-only),
    // so check the base declaration across every rule for the selector, not only the last one.
    const designerDashboardButton = [...designerCss.matchAll(/\.pd-dashboard-orders \.ps-order-card-actions \.card-action-btn\.view-text\s*\{([^}]*)\}/g)]
      .map((match) => match[1]).join("\n");

    for (const declaration of ["min-width: 86px", "padding: 0 12px", "font-weight: 700"]) {
      expect(quoteButton).toContain(declaration);
      expect(designerButton).toContain(declaration);
    }
    expect(designerDashboardButton).toContain("font-size: 12px");
    expect(quoteButton).toContain("font-size: 12px");
    expect(quoteButton).toMatch(/height:\s*36px/);
    expect(quoteButton).toMatch(/border-radius:\s*10px/);
    expect(quoteButton).toMatch(/flex:\s*0\s+0\s+auto/);
    expect(quoteButton).toMatch(/background:\s*(?:#0f1e40|var\(--pd-primary,\s*#0f1e40\))/);
    expect(quoteButton).toMatch(/color:\s*#fff/);
  });

  it("keeps the view action left and secondary actions right, including when they wrap", () => {
    const actions = latestRule(".pq-root .ps-order-card-actions");
    const actionButtons = latestRule(".pq-root .ps-order-card-action-buttons");
    // ADR 0008 stage 4: the view button is the shared WorkbenchCardActions one, in its Caja ("pq") form.
    const sharedCard = readFileSync(resolve("src/components/workbench/WorkbenchCard.jsx"), "utf8");
    const viewButton = sharedCard.match(/<button className="card-action-btn view-text"[\s\S]*?<\/button>/)?.[0] || "";

    expect(actions).toMatch(/justify-content:\s*space-between/);
    expect(actions).toMatch(/flex-wrap:\s*wrap/);
    expect(quoteCss).toMatch(/\.pq-root \.ps-order-card-actions \.card-action-btn\.view-text\s*\{[^}]*flex:\s*0\s+0\s+auto/s);
    expect(quotePage).toContain('<WorkbenchCardActions section="pq" onView={() => handleViewOrder(order)}>');
    expect(viewButton).toMatch(/<button className="card-action-btn view-text" \{\.\.\.viewButtonProps\} onClick=\{\(event\) => \{ event\.stopPropagation\(\); onView\?\.\(event\); \}\} title="Ver orden" aria-label="Ver orden">\s*\{section === "pq" \? "Ver orden" :[^}]*\}\s*<Icons\.Eye aria-hidden="true" \/>\s*<\/button>/);
    expect(quoteCss).toMatch(/\.pq-root \.ps-order-card-actions \.card-action-btn\.view-text\s*\{[^}]*display:\s*inline-flex;[^}]*align-items:\s*center;[^}]*gap:\s*6px/s);
    expect(actionButtons).toMatch(/margin-left:\s*auto/);
    expect(actionButtons).toMatch(/justify-content:\s*flex-end/);
    expect(actionButtons).toMatch(/flex-wrap:\s*wrap/);
  });

  it("colors field headings and icons blue while seller and date values stay black", () => {
    expect(quotePage).toMatch(/ps-order-card-seller-value/);
    expect(latestRule(".pq-root .ps-order-card-seller-value")).toMatch(/color:\s*#000(?:000)?\b/);
    expect(quotePage).toMatch(/ps-order-card-date-value/);
    expect(latestRule(".pq-root .ps-order-card-date-value")).toMatch(/color:\s*#000(?:000)?\b/);
    expect(latestRule(".pq-root .ps-order-card-field-heading .ps-order-card-field-label")).toMatch(/color:\s*#1d4ed8/);
    expect(latestRule(".pq-root .ps-order-card-field-heading .ps-order-card-icon")).toMatch(/color:\s*#1d4ed8/);
    expect(latestRule(".pq-root .ps-order-card-value")).toContain("color: #526781");
  });
});

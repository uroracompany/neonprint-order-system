import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(resolve("src/css-components/page-designer.css"), "utf8");
const sellerCss = readFileSync(resolve("src/css-components/page-seller.css"), "utf8");
const quoteCss = readFileSync(resolve("src/css-components/page-quote.css"), "utf8");
// Stage 1A: the card markup lives in the shared workbench card; the Designer composes it with its fields and actions.
// ADR 0008 stage 4: OrderWorkbenchCard fills the base WorkbenchCard (markup, fields and actions live there).

function rule(selector, source = css) {
  const escaped = selector.replaceAll(".", "\\.");
  const cleanSource = source.replace(/\/\*[\s\S]*?\*\//g, "");
  const match = cleanSource.match(new RegExp("(?:^|})\\s*(?:\\.pd-root\\s+)?" + escaped + "\\s*\\{([^}]*)\\}", "m"));
  expect(match, "Missing CSS rule: " + selector).not.toBeNull();
  return match[1];
}

describe("order cards of the workbench (Caja)", () => {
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

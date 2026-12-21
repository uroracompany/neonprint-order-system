import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Plan 20261221-caja-credit-visual-parity: Créditos looks like the Caja orders tab.
const read = (path) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const quote = read("src/pages/page-quote.jsx");
const css = read("src/css-components/page-quote.css");

const ruleBody = (selector) => {
  const start = css.indexOf(`${selector} {`);
  expect(start, selector).toBeGreaterThan(-1);
  return css.slice(start, css.indexOf("}", start));
};

describe("Créditos con el mismo aspecto que Caja", () => {
  it("usa la misma cuadrícula y la misma anatomía de tarjeta que Caja", () => {
    const results = quote.slice(quote.indexOf("function CreditClientResults("), quote.indexOf("function CreditClientDetailView("));
    expect(results).toContain('className="ps-cards-grid pq-credit-cards-grid"');
    // ADR 0008 stage 4: the credit card is the shared WorkbenchCard (same anatomy as the Caja order card) with four
    // Caja-style fields.
    const sharedCard = read("src/components/workbench/WorkbenchCard.jsx");
    expect(results).toContain('<WorkbenchCard key={clientId} className="pq-credit-client-card"');
    expect(results.match(/<WorkbenchCardField section="pq"/g)).toHaveLength(4);
    expect(sharedCard).toContain('className={className ? `ps-order-card ${className}` : "ps-order-card"}');
    expect(sharedCard).toContain('<div className="ps-order-card-fields">');
    expect(sharedCard).toContain('<div className="ps-order-card-id-row">');
    expect(css).not.toContain(".pq-credit-card-grid");
    expect(css).not.toMatch(/\.pq-credit-client-card[^{]*\{[^}]*max-width/);
  });

  it("pinta los filtros de crédito con los mismos valores que los filtros de Caja", () => {
    const caja = ".pq-root .pd-dashboard-orders .pq-designer-filters .pq-order-filter-groups > button";
    const credit = ".pq-credit-status-tabs.pp-workbench-tabs > button";
    expect(ruleBody(`${caja} strong`)).toContain("background: #e8edf8");
    expect(ruleBody(`${credit} strong`)).toContain("background: #e8edf8");
    expect(ruleBody(`${caja}.active`)).toContain("background: #0f1e40");
    expect(ruleBody(`${credit}.active`)).toContain("background: #0f1e40");
    expect(ruleBody(`${credit}.active strong`)).toContain("background: rgba(255,255,255,.18)");
    expect(quote).toContain('<section className="pq-section pd-dashboard-orders pq-credit-section">');
  });

  it("usa azul para las acciones y no muestra teléfono ni contacto", () => {
    expect(ruleBody(".pq-btn.pq-credit-primary-action")).toContain("background: #1d4ed8");
    expect(ruleBody(".pq-root .ps-order-card-actions .card-action-btn.view-text.pq-credit-settle-card-btn")).toContain("background: #1d4ed8");
    expect(css).not.toMatch(/pq-credit[^{]*\{[^}]*#15803d/);
    const credit = quote.slice(quote.indexOf("function CreditClientResults("), quote.indexOf("function CreditClientDetailView("));
    expect(credit).not.toMatch(/Llamar|WhatsApp|tel:|wa\.me/);
  });
});

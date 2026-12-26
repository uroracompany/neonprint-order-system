import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const readProjectFile = (path) => readFileSync(resolve(path), "utf8");

describe("acción externa Enviar a producción de Ventas", () => {
  const sellerPage = readProjectFile("src/pages/pages-seller.jsx");
  const sellerCss = readProjectFile("src/css-components/page-seller.css");

  it("conserva el guard y el flujo de asignación desde la lista y el detalle", () => {
    // Which orders show the button is tested in seller-order-view.test.js; the open order runs the same actions.
    expect(sellerPage).toContain("route_production: handleOpenSellerProductionAssignment,");
    expect(sellerPage.match(/onAction=\{handleOrderAction\}/g)).toHaveLength(2);
  });

  it("define una variante azul explícita sin mezclar edición naranja", () => {
    expect(sellerCss).toContain(".table-action-btn.production {");
    expect(sellerCss).toContain(".table-action-btn.production:hover {");
    expect(sellerCss).toContain(".card-action-btn.production {");
    expect(sellerCss).toContain(".card-action-btn.production:hover {");
    expect(sellerCss).toContain("color: #1d4ed8;");
    expect(sellerCss).toContain("border-color: #bfdbfe;");
    expect(sellerCss).toContain("background: #eff6ff;");
    expect(sellerCss).toContain("box-shadow: 0 4px 12px rgba(30, 64, 175, 0.25);");
    expect(sellerCss).toContain(".table-action-btn.edit {");
  });
});

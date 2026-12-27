import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const readProjectFile = (path) => readFileSync(resolve(path), "utf8");

describe("acción externa Enviar a producción de Ventas", () => {
  const sellerPage = readProjectFile("src/pages/pages-seller.jsx");

  it("conserva el guard y el flujo de asignación desde la lista y el detalle", () => {
    // Which orders show the button is tested in seller-order-view.test.js; the open order runs the same actions.
    expect(sellerPage).toContain("route_production: handleOpenSellerProductionAssignment,");
    expect(sellerPage.match(/onAction=\{handleOrderAction\}/g)).toHaveLength(2);
  });
});

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const readProjectFile = (path) => readFileSync(resolve(path), "utf8");

describe("acción directa de Diseño Externo desde Ventas hacia Caja", () => {
  const sellerPage = readProjectFile("src/pages/pages-seller.jsx");
  const sellerCss = readProjectFile("src/css-components/page-seller.css");
  const sellerHandler = readProjectFile("server/seller-order-actions-handler.js");

  it("abre desde la lista el flujo existente de asignación a Caja", () => {
    // Which orders show the button is tested in seller-order-view.test.js.
    expect(sellerPage).toContain("send_to_quote: handleSendToQuotation,");
    expect(sellerPage).toContain("setSendingToQuotation(order)");
    expect(sellerPage).toContain('runSellerOrderAction("send_to_quote"');
    expect(sellerPage).toContain('role="quote"');
    expect(sellerPage).toContain("onConfirm={handleConfirmSendToQuotation}");
  });

  it("trae en la lista lo que la regla necesita, incluyendo bloqueo/archivo", () => {
    // The rule itself is tested in seller-order-view.test.js; the list must bring what it reads.
    const listColumns = sellerHandler.match(/const SELLER_LIST_COLUMNS = \[([\s\S]*?)\n\]\.join\(","\);/)?.[1] || "";
    for (const column of ["operational_status", "is_archived", "seller_id", "created_by", "order_design_type", "production_authorized_at", "production_authorized_by"]) {
      expect(listColumns).toContain(`"${column}"`);
    }
  });

  it("usa el acento visual cian de Caja, distinto de Producción", () => {
    expect(sellerCss).toContain(".table-action-btn.quote {");
    expect(sellerCss).toContain("color: #0284c7;");
    expect(sellerCss).toContain("background: #e0f2fe;");
    expect(sellerCss).toContain(".table-action-btn.quote:hover {");
    expect(sellerCss).toContain(".table-action-btn.production {");
  });
});

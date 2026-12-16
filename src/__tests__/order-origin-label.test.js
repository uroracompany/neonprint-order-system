import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { getOrderOriginLabel } from "../utils/constants";

describe("order origin label (F1-11 / F2)", () => {
  it("says Vendedor only when the order has a seller", () => {
    expect(getOrderOriginLabel({ seller_id: "seller-1", created_by: "seller-1" })).toBe("Vendedor");
    expect(getOrderOriginLabel({ seller_id: null, created_by: "designer-1" })).toBe("Creada por");
    expect(getOrderOriginLabel(null)).toBe("Creada por");
  });

  it("is used by the Designer, Caja, Entrega and Production cards and details", () => {
    const designer = readFileSync("src/pages/page-designer.jsx", "utf8");
    const quote = readFileSync("src/pages/page-quote.jsx", "utf8");
    const delivery = readFileSync("src/pages/page-delivery.jsx", "utf8");
    const production = readFileSync("src/pages/page-production.jsx", "utf8");
    expect(designer.match(/\{getOrderOriginLabel\(order\)\}/g)).toHaveLength(2);
    expect(quote.match(/\{getOrderOriginLabel\(order\)\}/g)).toHaveLength(2);
    expect(delivery.match(/\{getOrderOriginLabel\(order\)\}/g)).toHaveLength(2);
    expect(production.match(/\{getOrderOriginLabel\(order\)\}/g)).toHaveLength(1);
    expect(quote).not.toContain('ps-order-card-field-label">Vendedor<');
    expect(delivery).not.toContain("<dt>Vendedor</dt>");
  });
});

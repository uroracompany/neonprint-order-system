import { describe, expect, it } from "vitest";
import { getOrderOriginLabel } from "../utils/constants";

describe("order origin label (F1-11 / F2)", () => {
  it("says Vendedor only when the order has a seller", () => {
    expect(getOrderOriginLabel({ seller_id: "seller-1", created_by: "seller-1" })).toBe("Vendedor");
    expect(getOrderOriginLabel({ seller_id: null, created_by: "designer-1" })).toBe("Creada por");
    expect(getOrderOriginLabel(null)).toBe("Creada por");
  });
});

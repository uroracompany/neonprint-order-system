import { describe, expect, it } from "vitest";
import { getOrderCompletionGaps } from "../utils/orderCompletion";

describe("order completion (Ventas crea, Diseño completa)", () => {
  it("marks a Sales order without description or Voucher as blocking Caja", () => {
    const gaps = getOrderCompletionGaps({ description: null, preview_image: "", delivery_date: null });
    expect(gaps).toMatchObject({
      missingDescription: true,
      missingVoucher: true,
      deliveryDatePending: true,
      needsCompletion: true,
    });
    expect(gaps.blocking).toEqual(["descripción", "voucher"]);
  });

  it("treats a blank description as missing and a pending date only as a reminder", () => {
    const gaps = getOrderCompletionGaps({ description: "   ", preview_image: "r2://order-previews/a.png", delivery_date: null });
    expect(gaps.blocking).toEqual(["descripción"]);
    expect(gaps.deliveryDatePending).toBe(true);
  });

  it("is complete once description and Voucher exist, even with a 'Por definir' date", () => {
    const gaps = getOrderCompletionGaps({ description: "Letrero", preview_image: "r2://order-previews/a.png", delivery_date: null });
    expect(gaps.needsCompletion).toBe(false);
  });
});

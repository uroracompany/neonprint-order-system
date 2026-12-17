import { describe, expect, it } from "vitest";
import {
  describeCompletionGaps,
  getOrderCompletionGaps,
  getOrderDescriptionText,
  MISSING_DESCRIPTION_LABEL,
  MISSING_DESCRIPTION_SHORT_LABEL,
} from "../utils/orderCompletion";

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
    expect(describeCompletionGaps(gaps)).toBe("agrega la descripción y el voucher");
  });

  it("treats a blank description as missing and a pending date only as a reminder", () => {
    const gaps = getOrderCompletionGaps({ description: "   ", preview_image: "r2://order-previews/a.png", delivery_date: null });
    expect(gaps.blocking).toEqual(["descripción"]);
    expect(gaps.deliveryDatePending).toBe(true);
    expect(describeCompletionGaps(gaps)).toBe("agrega la descripción");
  });

  it("is complete once description and Voucher exist, even with a 'Por definir' date", () => {
    const gaps = getOrderCompletionGaps({ description: "Letrero", preview_image: "r2://order-previews/a.png", delivery_date: null });
    expect(gaps.needsCompletion).toBe(false);
    expect(describeCompletionGaps(gaps)).toBe("");
  });

  it("never shows an empty description", () => {
    expect(getOrderDescriptionText({ description: null })).toBe(MISSING_DESCRIPTION_LABEL);
    expect(getOrderDescriptionText({ description: "" }, MISSING_DESCRIPTION_SHORT_LABEL)).toBe("La agrega Diseño");
    expect(getOrderDescriptionText({ description: "  Lona 3x2  " })).toBe("Lona 3x2");
    expect(getOrderDescriptionText(undefined)).toBe("Sin descripción (la agrega Diseño)");
  });
});

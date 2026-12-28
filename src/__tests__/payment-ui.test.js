import { describe, expect, it } from "vitest";
import { PAYMENT_LABELS, PAYMENT_STATUS, isPaymentDeliveryEligible, isPaymentProductionEligible } from "../utils/constants";

describe("payment status presentation", () => {
  it("usa Pago parcial como etiqueta operativa global", () => {
    expect(PAYMENT_LABELS[PAYMENT_STATUS.PARTIAL]).toBe("Pago parcial");
  });

  it("permite pago parcial para produccion pero no para entrega", () => {
    expect(isPaymentProductionEligible(PAYMENT_STATUS.PARTIAL)).toBe(true);
    expect(isPaymentDeliveryEligible(PAYMENT_STATUS.PARTIAL)).toBe(false);
  });

  it("muestra el texto y reglas operativas para pago a credito", () => {
    expect(PAYMENT_LABELS[PAYMENT_STATUS.CREDIT]).toBe("Pago a crédito");
    expect(isPaymentProductionEligible(PAYMENT_STATUS.CREDIT)).toBe(true);
    expect(isPaymentDeliveryEligible(PAYMENT_STATUS.CREDIT)).toBe(true);
  });
});

import { describe, expect, it } from "vitest";
import {
  PAYMENT_COLORS,
  PAYMENT_LABELS,
  PAYMENT_STATUS,
  getPaymentStatusLabel,
  isPaymentDeliveryEligible,
  isPaymentFinanciallySettled,
  isPaymentProductionEligible,
} from "../utils/constants";

describe("payment status presentation", () => {
  it("resuelve estados de pago canonicos y heredados sin exponer claves internas", () => {
    expect(getPaymentStatusLabel(PAYMENT_STATUS.PENDING)).toBe("Pendiente");
    expect(getPaymentStatusLabel("pending payment")).toBe("Pendiente");
    expect(getPaymentStatusLabel("paid")).toBe("Pagado");
    expect(getPaymentStatusLabel("future_internal_key")).toBe("Estado de pago no disponible");
  });

  it("usa Pago parcial como etiqueta operativa global", () => {
    expect(PAYMENT_LABELS[PAYMENT_STATUS.PARTIAL]).toBe("Pago parcial");
    expect(PAYMENT_COLORS[PAYMENT_STATUS.PARTIAL].label).toBe("Pago parcial");
    expect(PAYMENT_COLORS[PAYMENT_STATUS.PENDING].label).toBe("Pago Pendiente");
  });

  it("permite pago parcial para produccion pero no para entrega", () => {
    expect(isPaymentProductionEligible(PAYMENT_STATUS.PARTIAL)).toBe(true);
    expect(isPaymentDeliveryEligible(PAYMENT_STATUS.PARTIAL)).toBe(false);
    expect(isPaymentFinanciallySettled(PAYMENT_STATUS.PARTIAL)).toBe(false);
  });

  it("muestra el texto y reglas operativas para pago a credito", () => {
    expect(PAYMENT_LABELS[PAYMENT_STATUS.CREDIT]).toBe("Pago a crédito");
    expect(PAYMENT_COLORS[PAYMENT_STATUS.CREDIT].label).toBe("Pago a crédito");
    expect(isPaymentProductionEligible(PAYMENT_STATUS.CREDIT)).toBe(true);
    expect(isPaymentDeliveryEligible(PAYMENT_STATUS.CREDIT)).toBe(true);
    expect(isPaymentFinanciallySettled(PAYMENT_STATUS.CREDIT)).toBe(false);
  });
});

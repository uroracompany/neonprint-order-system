import { describe, expect, it } from "vitest";
import { getQuoteNextAction } from "../utils/quoteNextAction";
import { ORDER_STATUS, PAYMENT_STATUS } from "../utils/constants";

const base = {
  status: ORDER_STATUS.IN_QUOTE,
  paymentStatus: PAYMENT_STATUS.PENDING,
  authorizationContext: true,
  paymentEligible: false,
  canManagePayment: true,
};
const ready = (paymentStatus) => ({
  ...base,
  paymentStatus,
  paymentEligible: true,
  canAuthorize: true,
});

describe("getQuoteNextAction", () => {
  describe("which orders get a banner", () => {
    it.each([
      ["archived", { ...base, isArchived: true }],
      ["delivered", { ...base, status: ORDER_STATUS.IN_DELIVERED }],
      ["cancelled", { ...base, status: ORDER_STATUS.CANCELLED }],
      ["returned to Design", { ...base, status: ORDER_STATUS.IN_DESIGN }],
      ["blocked but delivered", { ...base, status: ORDER_STATUS.IN_DELIVERED, isBlocked: true }],
      ["blocked but archived", { ...base, isArchived: true, isBlocked: true }],
    ])("shows nothing for an order that is %s", (_label, input) => {
      expect(getQuoteNextAction(input)).toBeNull();
    });

    it("shows nothing with no input at all", () => {
      expect(getQuoteNextAction()).toBeNull();
    });

    it("shows a danger banner without CTA for a blocked order, beating every other rule", () => {
      const action = getQuoteNextAction({ ...ready(PAYMENT_STATUS.PAID), isBlocked: true });
      expect(action).toMatchObject({ id: "blocked", tone: "danger", title: "Orden bloqueada" });
      expect(action.cta).toBeUndefined();
    });
  });

  describe("payment not defined yet", () => {
    it("asks Caja to set the payment state and offers the payment manager", () => {
      expect(getQuoteNextAction(base)).toMatchObject({
        id: "set-payment",
        tone: "warning",
        title: "Define el estado de pago",
        cta: { target: "manage-payment", label: "Gestionar pagos" },
      });
    });

    it("does not offer the payment manager when Caja cannot manage the payment", () => {
      const action = getQuoteNextAction({ ...base, canManagePayment: false });
      expect(action.id).toBe("set-payment");
      expect(action.cta).toBeUndefined();
    });

    it("needs the authorization context: without it the banner stays quiet", () => {
      expect(getQuoteNextAction({ ...base, authorizationContext: false })).toBeNull();
    });
  });

  describe("only the authorization is missing", () => {
    it.each([PAYMENT_STATUS.PAID, PAYMENT_STATUS.CREDIT])("asks to authorize a %s order", (paymentStatus) => {
      const action = getQuoteNextAction(ready(paymentStatus));
      expect(action).toMatchObject({
        id: "authorize",
        tone: "success",
        title: "Autoriza la orden para enviarla a Producción",
        cta: { target: "authorize-production", label: "Autorizar para Producción", disabled: false },
      });
      expect(action.detail).not.toMatch(/no se entregará/i);
    });

    it("adds the delivery warning for a partial order", () => {
      const action = getQuoteNextAction(ready(PAYMENT_STATUS.PARTIAL));
      expect(action.id).toBe("authorize");
      expect(action.detail).toContain("Pago parcial: se podrá producir, pero no se entregará hasta que se marque como pagada o a crédito.");
    });

    it("disables the CTA and says so while the authorization is in flight", () => {
      const action = getQuoteNextAction({ ...ready(PAYMENT_STATUS.PAID), authorizing: true });
      expect(action.cta).toEqual({ target: "authorize-production", label: "Autorizando...", disabled: true });
    });

    it("explains the files blocker instead, with no CTA, when the production files are not ready", () => {
      const action = getQuoteNextAction({
        ...base,
        paymentStatus: PAYMENT_STATUS.PAID,
        paymentEligible: true,
        showIncompleteFilesBlocker: true,
        filesBlocker: "Completa el área de producción de cada archivo para continuar.",
      });
      expect(action).toMatchObject({
        id: "files-incomplete",
        tone: "warning",
        detail: "Completa el área de producción de cada archivo para continuar.",
      });
      expect(action.cta).toBeUndefined();
    });

    it("never offers to authorize when the footer would not (no canAuthorize)", () => {
      const action = getQuoteNextAction({ ...ready(PAYMENT_STATUS.PAID), canAuthorize: false });
      expect(action).toBeNull();
    });
  });

  describe("already authorized, waiting in Caja", () => {
    const authorized = { ...base, isAuthorized: true, authorizationContext: false, paymentEligible: true };

    it("tells that the operational lead has to send it to Production", () => {
      const action = getQuoteNextAction({ ...authorized, paymentStatus: PAYMENT_STATUS.PAID });
      expect(action).toMatchObject({ id: "authorized-waiting", tone: "info", title: "Producción autorizada" });
      expect(action.detail).toContain("responsable operativo");
      expect(action.cta).toBeUndefined();
    });

    it("warns about delivery for a partial order and offers the payment manager only when allowed", () => {
      const withManager = getQuoteNextAction({ ...authorized, paymentStatus: PAYMENT_STATUS.PARTIAL });
      expect(withManager.detail).toContain("no se entregará hasta que se marque como pagada");
      expect(withManager.cta).toEqual({ target: "manage-payment", label: "Gestionar pagos" });

      const withoutManager = getQuoteNextAction({ ...authorized, paymentStatus: PAYMENT_STATUS.PARTIAL, canManagePayment: false });
      expect(withoutManager.cta).toBeUndefined();
    });
  });

  describe("later stages: delivery needs paid or credit", () => {
    const later = (status, paymentStatus, extra = {}) => ({
      status,
      paymentStatus,
      authorizationContext: false,
      paymentEligible: true,
      isAuthorized: true,
      canManagePayment: true,
      ...extra,
    });

    it.each([ORDER_STATUS.IN_PRODUCTION, ORDER_STATUS.IN_TERMINATION])("warns that a partial order in %s cannot be delivered yet", (status) => {
      expect(getQuoteNextAction(later(status, PAYMENT_STATUS.PARTIAL))).toMatchObject({
        id: "no-delivery-yet",
        tone: "warning",
        title: "Pago parcial: aún no se puede entregar",
        cta: { target: "manage-payment", label: "Gestionar pagos" },
      });
    });

    it("blocks delivery with a danger banner when a partial order is already completed", () => {
      expect(getQuoteNextAction(later(ORDER_STATUS.IN_COMPLETED, PAYMENT_STATUS.PARTIAL))).toMatchObject({
        id: "delivery-blocked",
        tone: "danger",
        title: "No se puede entregar: pago parcial",
        cta: { target: "manage-payment", label: "Gestionar pagos" },
      });
    });

    it("uses the 'sin pago registrado' wording for the anomalous unpaid late stage", () => {
      expect(getQuoteNextAction(later(ORDER_STATUS.IN_COMPLETED, PAYMENT_STATUS.PENDING)).title).toBe("No se puede entregar: sin pago registrado");
      expect(getQuoteNextAction(later(ORDER_STATUS.IN_PRODUCTION, PAYMENT_STATUS.PENDING)).title).toBe("Sin pago registrado: aún no se puede entregar");
    });

    it("hides the payment CTA when Caja cannot manage the payment", () => {
      const action = getQuoteNextAction(later(ORDER_STATUS.IN_COMPLETED, PAYMENT_STATUS.PARTIAL, { canManagePayment: false }));
      expect(action.id).toBe("delivery-blocked");
      expect(action.cta).toBeUndefined();
    });

    it.each([PAYMENT_STATUS.PAID, PAYMENT_STATUS.CREDIT])("shows nothing in later stages when the order is %s (deliverable)", (paymentStatus) => {
      for (const status of [ORDER_STATUS.IN_PRODUCTION, ORDER_STATUS.IN_TERMINATION, ORDER_STATUS.IN_COMPLETED]) {
        expect(getQuoteNextAction(later(status, paymentStatus))).toBeNull();
      }
    });
  });
});

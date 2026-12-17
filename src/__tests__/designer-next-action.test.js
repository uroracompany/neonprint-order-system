import { describe, expect, it } from "vitest";
import { getDesignerNextAction } from "../utils/designerNextAction";

const base = {
  canAct: true,
  stage: "design",
  overdueDays: 0,
  hasVoucher: true,
  files: { total: 2, unconfigured: 0 },
};
const action = (overrides) => getDesignerNextAction({ ...base, ...overrides });

describe("getDesignerNextAction", () => {
  it("returns nothing when the designer cannot act or the order is past Caja", () => {
    expect(action({ canAct: false })).toBeNull();
    expect(action({ stage: "other" })).toBeNull();
    expect(action({ stage: "quote", quoteWait: null })).toBeNull();
    expect(action({ hasVoucher: true, files: { total: 1, unconfigured: 0 } })).toBeNull();
  });

  it("flags a blocked order before anything else", () => {
    const result = action({ isBlocked: true, canAct: false, hasPendingReview: true });
    expect(result).toMatchObject({ id: "blocked", tone: "danger" });
    expect(result.cta).toBeUndefined();
  });

  it("asks to acknowledge a pending review first", () => {
    expect(action({ hasPendingReview: true, isReturned: true })).toMatchObject({
      id: "pending-review",
      tone: "warning",
      cta: { target: "acknowledge-review" },
    });
  });

  it("explains a Caja return with its reason and the right CTA", () => {
    expect(action({ isReturned: true, returnReason: "Falta el logo", canSendToCashier: false, files: { total: 1, unconfigured: 1 } }))
      .toMatchObject({ id: "returned", detail: "Motivo: Falta el logo", cta: { target: "files" } });
    expect(action({ isReturned: true, returnReason: "x", canSendToCashier: true }).cta).toMatchObject({ target: "send-cashier" });
  });

  it("shows a transient state while files are saving", () => {
    expect(action({ filesBusy: true, files: { total: 1, unconfigured: 1 } })).toMatchObject({ id: "saving-files", tone: "info" });
  });

  describe("in design", () => {
    it("overdue with nothing uploaded is a danger banner that names what is missing", () => {
      const result = action({ overdueDays: 3, hasVoucher: false, files: { total: 0, unconfigured: 0 } });
      expect(result).toMatchObject({ id: "overdue-empty", tone: "danger", cta: { target: "files", label: "Subir archivos" } });
      expect(result.title).toBe("Atrasada 3 días y sin trabajo cargado");
      expect(result.detail).toMatch(/Voucher/);
    });

    it("overdue with partial work lists the pending pieces", () => {
      const result = action({ overdueDays: 1, files: { total: 2, unconfigured: 2 } });
      expect(result).toMatchObject({ id: "overdue-partial", tone: "danger", title: "Atrasada 1 día" });
      expect(result.detail).toMatch(/configurar 2 archivos/);
    });

    it("asks for the Voucher, then the files, then their configuration when on time", () => {
      expect(action({ hasVoucher: false }).id).toBe("missing-voucher");
      expect(action({ hasVoucher: false }).cta).toMatchObject({ target: "voucher" });
      expect(action({ files: { total: 0, unconfigured: 0 } })).toMatchObject({ id: "missing-files", cta: { target: "files" } });
      const config = action({ files: { total: 3, unconfigured: 1 } });
      expect(config).toMatchObject({ id: "unconfigured-files", title: "1 archivo sin configurar" });
      expect(config.detail).toMatch(/área de producción y responsable/);
    });

    it("mentions every missing piece together", () => {
      const result = action({ hasVoucher: false, files: { total: 0, unconfigured: 0 } });
      expect(result.detail).toBe("Falta el Voucher y los archivos de producción para poder enviar a Caja.");
    });

    it("is a green banner with the send CTA when everything is ready", () => {
      expect(action({ canSendToCashier: true })).toMatchObject({
        id: "ready-cashier",
        tone: "success",
        title: "Todo listo para enviar a Caja",
        cta: { target: "send-cashier" },
      });
      expect(action({ canSendToCashier: true, overdueDays: 2 }).title).toBe("Atrasada 2 días · lista para enviar a Caja");
    });
  });

  describe("in Caja", () => {
    const quote = { stage: "quote" };

    it("is ready to send to Production, keeping the overdue prefix", () => {
      expect(action({ ...quote, canRouteToProduction: true })).toMatchObject({
        id: "ready-production",
        tone: "success",
        cta: { target: "send-production", label: "Enviar a Producción" },
      });
      expect(action({ ...quote, canRouteToProduction: true, overdueDays: 4 }).title).toBe("Atrasada 4 días · lista para enviar a Producción");
    });

    it("explains what Caja still has to do", () => {
      expect(action({ ...quote, quoteWait: "payment" })).toMatchObject({ id: "waiting-payment", tone: "info" });
      expect(action({ ...quote, quoteWait: "authorization" })).toMatchObject({ id: "waiting-authorization", tone: "info" });
    });

    it("asks to assign production areas, escalating when overdue", () => {
      expect(action({ ...quote, quoteWait: "files" })).toMatchObject({ id: "assign-areas", tone: "warning", cta: { target: "files" } });
      expect(action({ ...quote, quoteWait: "files", overdueDays: 1 })).toMatchObject({ tone: "danger" });
    });
  });

  describe("Sales order the designer completes (plan 20261216-ventas-crea-diseno-completa)", () => {
    const salesCompletion = { missingDescription: true, missingVoucher: true };

    it("asks to complete description and Voucher before files or Caja", () => {
      expect(action({ salesCompletion, isReturned: true, canSendToCashier: true })).toMatchObject({
        id: "complete-sales-order",
        tone: "warning",
        title: "Completa la orden de Ventas",
        detail: "Agrega la descripción del trabajo y el voucher para poder enviarla a Caja.",
        cta: { target: "complete-order", label: "Completar orden" },
      });
      expect(action({ salesCompletion: { missingDescription: true, missingVoucher: false } }).detail)
        .toBe("Agrega la descripción del trabajo para poder enviarla a Caja.");
    });

    it("keeps blocked and pending-review first, and escalates when overdue", () => {
      expect(action({ salesCompletion, hasPendingReview: true }).id).toBe("pending-review");
      expect(action({ salesCompletion, isBlocked: true, canAct: false }).id).toBe("blocked");
      expect(action({ salesCompletion, overdueDays: 2 })).toMatchObject({
        tone: "danger",
        title: "Atrasada 2 días · completa la orden de Ventas",
      });
    });

    it("falls back to the normal steps once the order is complete", () => {
      expect(action({ salesCompletion: { missingDescription: false, missingVoucher: false }, canSendToCashier: true }).id)
        .toBe("ready-cashier");
    });
  });
});

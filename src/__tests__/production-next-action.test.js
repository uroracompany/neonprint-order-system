import { describe, expect, it } from "vitest";
import { getProductionNextAction } from "../utils/productionNextAction";
import { ORDER_STATUS } from "../utils/constants";

const own = (overrides = {}) => ({ total: 2, pending: 0, inProduction: 0, inTermination: 0, completed: 0, ...overrides });
const base = (overrides = {}) => ({
  status: ORDER_STATUS.IN_PRODUCTION,
  paymentStatus: "pagado",
  own: own({ pending: 2 }),
  others: { pending: 0, names: [] },
  ...overrides,
});
const run = (overrides) => getProductionNextAction(base(overrides));

describe("getProductionNextAction", () => {
  it.each([
    ["archivada", { isArchived: true }],
    ["entregada", { status: ORDER_STATUS.IN_DELIVERED }],
    ["cancelada", { status: ORDER_STATUS.CANCELLED }],
    ["en Caja", { status: ORDER_STATUS.IN_QUOTE }],
    ["bloqueada y entregada", { status: ORDER_STATUS.IN_DELIVERED, isBlocked: true }],
  ])("no muestra banner si la orden está %s", (_label, overrides) => {
    expect(run(overrides)).toBeNull();
  });

  it("respeta la prioridad: bloqueada > cambios por confirmar > traspaso > devuelta > atrasada > trabajo", () => {
    const all = { isBlocked: true, hasPendingReview: true, pendingTransferCount: 2, isReworkReturned: true, overdueDays: 3 };
    expect(run(all).id).toBe("blocked");
    expect(run({ ...all, isBlocked: false }).id).toBe("review-pending");
    expect(run({ ...all, isBlocked: false, hasPendingReview: false }).id).toBe("transfer-received");
    expect(run({ ...all, isBlocked: false, hasPendingReview: false, pendingTransferCount: 0 }).id).toBe("rework");
    expect(run({ ...all, isBlocked: false, hasPendingReview: false, pendingTransferCount: 0, isReworkReturned: false }).id).toBe("overdue-work");
    expect(run().id).toBe("own-pending");
  });

  it("bloqueada y cambios por confirmar no llevan botón; avisos de abajo se confirman en su tarjeta", () => {
    expect(run({ isBlocked: true })).toMatchObject({ tone: "danger", title: "Orden bloqueada" });
    expect(run({ isBlocked: true }).cta).toBeUndefined();
    expect(run({ hasPendingReview: true })).toMatchObject({ tone: "warning" });
    expect(run({ hasPendingReview: true }).cta).toBeUndefined();
    expect(run({ pendingTransferCount: 1 })).toMatchObject({ tone: "info", title: "Te traspasaron archivos" });
    expect(run({ pendingTransferCount: 1 }).cta).toBeUndefined();
  });

  it("archivos por trabajar: cuenta con singular/plural, desglose y botón a Archivos", () => {
    expect(run({ own: own({ total: 1, pending: 1 }) })).toMatchObject({
      id: "own-pending",
      title: "Tienes 1 archivo por trabajar",
      detail: "1 pendiente.",
      cta: { target: "files", label: "Ver mis archivos" },
    });
    expect(run({ own: own({ total: 5, pending: 2, inProduction: 1, inTermination: 2 }) })).toMatchObject({
      title: "Tienes 3 archivos por trabajar",
      detail: "2 pendientes, 1 en producción, 2 en terminación.",
    });
  });

  it("solo en terminación: pide marcar completados", () => {
    expect(run({ own: own({ total: 2, inTermination: 2 }) })).toMatchObject({
      id: "own-termination",
      title: "2 archivos en terminación",
      cta: { target: "files" },
    });
  });

  it("atrasada con trabajo propio abierto es peligro y usa singular/plural de días", () => {
    expect(run({ overdueDays: 1 })).toMatchObject({ id: "overdue-work", tone: "danger", title: "Atrasada 1 día" });
    // Day 6: one open file reads "tu archivo", never "tus 1 archivo".
    expect(run({ overdueDays: 1, own: own({ total: 1, inProduction: 1 }) }).detail).toContain("Completa tu archivo pendiente lo antes posible.");
    expect(run({ overdueDays: 1, own: own({ total: 1, inProduction: 1 }) }).detail).not.toContain("tus 1");
    expect(run({ overdueDays: 4, own: own({ total: 3, inTermination: 3 }) })).toMatchObject({
      title: "Atrasada 4 días",
      detail: expect.stringContaining("3 archivos pendientes"),
    });
    // Nothing left to do on my side: overdue is not shown, the waiting/complete rows take over.
    expect(run({ overdueDays: 4, own: own({ completed: 2 }), others: { pending: 1, names: ["Ana"] } }).id).toBe("waiting-others");
  });

  it("devuelta por Entrega solo cuando todavía hay trabajo propio abierto", () => {
    expect(run({ isReworkReturned: true })).toMatchObject({ id: "rework", tone: "warning", title: "Devuelta por Entrega" });
    expect(run({ isReworkReturned: true, own: own({ completed: 2 }) }).id).not.toBe("rework");
  });

  it("mi parte lista: espera a otros, nombra a quién falta y no inventa si no se sabe", () => {
    const done = own({ completed: 2 });
    expect(run({ own: done, others: { pending: 2, names: ["Ana", "Luis"] } })).toMatchObject({
      id: "waiting-others",
      title: "Tu parte está lista",
      detail: "Falta que terminen Ana y Luis (2 pendientes).",
    });
    expect(run({ own: done, others: { pending: 3, names: ["Ana", "Luis", "Eva"] } }).detail).toContain("Ana, Luis y 1 más");
    expect(run({ own: done, others: null })).toMatchObject({ id: "own-done", detail: "Todos tus archivos están completados." });
  });

  it("producción terminada: éxito, o aviso de pago si Entrega no podrá recibirla", () => {
    const done = own({ completed: 2 });
    expect(run({ own: done })).toMatchObject({ id: "all-complete", tone: "success", detail: "La orden pasa a Entrega." });
    expect(run({ status: ORDER_STATUS.IN_COMPLETED, own: done, others: null }).id).toBe("all-complete");
    expect(run({ own: done, paymentStatus: "parcial" })).toMatchObject({
      id: "all-complete-no-delivery",
      tone: "warning",
      detail: expect.stringContaining("Pago parcial"),
    });
  });

  it("agrega la nota de pago parcial / sin pago a los casos de trabajo, nunca a bloqueada ni cambios", () => {
    expect(run({ paymentStatus: "parcial" }).detail).toContain("Pago parcial: se podrá producir, pero no se entregará");
    expect(run({ paymentStatus: "Pending_Payment" }).detail).toContain("Sin pago registrado");
    expect(run({ paymentStatus: "credito" }).detail).not.toMatch(/Pago parcial|Sin pago/);
    expect(run({ paymentStatus: "parcial", isBlocked: true }).detail).not.toMatch(/Pago parcial/);
    expect(run({ paymentStatus: "parcial", hasPendingReview: true }).detail).not.toMatch(/Pago parcial/);
  });

  it("sin archivos propios: informa solo lectura, salvo que la orden ya esté completada", () => {
    expect(run({ own: own({ total: 0 }) })).toMatchObject({ id: "no-files", tone: "info" });
    expect(run({ status: ORDER_STATUS.IN_COMPLETED, own: own({ total: 0 }) }).id).toBe("all-complete");
  });
});

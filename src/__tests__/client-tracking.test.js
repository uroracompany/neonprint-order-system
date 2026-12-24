import { describe, expect, it } from "vitest";
import { buildClientTracking, formatDeliveryDate, formatEventDate, formatTimeAgo, getStageDates } from "../utils/clientTracking";
import { ORDER_STATUS as S, PAYMENT_STATUS as P } from "../utils/constants";

const NOW = new Date("2026-12-23T15:00:00Z");
const at = (new_status, created_at) => ({ new_status, created_at });
const order = (extra = {}) => ({
  id: "12345678-1234-1234-1234-123456789abc",
  status: S.IN_PRODUCTION,
  payment_status: P.PAID,
  created_at: "2026-12-12T15:00:00Z",
  delivery_date: "2026-12-23",
  order_type: "orden normal",
  order_design_type: "INTERNAL_DESING",
  production_files: [],
  ...extra,
});
const build = (extra, events = []) => buildClientTracking(order(extra), events, NOW);
const states = (model) => model.steps.map((step) => step.state);

describe("customer order stages", () => {
  it("shows seven stages, or six when the design is external", () => {
    expect(build().steps).toHaveLength(7);
    expect(build().currentStep).toBe(4);
    const external = build({ order_design_type: "EXTERNAL_DESING" });
    expect(external.steps.map((step) => step.label)).not.toContain("Diseño");
    expect(external.currentStep).toBe(3);
  });

  it("keeps the design stage if an external order is sitting in it", () => {
    const model = build({ order_design_type: "EXTERNAL_DESING", status: S.IN_DESIGN });
    expect(model.headline).toBe("Tu pedido está en diseño");
    expect(model.currentStep).toBe(2);
  });

  it("marks only a delivered order as fully done", () => {
    expect(states(build({ status: S.IN_COMPLETED }))).toEqual(["done", "done", "done", "done", "done", "current", "upcoming"]);
    expect(new Set(states(build({ status: S.IN_DELIVERED })))).toEqual(new Set(["done"]));
  });

  it("speaks in the future about stages that have not started", () => {
    const { steps } = build();
    expect(steps[3].description).toBe("Fabricamos tu pedido.");
    expect(steps[6].description).toBe("Recibirás tu pedido.");
  });

  it("never uses the internal name of the cashier department", () => {
    expect(JSON.stringify(build({ status: S.IN_QUOTE }))).not.toContain("Caja");
  });

  it("stays neutral with an unknown status and hides progress when cancelled", () => {
    const unknown = build({ status: "algo_nuevo" });
    expect(unknown.steps).toEqual([]);
    expect(unknown.headline).toContain("preparando");
    const cancelled = build({ status: S.CANCELLED, cancellation_reason: "Pedido duplicado", production_files: [{ file_index: 1 }] });
    expect(cancelled).toMatchObject({ isCancelled: true, cancellationReason: "Pedido duplicado", steps: [], parts: [], nextStep: null });
  });
});

describe("stage dates", () => {
  it("ignores edits that log the same status again", () => {
    expect(getStageDates([
      at(S.IN_DESIGN, "2026-12-13T15:00:00Z"),
      at(S.IN_DESIGN, "2026-12-15T15:00:00Z"),
    ])[S.IN_DESIGN]).toBe("2026-12-13T15:00:00Z");
  });

  it("uses the latest stay after rework and hides dates of stages not reached", () => {
    const model = build({}, [
      at(S.IN_PRODUCTION, "2026-12-14T15:00:00Z"),
      at(S.IN_COMPLETED, "2026-12-16T15:00:00Z"),
      at(S.IN_PRODUCTION, "2026-12-18T15:00:00Z"),
    ]);
    const dateOf = (key) => model.steps.find((step) => step.key === key).date;
    expect(dateOf(S.IN_PRODUCTION)).toBe("18 dic");
    expect(dateOf(S.IN_COMPLETED)).toBeNull();
    expect(dateOf(S.PENDING)).toBe("12 dic");
  });

  it("counts finished parts only while the order is being made", () => {
    const files = [{ status: "completed" }, { status: "in_production" }, { status: "pending" }];
    const progress = (extra) => build({ production_files: files, ...extra }).partsProgress;
    expect(progress({ status: S.IN_PRODUCTION })).toEqual({ done: 1, total: 3 });
    expect(progress({ status: S.IN_COMPLETED })).toBeNull();
    expect(progress({ status: S.CANCELLED })).toBeNull();
    expect(progress({ status: S.IN_PRODUCTION, production_files: files.slice(0, 1) })).toBeNull();
  });

  it("shows event dates in the store's time zone", () => {
    expect(formatEventDate("2026-12-13T02:00:00Z", NOW)).toBe("12 dic");
    expect(formatEventDate("2025-12-13T15:00:00Z", NOW)).toContain("2025");
    expect(formatEventDate("no es fecha", NOW)).toBeNull();
  });

  it("keeps the delivery day as stored and never shows an invalid date", () => {
    expect(formatDeliveryDate("2026-12-23", NOW)).toBe("Miércoles 23 de diciembre");
    expect(formatDeliveryDate(null, NOW)).toBe("Por confirmar");
    expect(formatDeliveryDate("pronto", NOW)).toBe("Por confirmar");
  });

  it("tells how long ago the page was refreshed", () => {
    expect(formatTimeAgo(0, 20_000)).toBe("Actualizado ahora");
    expect(formatTimeAgo(0, 12 * 60_000)).toBe("Actualizado hace 12 min");
    expect(formatTimeAgo(0, 26 * 3_600_000)).toBe("Actualizado hace 1 día");
  });
});

describe("payment wording", () => {
  it("asks for the payment only while it blocks the order", () => {
    expect(build({ status: S.IN_QUOTE, payment_status: P.PENDING }).nextStep).toBe("Tu pedido continuará cuando confirmemos el pago.");
    expect(build({ status: S.IN_QUOTE, payment_status: P.PAID }).nextStep).toBe("Lo próximo es comenzar la producción.");
  });

  it("never presents a partial or credit payment as confirmed", () => {
    const partial = build({ status: S.IN_COMPLETED, payment_status: P.PARTIAL });
    expect(partial.payment).toMatchObject({ label: "Pago parcial", notice: "Para entregarte el pedido, el pago debe estar completo." });
    expect(partial.nextStep).toContain("completar el pago");
    expect(build({ payment_status: P.CREDIT }).payment).toMatchObject({ label: "Pago a crédito", notice: null });
    expect(build({ payment_status: "partial" }).payment.label).toBe("Pago parcial");
  });

  it("warns about a missing payment once the order is being made, not before", () => {
    expect(build({ payment_status: P.PENDING }).payment.notice).toContain("pago debe estar completo");
    expect(build({ status: S.IN_DESIGN, payment_status: P.PENDING }).payment.notice).toBeNull();
  });

  it("does not claim money is owed when the payment status is unknown", () => {
    const model = build({ status: S.IN_COMPLETED, payment_status: "otro" });
    expect(model.payment).toMatchObject({ label: "Por confirmar", notice: null });
    expect(model.nextStep).not.toContain("pago");
  });

  it("never calls a delivery estimated after it happened, and keeps credit as credit", () => {
    const model = build({ status: S.IN_DELIVERED, payment_status: P.CREDIT });
    expect(model.delivery).toEqual({ label: "Entregado el", value: "Fecha no disponible" });
    expect(model.payment.label).toBe("Pago a crédito");
  });

  it("drops the partial-payment notice once delivered", () => {
    expect(build({ status: S.IN_DELIVERED, payment_status: P.PARTIAL }).payment.notice).toBeNull();
  });
});

describe("order parts", () => {
  it("uses the public name, a fallback and the customer's status words", () => {
    const { parts } = build({ production_files: [
      { file_index: 1, display_label: "Banner", production_area_label: "Digital", status: "completed" },
      { file_index: 2, production_area_label: null, status: "pending" },
    ] });
    expect(parts[0]).toMatchObject({ label: "Banner", area: "Digital", statusLabel: "Terminada" });
    expect(parts[1]).toMatchObject({ label: "Parte 2 del pedido", area: null, statusLabel: "Por iniciar" });
  });
});

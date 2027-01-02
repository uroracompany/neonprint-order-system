import { describe, expect, it } from "vitest";
import { filterDeliveryOrders, summarizeDeliveryOrders } from "../utils/deliveryOrderFilters";
import { getDeliveryPage, getHandoverFiles, getDeliveryStep, presentDeliveryOrder } from "../utils/deliveryOrderView";
import { canDeliver, describeHandover, getDeliverAction, getHandover, getHandoverFacts, isOwnToDeliver } from "../utils/handover";
import { NOW, makeDeliveryOrder, makeDelivered } from "../test-utils/delivery-orders";
import { makeWorkFile } from "../test-utils/production-work";

const present = (order, options) => presentDeliveryOrder(order, { now: NOW, ...options });
const keysOf = (actions) => actions.map((action) => action.key);

describe("who can hand an order over", () => {
  const order = makeDeliveryOrder({ designer_id: "monica", seller_id: "carla", created_by: "tomas" });

  it.each([
    ["Entrega, the one it was assigned to", "yo", "delivery", true],
    ["another one of Entrega", "noris", "delivery", false],
    ["whoever designed it", "monica", "designer", true],
    ["another designer", "eva", "designer", false],
    ["a Semi-Administrador who created it", "tomas", "semi_admin", true],
    ["another Semi-Administrador", "ines", "semi_admin", false],
    ["Ventas, even its own", "carla", "seller", false],
    ["Control de caja", "julia", "quote", false],
  ])("%s", (_name, actorId, role, expected) => {
    expect(isOwnToDeliver(order, { actorId, role })).toBe(expected);
    expect(canDeliver(order, { actorId, role })).toBe(expected);
  });

  it.each([
    ["it has not arrived to Entrega", { status: "in_Termination" }, "Todavía no llega a Entrega"],
    ["the payment is not complete", { payment_status: "parcial" }, "Falta completar el pago"],
    ["it is blocked", { operational_status: "blocked" }, "Esta orden está bloqueada"],
    ["it is archived", { is_archived: true }, "Esta orden está archivada"],
    ["somebody already did", { status: "in_Delivered" }, "Esta orden ya se entregó"],
  ])("nobody while %s", (_name, change, reason) => {
    const stopped = { ...order, ...change };
    expect(canDeliver(stopped, { actorId: "yo", role: "delivery" })).toBe(false);
    expect(getDeliverAction(stopped)).toMatchObject({ key: null, disabled: true, reason });
  });

  it("a credit can be handed over", () => {
    expect(getDeliverAction({ ...order, payment_status: "credito" })).toEqual({ key: "deliver", label: "Entregar" });
  });
});

describe("what was written about it", () => {
  it("says who, to whom and when", () => {
    const order = makeDelivered({}, { delivery_comment: "La recogió en el local" });
    expect(getHandover(order, NOW)).toMatchObject({ who: "Mónica Pérez, de Diseño", receiver: "El cliente", byId: "monica", seen: false, isOutsider: false });
    expect(describeHandover(order, NOW)).toMatch(/^La entregó Mónica hoy, 10:42/);
    expect(getHandoverFacts(order, { now: NOW }).map(({ label, value }) => [label, value.replace(/\s/g, " ")])).toEqual([
      ["Entregó", "Mónica Pérez, de Diseño"], ["Recibió", "El cliente"], ["Cuándo", "Hoy, 10:42 a. m."], ["Comentario", "La recogió en el local"],
    ]);
  });

  it("says who marked it when somebody without an account took it", () => {
    const order = makeDelivered({}, { executor_type: "other_person", executor_name: "Pedro el mensajero", confirmed_by: "yo", receiver_type: "other_person", receiver_name: "La hermana" });
    expect(getHandoverFacts(order, { names: { yo: "Eladio Díaz" }, now: NOW }).slice(0, 2)).toEqual([
      { label: "Entregó", value: "Pedro el mensajero, la marcó Eladio Díaz" }, { label: "Recibió", value: "La hermana" },
    ]);
  });

  it("does not invent it for the old ones, and forgets it when the delivery is undone", () => {
    expect(describeHandover(makeDelivered({}, null), NOW)).toBe("Entregada al cliente");
    expect(getHandover(makeDelivered({ status: "in_Completed" }), NOW)).toBeNull();
  });
});

describe("an order as Entrega sees it", () => {
  it.each([
    ["ready", makeDeliveryOrder(), { key: "deliver", label: "Entregar" }],
    ["unpaid", makeDeliveryOrder({ payment_status: "Pending_Payment" }), { key: null, label: "Falta el pago", disabled: true }],
    ["fix", makeDeliveryOrder({ status: "in_Production" }), { key: null, label: "En Producción", disabled: true }],
    ["other", makeDelivered(), { key: "acknowledge", label: "Enterado" }],
    ["done", makeDelivered({}, { acknowledged_at: "2026-12-26T15:00:00Z" }), { key: "view", label: "Ver la entrega", quiet: true }],
    ["done", makeDelivered({}, { confirmed_by: "yo", executor_type: "assigned_delivery" }), { key: "view", quiet: true }],
  ])("is %s, with one button", (step, order, primary) => {
    const view = present(order);
    expect(view.step).toBe(step);
    expect(view.primary).toMatchObject(primary);
  });

  it("says who handed it over, and what Producción is correcting", () => {
    expect(present(makeDelivered()).notice).toBe("Ya la entregó Mónica Pérez, de Diseño");
    const correction = { files: [{ name: "Banner", reason: "Mal cortado" }, { name: "Vinil", reason: "Mal cortado" }] };
    expect(present(makeDeliveryOrder({ status: "in_Production" }), { correction }).notice).toBe("Mal cortado");
  });

  it("says how much is missing and of which invoice, to tell the client", () => {
    const view = present(makeDeliveryOrder({ payment_status: "parcial" }), { debt: { code: "F-1013", balance: "2600.00" } });
    expect(view.notice).toBe("Falta pagar RD$ 2,600");
    expect(getDeliveryPage(view, {}).summary).toMatchObject({ title: "Falta pagar RD$ 2,600", detail: "De la factura F-1013. Cuando Control de caja lo registre, aquí se activa el botón." });
  });

  it("names the work that is being repeated", () => {
    const files = [makeWorkFile("Banner", { status: "in_production" }), makeWorkFile("Vinil", { status: "completed" })];
    const view = present(makeDeliveryOrder({ status: "in_Production" }, files), { correction: { files: [{ name: "Banner", reason: "Mal cortado" }] } });
    expect(view.repeated).toBe("Banner");
    expect(getDeliveryPage(view, {}).summary.detail).toBe("Banner: Mal cortado");
    expect(getHandoverFiles(view.order).map((file) => file.isReady)).toEqual([false, true]);
  });

  it("names what is handed over, and writes the message to the client", () => {
    const view = present(makeDeliveryOrder({}, [makeWorkFile("Logo"), makeWorkFile("Gorra")]));
    expect(view.works).toBe("2 trabajos: Logo, Gorra");
    expect(view.quick[0].href).toMatch(/^https:\/\/wa\.me\/18095550142\?text=.*lista/);
    expect(present(makeDeliveryOrder({ client_contact: "" })).quick[0].key).toBe("view");
  });

  it("only sends back what is still here, and only undoes what Entrega wrote", () => {
    expect(keysOf(present(makeDeliveryOrder()).menu)).toContain("return");
    expect(keysOf(present(makeDelivered()).menu)).not.toContain("return");
    const actionsOf = (order) => keysOf(getDeliveryPage(present(order), {}).actions);
    expect(actionsOf(makeDeliveryOrder())).toEqual(["return"]);
    expect(actionsOf(makeDelivered({}, { confirmed_by: "yo" }))).toEqual(["undo"]);
    expect(actionsOf(makeDelivered({}, { acknowledged_at: "2026-12-26T15:00:00Z" }))).toEqual([]);
  });

  it("says in the open order what is missing or who took it", () => {
    expect(getDeliveryPage(present(makeDeliveryOrder({ payment_status: "parcial" })), {})).toMatchObject({
      summary: { title: "Falta completar el pago" }, checks: [{ done: true }, { done: false, state: "Falta" }], primary: { label: "Entregar", disabled: true },
    });
    expect(getDeliveryPage(present(makeDelivered()), {})).toMatchObject({ summary: { eyebrow: "Ya la entregaron" }, primary: { key: "acknowledge" }, facts: [{ label: "Entregó" }, { label: "Recibió" }, { label: "Cuándo" }] });
  });
});

describe("the list of Entrega", () => {
  const old = { delivered_at: "2026-12-22T14:00:00Z" };
  const orders = [
    makeDeliveryOrder({ id: "tarde", delivery_date: "2026-12-30" }),
    makeDeliveryOrder({ id: "pronto", delivery_date: "2026-12-27" }),
    makeDeliveryOrder({ id: "urgente", delivery_date: "2026-12-31", order_type: "orden 911" }),
    makeDelivered({ id: "de-otro" }),
    makeDeliveryOrder({ id: "sin-pago", payment_status: "parcial" }),
    makeDeliveryOrder({ id: "corrigiendo", status: "in_Termination" }),
    makeDelivered({ id: "hoy" }, { confirmed_by: "yo" }),
    makeDelivered({ id: "semana", client_name: "Panadería Sol", ...old }, { confirmed_by: "yo", confirmed_at: old.delivered_at }),
    makeDelivered({ id: "guardada", is_archived_delivery: true }, { confirmed_by: "yo" }),
    makeDeliveryOrder({ id: "cancelada", status: "cancelled" }),
  ];
  const idsOf = (options) => filterDeliveryOrders(orders, { now: NOW, ...options }).map((order) => order.id);

  it("puts first what somebody else handed over, then the 911 and then the nearest date", () => {
    expect(idsOf({ group: "ready" })).toEqual(["de-otro", "urgente", "pronto", "tarde"]);
  });

  it("shows each group, and the delivered ones by period", () => {
    expect(idsOf({ group: "unpaid" })).toEqual(["sin-pago"]);
    expect(idsOf({ group: "fix" })).toEqual(["corrigiendo"]);
    expect(idsOf({ group: "done" })).toEqual(["hoy"]);
    expect(idsOf({ group: "done", period: "week" })).toEqual(["hoy", "semana"]);
    expect(idsOf({ group: "done", period: "all" })).toHaveLength(3);
  });

  it("counts the same it shows, without what waits only for Enterado", () => {
    expect(summarizeDeliveryOrders(orders, NOW)).toEqual({ ready: 3, unpaid: 1, fix: 1, done: 1, week: 2, all: 3 });
  });

  it("searches in all of them, whatever is pressed", () => {
    expect(idsOf({ search: "panaderia", group: "unpaid" })).toEqual(["semana"]);
    expect(idsOf({ search: "0142" })).not.toContain("cancelada");
  });

  it("does not give a step to what is not of Entrega", () => {
    expect(getDeliveryStep({ status: "in_Design" })).toBeNull();
  });
});

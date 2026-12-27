import { describe, expect, it } from "vitest";
import { filterSemiAdminOrders, summarizeSemiAdminOrders } from "../utils/semiAdminOrderFilters";
import { canChangeHolder, canCollectOrder, canSendToProduction, isOwnOfSemiAdmin } from "../utils/semiAdminOrderRules";
import { getHolders, getSemiAdminPage, isDesignedBy, presentSemiAdminOrder } from "../utils/semiAdminOrderView";
import { makeDelivered } from "../test-utils/delivery-orders";
import { AUTHORIZED, makeQuoteOrder } from "../test-utils/quote-orders";

const NOW = new Date("2026-12-26T16:00:00Z");
const NAMES = { yo: "Tomás Reyes", monica: "Mónica Pérez", carla: "Carla Ruiz", julia: "Julia Mota", eladio: "Eladio Díaz" };
const FILES = { order_files: [], order_production_files: [], preview_image: "" };
// An order of Carla, designed by Mónica, that Julia has in Caja. "yo" has no part in it.
const make = (order = {}) => makeQuoteOrder({ status: "Pending", designer_id: null, quote_id: null, ...FILES, ...order });
const contextOf = (more = {}) => ({ actorId: "yo", names: NAMES, invoice: null, invoicesOn: false, handoff: null, now: NOW, ...more });
const present = (order, more) => presentSemiAdminOrder(order, contextOf(more));
const invoiceOf = (status, more) => ({ id: "f1", code: "F-1001", status, total: 1000, paid: 0, owner_id: "monica", ...more });

describe("whose turn it is", () => {
  it.each([
    ["their own new order", make({ created_by: "yo", seller_id: "yo" }), { key: "send_to_designer", label: "Enviar a Diseño" }, true],
    ["one of theirs whose client brought the design", make({ seller_id: "yo", order_design_type: "EXTERNAL_DESING" }), { key: "send_to_quote", label: "Enviar a Caja" }, true],
    ["a new one of Ventas", make(), { key: null, label: "En Ventas", disabled: true }, false],
    ["one in Diseño without files", make({ status: "in_Design", designer_id: "monica" }), { key: "take", label: "Tomar Diseño", quiet: true }, false],
    ["one in Diseño with files", make({ status: "in_Design", designer_id: "monica", preview_image: "r2://order-previews/v.png" }), { key: null, label: "En Diseño", disabled: true }, false],
    ["one in Caja without a payment", make({ status: "in_Quote", quote_id: "julia" }), { key: "take", label: "Tomar Caja" }, false],
    ["one in Caja with a payment", make({ status: "in_Quote", quote_id: "julia", payment_status: "parcial" }), { key: null, label: "En Caja" }, false],
    ["one they have in Caja", make({ status: "in_Quote", quote_id: "yo" }), { key: "pay" }, true],
    ["one that Caja authorized, of theirs", make({ status: "in_Quote", quote_id: "julia", payment_status: "pagado", order_design_type: "EXTERNAL_DESING", seller_id: "yo", ...AUTHORIZED }), { key: "route_production", label: "Enviar a Producción" }, true],
    ["one in Producción", make({ status: "in_Production", created_by: "yo" }), { key: null, label: "En Producción" }, false],
    ["one of theirs in Entrega", make({ status: "in_Completed", payment_status: "pagado", created_by: "yo", delivery_id: "eladio" }), { key: "deliver", label: "Entregar" }, true],
    ["one of theirs in Entrega that owes", make({ status: "in_Completed", payment_status: "parcial", created_by: "yo", delivery_id: "eladio", quote_id: "julia" }), { key: null, label: "Falta el pago" }, false],
    ["one of somebody else in Entrega", make({ status: "in_Completed", payment_status: "pagado", delivery_id: "eladio" }), { key: "take", label: "Tomar Entrega" }, false],
    ["a blocked one", make({ status: "in_Design", operational_status: "blocked" }), { key: null, label: "En Diseño", reason: "Esta orden está bloqueada" }, false],
    ["a cancelled one", make({ status: "cancelled", cancellation_reason: "Cambió de idea" }), { key: null, label: "Cancelada", reason: "Cambió de idea" }, false],
  ])("%s", (_name, order, action, isMine) => {
    const view = present(order);
    expect(view.primary).toMatchObject(action);
    expect(view.isMine).toBe(isMine);
  });

  it("asks for the invoice of an order whose client brought the design, and collects the one they have in Caja", () => {
    const mine = make({ seller_id: "yo", created_by: "yo", order_design_type: "EXTERNAL_DESING", preview_image: "r2://order-previews/v.png", order_file_url: "r2://order-docs/a.png" });
    expect(present(mine, { invoicesOn: true }).primary).toMatchObject({ key: "invoice", label: "Crear factura" });
    const inQuote = make({ status: "in_Quote", quote_id: "yo", designer_id: "monica" });
    expect(present(inQuote, { invoice: invoiceOf("sent") }).primary).toEqual({ key: "collect", label: "Cobrar factura" });
    expect(present({ ...inQuote, quote_id: "julia" }, { invoice: invoiceOf("sent") }).primary.key).toBe("take");
  });

  it("collects the rest before handing it over, if they have its Caja", () => {
    const order = make({ status: "in_Completed", payment_status: "parcial", created_by: "yo", quote_id: "yo", delivery_id: "eladio", ...AUTHORIZED });
    expect(present(order).primary).toMatchObject({ key: "pay", label: "Completar pago" });
    expect(canCollectOrder(order, null, "julia")).toBe(false);
  });
});

describe("a file that Producción returned", () => {
  const files = [{ id: "a", public_label: "Banner", problem: "La medida está mal" }, { id: "b", public_label: "Logo", problem: null }];
  const order = make({ status: "in_Production", designer_id: "yo", order_production_files: files });

  it("comes back to whoever designed it", () => {
    const view = present(order);
    expect(view).toMatchObject({ isMine: true, returned: true });
    expect(isDesignedBy(order, { actorId: "yo" })).toBe(true);
    expect(present({ ...order, designer_id: "monica" }).isMine).toBe(false);
  });

  it("stops being returned once Diseño answered or the order is ready", () => {
    expect(present({ ...order, order_production_files: [files[1]] }).returned).toBe(false);
    expect(present({ ...order, status: "in_Completed" }).returned).toBe(false);
  });
});

describe("who has it", () => {
  it.each([
    ["themselves", make({ status: "in_Quote", quote_id: "yo" }), { name: "La tienes tú", isMe: true }],
    ["somebody", make({ status: "in_Design", designer_id: "monica" }), { name: "Mónica Pérez", text: "Diseño la tiene" }],
    ["nobody yet", make({ status: "in_Quote" }), { name: "Por asignar", text: "Nadie de Caja la ha tomado" }],
    ["whoever has to send it, once Caja said yes", make({ status: "in_Quote", quote_id: "julia", designer_id: "monica", payment_status: "pagado", ...AUTHORIZED }), { name: "Mónica Pérez", text: "Falta enviarla a Producción" }],
    ["Producción", make({ status: "in_Production" }), { name: "Producción", text: "La está trabajando" }],
    ["whoever handed it over", makeDelivered(), { name: "Mónica Pérez", isPerson: true }],
    ["themselves, when they handed it over", makeDelivered({}, { confirmed_by: "yo", executor_type: "semi_admin", executor_name: "Tomás Reyes" }), { name: "La entregaste tú", isMe: true }],
  ])("%s", (_name, order, holder) => {
    expect(present(order).holder).toMatchObject(holder);
  });

  it("offers to take the stage it is in, or to pass it when they have it", () => {
    const actionsOf = (order) => Object.fromEntries(getHolders(order, contextOf()).map((holder) => [holder.key, holder.action?.key || null]));
    expect(actionsOf(make({ status: "in_Quote", quote_id: "julia", designer_id: "monica" }))).toEqual({ sales: null, design: null, quote: "take", delivery: null });
    expect(actionsOf(make({ status: "in_Quote", quote_id: "yo", designer_id: "monica" })).quote).toBe("pass");
    expect(actionsOf(make({ status: "in_Quote", quote_id: "julia", payment_status: "parcial" })).quote).toBeNull();
    expect(actionsOf(make({ order_design_type: "EXTERNAL_DESING" }))).not.toHaveProperty("design");
  });

  it("does not change hands in Producción, blocked or once it is over", () => {
    for (const change of [{ status: "in_Production" }, { status: "in_Delivered" }, { status: "Pending" }, { status: "in_Completed", operational_status: "blocked" }]) {
      expect(canChangeHolder(make(change))).toBe(false);
    }
    expect(canChangeHolder(make({ status: "in_Completed" }))).toBe(true);
  });
});

describe("the open order", () => {
  const pageOf = (order, more) => getSemiAdminPage(present(order, more), contextOf(more));

  it("says who has it and that they will be told", () => {
    expect(pageOf(make({ status: "in_Design", designer_id: "monica" }))).toMatchObject({
      summary: { eyebrow: "Diseño", title: "La tiene Mónica Pérez", detail: "Si hace falta, puedes tomar Diseño y seguir tú. Mónica recibirá un aviso con el motivo." }, primary: { key: "take" },
    });
    expect(pageOf(make({ status: "in_Quote" })).summary.title).toBe("Caja no la ha tomado");
  });

  it("tells theirs apart from the ones they only have", () => {
    const ready = { status: "in_Completed", payment_status: "pagado" };
    expect(pageOf(make({ ...ready, created_by: "yo", delivery_id: "eladio" })).summary).toMatchObject({ eyebrow: "Es tuya", detail: "La tiene Eladio Díaz, de Entrega. Si la entregas tú, recibe el aviso." });
    expect(pageOf(make({ ...ready, delivery_id: "yo" })).summary.eyebrow).toBe("Te toca a ti");
  });

  it("has no button when there is nothing to do, and says who took it at the end", () => {
    expect(pageOf(make({ status: "in_Production" }))).toMatchObject({ summary: { title: "Se está produciendo" }, primary: null });
    expect(pageOf(makeDelivered()).facts[0]).toEqual({ label: "Entregó", value: "Mónica Pérez, de Diseño" });
  });

  it("works in Caja as that section does", () => {
    const page = pageOf(make({ status: "in_Quote", quote_id: "yo", designer_id: "monica" }));
    expect(page.checks.length).toBeGreaterThan(0);
    expect(page.menu.map((action) => action.key)).toEqual(["return"]);
  });

  it("opens the screen of Diseño only for the ones they design", () => {
    const order = make({ status: "in_Design", designer_id: "yo" });
    expect(isDesignedBy(order, contextOf())).toBe(true);
    expect(isDesignedBy({ ...order, designer_id: "monica" }, contextOf())).toBe(false);
    expect(isDesignedBy({ ...order, status: "in_Production" }, contextOf())).toBe(false);
  });
});

it("knows theirs, and who sends to Producción", () => {
  expect(["created_by", "seller_id", "designer_id"].every((column) => isOwnOfSemiAdmin({ [column]: "yo" }, "yo"))).toBe(true);
  expect(isOwnOfSemiAdmin({ quote_id: "yo", delivery_id: "yo" }, "yo")).toBe(false);
  expect(isOwnOfSemiAdmin({}, undefined)).toBe(false);
  expect(canSendToProduction(make({ designer_id: "yo" }), "yo")).toBe(true);
  expect(canSendToProduction(make({ seller_id: "yo", designer_id: "monica" }), "yo")).toBe(false);
});

describe("the list", () => {
  const orders = [
    make({ id: "de-ventas", created_at: "2026-12-26T10:00:00Z" }),
    make({ id: "mia-tarde", created_by: "yo", seller_id: "yo", delivery_date: "2026-12-30" }),
    make({ id: "mia-urgente", created_by: "yo", seller_id: "yo", delivery_date: "2026-12-31", order_type: "orden 911" }),
    make({ id: "atrasada", status: "in_Design", designer_id: "monica", delivery_date: "2020-01-01" }),
    make({ id: "produciendo", status: "in_Production", created_by: "yo", delivery_date: "2026-12-28" }),
    makeDelivered({ id: "vieja", client_name: "Panadería Sol", delivered_at: "2020-01-01T12:00:00Z" }, { confirmed_at: "2020-01-01T12:00:00Z" }),
    make({ id: "archivada", is_archived_admin: true, created_by: "yo" }),
  ];
  const views = orders.map((order) => present(order));
  const idsOf = (options) => filterSemiAdminOrders(views, { actorId: "yo", ...options }).map((view) => view.id);

  it("starts with what they have to do, the 911 first", () => {
    expect(idsOf({})).toEqual(["mia-urgente", "mia-tarde"]);
    expect(idsOf({ firstId: "mia-tarde" })).toEqual(["mia-tarde", "mia-urgente"]);
  });

  it("shows their own, or the ones of everybody by stage", () => {
    expect(idsOf({ scope: "own" })).toEqual(["mia-urgente", "produciendo", "mia-tarde"]);
    expect(idsOf({ scope: "all", stage: "design" })).toEqual(["atrasada"]);
    expect(idsOf({ scope: "all" })).toHaveLength(5);
  });

  it("finds also the ones that are over", () => {
    expect(idsOf({ search: "panaderia" })).toEqual(["vieja"]);
  });

  it("counts what it shows, and what is late", () => {
    const summary = summarizeSemiAdminOrders(views, { scope: "all", actorId: "yo" });
    expect(summary.scopes).toEqual({ mine: 2, own: 3, all: 5 });
    expect(summary.stages).toMatchObject({ sales: { total: 3 }, design: { total: 1, late: 1 }, production: { total: 1 }, done: { total: 0, late: 0 } });
  });
});

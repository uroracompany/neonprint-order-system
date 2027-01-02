import { describe, expect, it } from "vitest";
import { getQuotePage, presentQuoteOrder } from "../utils/quoteOrderView";
import { AUTHORIZED, ME, makeQuoteOrder } from "../test-utils/quote-orders";

const present = (order) => presentQuoteOrder(makeQuoteOrder(order), { actorId: ME, now: new Date("2026-12-24T15:00:00Z") });
const page = (order) => getQuotePage(present(order));
const menuOf = (order) => present(order).menu.map(({ key }) => key);
const PARTIAL = { payment_status: "parcial", status: "in_Production", ...AUTHORIZED };

describe("the next step of an order without an invoice of Control de caja", () => {
  it.each([
    ["passes the one that is paid", { payment_status: "pagado" }, "Pagada, falta pasarla a Producción", { key: "pass_confirmed", label: "Terminar de pasar" }],
    ["collects the rest", PARTIAL, "Falta cobrar el resto", { key: "pay", label: "Completar pago" }],
    ["waits for Diseño without a payment", {}, "Todavía está en Diseño", { disabled: true }],
    ["stops with a blocked order", { operational_status: "blocked", payment_status: "pagado" }, "Esta orden está bloqueada", { disabled: true }],
  ])("%s", (_name, order, notice, primary) => {
    const view = present(order);
    expect(view.notice).toBe(notice);
    expect(view.primary).toMatchObject(primary);
    expect(view.primary.disabled ? view.primary.reason : view.primary.key).toBeTruthy();
    // A grey button is never repeated in the row of the table.
    expect(view.rowAction).toBe(view.primary.disabled ? null : view.primary);
  });

  it("offers in the menu only what the order allows", () => {
    expect(menuOf({})).toEqual(["view", "whatsapp"]);
    expect(menuOf({ client_id: null, client_contact: "" })).toEqual(["view", "link_client"]);
    expect(menuOf({ payment_status: "pagado" })).toEqual(["view", "whatsapp", "archive"]);
  });

  it("does not repeat the payment on a cancelled order", () => {
    expect(present({ status: "cancelled" }).showPaymentOnCard).toBe(false);
  });
});

describe("the page of an order without an invoice", () => {
  it("offers to finish passing what is paid", () => {
    expect(page({ payment_status: "credito" })).toMatchObject({ summary: { title: "Ya está pagada" }, primary: { key: "pass_confirmed" } });
  });

  it("says that it is not delivered while the rest is owed", () => {
    expect(page(PARTIAL).summary.detail).toMatch(/No se entrega hasta que esté pagada/);
    expect(page(PARTIAL).primary).toBeNull();
    expect(page({ ...PARTIAL, payment_status: "pagado" }).summary.detail).toBe("");
  });

  it("keeps the client and the archive in its menu", () => {
    expect(page({ client_id: null, payment_status: "pagado" }).menu.map(({ key }) => key)).toEqual(["link_client", "archive"]);
    expect(page({}).actions.map(({ key }) => key)).toEqual(["copy_link"]);
  });
});

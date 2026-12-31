import { describe, expect, it } from "vitest";
import { getPaymentTitle, getQuotePage, presentQuoteOrder } from "../utils/quoteOrderView";
import { AUTHORIZED, ME, WITHOUT_AREA, makeQuoteOrder } from "../test-utils/quote-orders";

const present = (order) => presentQuoteOrder(makeQuoteOrder(order), { actorId: ME, now: new Date("2026-12-24T15:00:00Z") });
const page = (order, options) => getQuotePage(present(order), options);
const menuOf = (order) => present(order).menu.map(({ key }) => key);

describe("the next step of an order of Caja", () => {
  it.each([
    ["collects it", {}, "Falta registrar el pago", { key: "pay", label: "Registrar pago" }],
    ["authorises it once it has its payment", { payment_status: "pagado" }, "Todo listo para autorizar", { key: "authorize", label: "Autorizar Producción" }],
    ["authorises it with a partial payment", { payment_status: "parcial" }, "Todo listo para autorizar", { key: "authorize" }],
    ["waits for the files of Diseño", { payment_status: "credito", order_production_files: [] }, "Diseño debe subir los archivos", { disabled: true, label: "Autorizar Producción" }],
    ["waits for the area of a file", { payment_status: "pagado", order_production_files: [WITHOUT_AREA] }, "Diseño debe elegir el área de 1 archivo", { disabled: true }],
    ["waits for the files of whoever created it", { payment_status: "pagado", order_design_type: "EXTERNAL_DESING", designer_id: null, order_production_files: [] }, "Quien la creó debe subir los archivos", { disabled: true }],
    ["waits for Diseño to send what was authorised", { payment_status: "pagado", ...AUTHORIZED }, "Autorizada, Diseño la envía a Producción", { disabled: true, label: "Producción autorizada" }],
    ["collects the rest", { payment_status: "parcial", status: "in_Production", ...AUTHORIZED }, "Falta cobrar el resto", { key: "pay", label: "Completar pago" }],
    ["waits for the order", { status: "in_Design" }, "Todavía está en Diseño", { disabled: true, label: "Registrar pago" }],
    ["waits for what it returned", { status: "in_Design", return_reason: " Falta la medida " }, "Falta la medida", { disabled: true, reason: "Espera a que la devuelvan corregida" }],
    ["stops with a blocked order", { operational_status: "blocked" }, "Esta orden está bloqueada", { disabled: true }],
  ])("%s", (_name, order, notice, primary) => {
    const view = present(order);
    expect(view.notice).toBe(notice);
    expect(view.primary).toMatchObject(primary);
    expect(view.primary.disabled ? view.primary.reason : view.primary.key).toBeTruthy();
    // A grey button is never repeated in the row of the table.
    expect(view.rowAction).toBe(view.primary.disabled ? null : view.primary);
  });

  it("offers in the menu only what the order allows", () => {
    expect(menuOf({})).toEqual(["view", "whatsapp", "return"]);
    expect(menuOf({ client_id: null, client_contact: "" })).toEqual(["view", "link_client", "return"]);
    expect(menuOf({ payment_status: "parcial" })).toContain("pay");
    expect(menuOf({ payment_status: "pagado" })).toEqual(["view", "pay", "whatsapp", "archive"]);
    expect(present({ order_design_type: "EXTERNAL_DESING", designer_id: null }).menu.at(-1).label).toBe("Devolver a quien la creó");
  });

  it("names the payment by what is left to do", () => {
    expect(getPaymentTitle(makeQuoteOrder())).toBe("Registrar pago");
    expect(getPaymentTitle(makeQuoteOrder({ payment_status: "parcial" }))).toBe("Completar pago");
    expect(getPaymentTitle(makeQuoteOrder({ payment_status: "pagado" }))).toBe("Corregir pago");
  });

  it("does not repeat the payment on a cancelled order", () => {
    expect(present({ status: "cancelled" }).showPaymentOnCard).toBe(false);
  });
});

describe("the page of an order of Caja", () => {
  it("says what is missing and ticks what is done", () => {
    expect(page({})).toMatchObject({
      summary: { eyebrow: "Para autorizar Producción", title: "Falta el pago" },
      checks: [{ label: "Factura", done: false, state: "Falta" }, { label: "Pago", done: false, state: "Falta" }],
      primary: { key: "authorize", disabled: true, reason: "Falta registrar el pago" },
    });
    expect(page({ payment_status: "pagado", invoice_number: "F-1048" })).toMatchObject({
      summary: { title: "Todo está listo" },
      checks: [{ done: true, state: "F-1048" }, { done: true, state: "Pagado" }],
      primary: { disabled: false },
    });
  });

  it("says in the summary which files are missing, because Caja does not see them", () => {
    const { summary, checks, primary } = page({ payment_status: "pagado", order_production_files: [WITHOUT_AREA, { ...WITHOUT_AREA, id: "f3" }] });
    expect(summary).toMatchObject({ title: "Faltan los archivos", detail: "Diseño debe elegir el área de 2 archivos." });
    expect(checks.map(({ label }) => label)).toEqual(["Factura", "Pago"]);
    expect(primary).toMatchObject({ disabled: true, reason: "Diseño debe elegir el área de 2 archivos" });
  });

  it("does not authorise over a payment that was not saved", () => {
    expect(page({ payment_status: "parcial" }, { hasUnsaved: true })).toMatchObject({ summary: { title: "Guarda el pago" }, primary: { disabled: true } });
  });

  it("warns that a partial payment is not delivered", () => {
    expect(page({ payment_status: "parcial" }).summary.detail).toMatch(/no se entrega hasta cobrar el resto/);
    expect(page({ payment_status: "parcial", ...AUTHORIZED }).summary.detail).toMatch(/Diseño la envía a Producción\. Con pago parcial/);
    expect(page({ payment_status: "parcial", status: "in_Completed", ...AUTHORIZED }).summary.detail).toMatch(/No se entrega hasta que esté pagada/);
  });

  it("offers nothing to authorise in the other stages", () => {
    expect(page({ status: "in_Production", payment_status: "pagado", ...AUTHORIZED })).toMatchObject({ checks: [], primary: null });
    expect(page({ status: "in_Design", return_reason: "Falta la medida" }).summary).toMatchObject({ eyebrow: "La devolviste", detail: "Falta la medida" });
  });

  it("does not offer the files nor the history", () => {
    expect(page({ client_id: null }).menu.map(({ key }) => key)).toEqual(["link_client", "return"]);
    expect(page({}).actions.map(({ key }) => key)).toEqual(["copy_link"]);
  });
});

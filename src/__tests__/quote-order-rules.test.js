import { describe, expect, it } from "vitest";
import {
  canArchiveQuoteOrder,
  canAuthorizeProduction,
  canLinkClient,
  canReturnFromQuote,
  checkPayment,
  getPaymentChoices,
  getPaymentMode,
  getQuoteFiles,
} from "../utils/quoteOrderRules";
import { AUTHORIZED, ME, WITHOUT_AREA, makeQuoteOrder } from "../test-utils/quote-orders";

const PENDING = "Pending_Payment";
const paid = (extra) => makeQuoteOrder({ payment_status: "pagado", invoice_number: "F-1", ...extra });
const partial = (extra) => makeQuoteOrder({ payment_status: "parcial", invoice_number: "F-1", ...extra });

describe("what Caja can do with a payment", () => {
  it.each([
    ["collects what is pending", {}, "register", ["parcial", "credito", "pagado"]],
    ["collects the rest of a partial payment", { payment_status: "parcial" }, "register", ["pagado"]],
    ["corrects a payment nobody relied on yet", { payment_status: "pagado" }, "correct", [PENDING, "parcial"]],
    ["leaves the credit as it is", { payment_status: "credito" }, null, []],
    ["leaves a paid order that was authorised", { payment_status: "pagado", ...AUTHORIZED }, null, []],
    ["collects the rest once it is in Producción", { payment_status: "parcial", status: "in_Production", ...AUTHORIZED }, "complete", ["credito", "pagado"]],
    ["collects the rest once it is finished", { payment_status: "parcial", status: "in_Completed", ...AUTHORIZED }, "complete", ["credito", "pagado"]],
    ["waits if it went to Producción without its authorisation", { payment_status: "parcial", status: "in_Production" }, null, []],
    ["waits while the order is authorised and still in Caja", { payment_status: "parcial", ...AUTHORIZED }, null, []],
    ["waits until the order arrives", { status: "in_Design" }, null, []],
    ["does nothing with a cancelled order", { status: "cancelled" }, null, []],
    ["does nothing with a blocked order", { operational_status: "blocked" }, null, []],
    ["does nothing with an archived order", { is_archived_quote: true }, null, []],
    ["does nothing with an order someone else archived", { is_archived_admin: true }, null, []],
  ])("%s", (_name, order, mode, choices) => {
    expect(getPaymentMode(makeQuoteOrder(order))).toBe(mode);
    expect(getPaymentChoices(makeQuoteOrder(order))).toEqual(choices);
  });
});

describe("what can be saved of a payment", () => {
  const check = (order, draft) => checkPayment(order, { status: "", invoice: "", ...draft });

  it("does not save anything until something is written", () => {
    expect(check(makeQuoteOrder(), {})).toMatchObject({ canSave: false, problem: "" });
  });

  it("saves only the code when no state was chosen", () => {
    expect(check(makeQuoteOrder(), { invoice: " F-1048 " })).toMatchObject({ canSave: true, isInvoiceOnly: true, invoice: "F-1048" });
    expect(check(makeQuoteOrder({ invoice_number: "F-1048" }), { invoice: "F-1048" })).toMatchObject({ canSave: false, isInvoiceOnly: false });
  });

  it.each(["parcial", "credito", "pagado"])("asks for the invoice code before %s", (status) => {
    expect(check(makeQuoteOrder(), { status })).toMatchObject({ canSave: false, problem: expect.stringMatching(/^Escribe el código de factura/) });
    expect(check(makeQuoteOrder(), { status, invoice: "F-1" })).toMatchObject({ canSave: true, status, invoice: "F-1" });
  });

  it("asks for a registered client before the credit, and says that first", () => {
    const order = makeQuoteOrder({ client_id: null });
    expect(check(order, { status: "credito" })).toMatchObject({ canSave: false, needsClient: true, problem: expect.stringMatching(/cliente registrado/) });
    expect(check(order, { status: "pagado", invoice: "F-1" })).toMatchObject({ canSave: true, needsClient: false });
  });

  it("waits for the code that whoever attends the client writes", () => {
    const order = makeQuoteOrder({ invoice_assignment_mode: "seller" });
    expect(check(order, { status: "pagado", invoice: "inventado" })).toMatchObject({ writesInvoice: false, canSave: false, problem: expect.stringMatching(/^Falta que quien atiende al cliente registre/) });
    expect(check({ ...order, invoice_number: "F-9" }, { status: "pagado", invoice: "inventado" })).toMatchObject({ canSave: true, invoice: "F-9" });
  });

  it("keeps the code once something was collected", () => {
    expect(check(partial(), { status: "pagado", invoice: "otro" })).toMatchObject({ writesInvoice: false, invoice: "F-1", canSave: true });
    expect(check(paid(), { status: "parcial", invoice: "otro" })).toMatchObject({ mode: "correct", writesInvoice: false, invoice: "F-1", canSave: true });
  });

  it("does not take a state the payment cannot go to", () => {
    expect(check(partial(), { status: "credito" })).toMatchObject({ status: "", canSave: false });
    expect(check(paid(), { status: "credito" })).toMatchObject({ status: "", canSave: false });
  });
});

describe("what goes to Producción", () => {
  it("authorises an order with its payment and its files", () => {
    expect(canAuthorizeProduction(makeQuoteOrder())).toBe(false);
    for (const status of ["pagado", "credito", "parcial"]) expect(canAuthorizeProduction(makeQuoteOrder({ payment_status: status }))).toBe(true);
  });

  it("does not authorise without files, without an area, twice or while it is stopped", () => {
    expect(canAuthorizeProduction(paid({ order_production_files: [] }))).toBe(false);
    expect(canAuthorizeProduction(paid({ order_production_files: [WITHOUT_AREA] }))).toBe(false);
    expect(canAuthorizeProduction(paid(AUTHORIZED))).toBe(false);
    expect(canAuthorizeProduction(paid({ operational_status: "blocked" }))).toBe(false);
    expect(canAuthorizeProduction(paid({ status: "in_Design" }))).toBe(false);
  });

  it("counts the files of whoever makes the design", () => {
    const files = [{ id: "a", url: "r2://order-docs/a.png", production_area_code: "digital", design_asset_role: "client_source" }, { ...WITHOUT_AREA }];
    expect(getQuoteFiles(makeQuoteOrder({ order_production_files: files }))).toEqual({ total: 1, withoutArea: 1, ready: false });
    expect(getQuoteFiles(makeQuoteOrder({ order_design_type: "EXTERNAL_DESING", order_production_files: files }))).toEqual({ total: 1, withoutArea: 0, ready: true });
  });
});

describe("the other steps of Caja", () => {
  it("returns only what is in Caja and is not paid", () => {
    expect(canReturnFromQuote(makeQuoteOrder())).toBe(true);
    expect(canReturnFromQuote(paid())).toBe(false);
    expect(canReturnFromQuote(makeQuoteOrder({ status: "in_Design" }))).toBe(false);
    expect(canReturnFromQuote(makeQuoteOrder({ is_archived_quote: true }))).toBe(false);
  });

  it("chooses a client only for an order that has none", () => {
    expect(canLinkClient(makeQuoteOrder({ client_id: null }))).toBe(true);
    expect(canLinkClient(makeQuoteOrder())).toBe(false);
    expect(canLinkClient(makeQuoteOrder({ client_id: null, status: "cancelled" }))).toBe(false);
  });

  it("archives only what is paid or on credit, once", () => {
    expect(canArchiveQuoteOrder(paid(), ME)).toBe(true);
    expect(canArchiveQuoteOrder(makeQuoteOrder({ payment_status: "credito" }), ME)).toBe(true);
    expect(canArchiveQuoteOrder(partial(), ME)).toBe(false);
    expect(canArchiveQuoteOrder(makeQuoteOrder(), ME)).toBe(false);
    expect(canArchiveQuoteOrder(paid({ is_archived_quote: true }), ME)).toBe(false);
  });
});

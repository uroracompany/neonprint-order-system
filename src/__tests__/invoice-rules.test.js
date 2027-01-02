import { describe, expect, it } from "vitest";
import {
  canAdminVoidInvoice, canChangeBillingCode, canCompleteInvoicedOrder, canCorrectInReview, canVoidInvoice, canWriteInvoice, checkInvoiceDraft, checkPaymentDraft, getCollectModes,
  getInvoiceDraft, getPaymentDraft, getRulingInvoice, isInvoiceCollectable, newInvoiceLine, toInvoiceInput,
} from "../utils/invoiceRules";
import { filterInvoices, getAgreedAmount, getInvoiceMessage, presentInvoice, sortReviews, summarizeInvoices } from "../utils/invoiceView";
import { formatMoney, parseMoney } from "../utils/money";
import { formatPaperDate } from "../utils/orderStage";

const on = { enabled: true, actorId: "monica" };
const order = { id: "o1", status: "in_Design", payment_status: "Pending_Payment", designer_id: "monica", created_by: "carla", seller_id: "carla", order_design_type: "INTERNAL_DESING", client_id: "c1" };
const external = { ...order, status: "Pending", designer_id: null, order_design_type: "EXTERNAL_DESING" };
const invoice = {
  id: "f1", order_id: "9f3a409f-0000", code: "F-1001", status: "sent", owner_id: "monica", owner_name: "Mónica Pérez", client_id: "c1", client_name: "Boutique Lía", client_phone: "8095550111",
  total: 10000, paid: 0, balance: 10000, discount: 0, payment_plan: "full", planned_amount: null, client_location: "shop", items: [], payments: [], order: { ...order, status: "in_Quote" },
  sent_at: "2026-12-25T18:00:00Z",
};

describe("who writes, completes and voids an invoice", () => {
  it("is whoever has the order, only with the switch on and before any payment", () => {
    expect(canWriteInvoice(order, null, on)).toBe(true);
    expect(canWriteInvoice(external, null, { ...on, actorId: "carla" })).toBe(true);
    for (const [changed, current, options] of [
      [order, null, { ...on, enabled: false }],
      [order, null, { ...on, actorId: "luis" }],
      [{ ...order, payment_status: "parcial" }, null, on],
      [{ ...order, operational_status: "blocked" }, null, on],
      [{ ...order, is_archived_designer: true }, null, on],
      [{ ...order, status: "in_Quote" }, null, on],
      [order, invoice, on],
      [{ ...external, order_design_type: "INTERNAL_DESING" }, null, { ...on, actorId: "carla" }],
    ]) expect(canWriteInvoice(changed, current, options)).toBe(false);
    expect(canWriteInvoice(order, { ...invoice, status: "returned" }, on)).toBe(true);
  });

  it("keeps the flow of always for an order with a draft or a returned invoice", () => {
    expect(["draft", "returned", "void"].map((status) => getRulingInvoice({ ...invoice, status }))).toEqual([null, null, null]);
    expect(getRulingInvoice(invoice)).toBe(invoice);
    expect(canCompleteInvoicedOrder({ ...order, status: "in_Quote" }, invoice, "monica")).toBe(true);
    expect(canCompleteInvoicedOrder({ ...order, status: "in_Quote" }, null, "monica")).toBe(false);
    expect(canCompleteInvoicedOrder({ ...order, status: "in_Production" }, invoice, "monica")).toBe(false);
  });

  it("voids without payments for its people, and with payments only for Administración before Producción", () => {
    expect(canVoidInvoice(invoice, { actorId: "monica" })).toBe(true);
    expect(canVoidInvoice(invoice, { actorId: "carla" })).toBe(false);
    expect(canVoidInvoice({ ...invoice, status: "draft" }, { actorId: "luis", canWrite: true })).toBe(true);
    expect(canVoidInvoice({ ...invoice, status: "partial" }, { actorId: "monica" })).toBe(false);
    expect(canVoidInvoice(null, { actorId: "monica", canWrite: true })).toBe(false);
    expect(canAdminVoidInvoice({ ...invoice, status: "partial" })).toBe(true);
    expect(canAdminVoidInvoice({ ...invoice, status: "paid", order: { ...order, status: "in_Production" } })).toBe(false);
    expect(["draft", "credit", "void"].some((status) => canAdminVoidInvoice({ ...invoice, status }))).toBe(false);
  });
});

describe("the invoice while it is written", () => {
  const draftOf = (more) => ({ ...getInvoiceDraft(null), lines: [newInvoiceLine({ description: "Lona", quantity: "2", price: "1,250.50" })], ...more });
  const check = (more, { hasClient = true, hasReceipt = true } = {}) => checkInvoiceDraft(draftOf(more), { hasClient, hasReceipt });

  it("starts with the work of the order, and a saved one with its own lines", () => {
    const [line, ...rest] = getInvoiceDraft(null, { description: " Banner 3 x 2 \n\nCon ojales " }).lines;
    expect(rest).toEqual([]);
    expect(line).toMatchObject({ description: "Banner 3 x 2, Con ojales", quantity: "1", price: "" });
    expect(getInvoiceDraft(null, { description: "Banner 3 x 2.\nCon ojales" }).lines[0].description).toBe("Banner 3 x 2. Con ojales");
    expect(getInvoiceDraft(null, { description: "x".repeat(900) }).lines[0].description).toHaveLength(300);
    expect(getInvoiceDraft({ items: [{ description: "Lona", quantity: 1, unit_price: 5 }] }, { description: "Otra" }).lines[0].description).toBe("Lona");
  });

  it("adds up its lines, its discount and what stays pending", () => {
    expect(check({ discount: "101", location: "whatsapp", plan: "partial", amount: "1000" })).toMatchObject({ subtotal: 2501, total: 2400, now: 1000, left: 1400, problem: "" });
    expect(check({ location: "whatsapp" })).toMatchObject({ total: 2501, now: 2501, left: 0 });
    expect(check({ location: "whatsapp", plan: "credit" })).toMatchObject({ now: 0, left: 2501 });
  });

  it.each([
    [{ lines: [newInvoiceLine()] }, "Agrega lo que se va a cobrar"],
    [{ lines: [newInvoiceLine({ description: "Lona", price: "abc" })] }, "Revisa las cantidades y los precios"],
    [{ lines: [newInvoiceLine({ price: "100" })] }, "Falta la descripción de una línea"],
    [{ lines: [newInvoiceLine({ description: "Lona" })] }, "Falta el precio"],
    [{ discount: "2501" }, "El descuento no puede ser mayor que los productos"],
    [{ location: "whatsapp", plan: "partial" }, "Falta el monto que pagó"],
    [{ location: "whatsapp", plan: "partial", amount: "2501" }, "Si pagó todo, elige Todo"],
  ])("says what is missing: %#", (more, problem) => {
    expect(check(more).problem).toBe(problem);
  });

  it("asks for the photo of what was paid by WhatsApp, and for nothing about the payment in the shop", () => {
    for (const more of [{ plan: "full" }, { plan: "partial", amount: "100" }]) {
      expect(check({ ...more, location: "whatsapp" }, { hasReceipt: false }).problem).toBe("Falta la foto del comprobante de pago");
    }
    expect(check({ plan: "credit", location: "whatsapp" }, { hasReceipt: false }).problem).toBe("");
    expect(check({ plan: "partial", amount: "x" }, { hasReceipt: false, hasClient: false })).toMatchObject({ problem: "", now: 0 });
  });

  it("asks for credit only for a registered client", () => {
    expect(check({ location: "whatsapp", plan: "credit" }).problem).toBe("");
    expect(check({ location: "whatsapp", plan: "credit" }, { hasClient: false }).problem).toContain("cliente registrado");
  });

  it("sends numbers, without the empty lines nor what only Caja knows of someone who is in the shop", () => {
    const draft = draftOf({ note: " Hoy ", receiptId: "r1", plan: "partial", amount: "1,000" });
    draft.lines.push(newInvoiceLine());
    expect(toInvoiceInput(draft)).toEqual({ items: [{ description: "Lona", quantity: 2, unit_price: 1250.5 }], discount: 0, payment_plan: "full", planned_amount: null, client_location: "shop", note: "Hoy", receipt_file_id: null });
    expect(toInvoiceInput({ ...draft, location: "whatsapp" })).toMatchObject({ payment_plan: "partial", planned_amount: 1000, receipt_file_id: "r1" });
    expect(toInvoiceInput({ ...draft, location: "whatsapp", plan: "credit" })).toMatchObject({ payment_plan: "credit", planned_amount: null, receipt_file_id: null });
  });
});

describe("the payment", () => {
  const remote = { ...invoice, client_location: "whatsapp", receipt_file_id: "r1" };
  const later = { ...invoice, status: "partial", billing_code: "B-77" };
  const written = { code: "B-77", mode: "full", method: "cash" };
  const check = (patch, current = invoice) => checkPaymentDraft(current, { ...getPaymentDraft(current), ...written, ...patch });

  it("starts with what the client said by WhatsApp, and with nothing chosen in the shop", () => {
    expect(getPaymentDraft({ ...invoice, payment_plan: "partial", planned_amount: 4000, client_location: "whatsapp" })).toMatchObject({ mode: "partial", amount: "4,000", method: "transfer" });
    expect(getPaymentDraft({ ...invoice, status: "partial", payment_plan: "partial", planned_amount: 4000 })).toMatchObject({ mode: "", amount: "", method: "" });
    expect(getPaymentDraft(invoice)).toMatchObject({ code: "", mode: "", method: "" });
  });

  it("never takes more than what is left, nor nothing", () => {
    expect(check({})).toMatchObject({ receives: 10000, left: 0, problem: "" });
    expect(check({ mode: "partial", amount: "" }).problem).toBe("Escribe el monto recibido");
    expect(check({ mode: "partial", amount: "10,000" }).problem).toContain("elige Todo");
    expect(check({ mode: "partial", amount: "x" }).problem).toBe("Revisa el monto recibido");
    expect(check({ mode: "credit" })).toMatchObject({ receives: 0, left: 10000, problem: "", needsMethod: false });
    expect(check({ mode: "credit" }, { ...invoice, client_id: null, order: null })).toMatchObject({ needsClient: true });
  });

  it("always needs the billing code, and says what else is missing", () => {
    expect(check({ code: "  " }).problem).toBe("Escribe el código de facturación");
    expect(check({ code: "" }, later).problem).toBe("");
    expect(check({}, { ...later, billing_code: null }).problem).toBe("Agrega primero el código de facturación");
    expect(check({ mode: "" }).problem).toBe("Elige cuánto paga");
    expect(check({ method: "" }).problem).toBe("Elige la forma de pago");
  });

  it("needs the photo of what is transferred by WhatsApp after the first payment", () => {
    const transfer = { method: "transfer" };
    expect(check(transfer, remote).problem).toBe("");
    expect(check(transfer, { ...remote, receipt_file_id: null }).problem).toBe("Falta la foto del comprobante de pago");
    expect(check(transfer, { ...remote, ...later, client_location: "whatsapp" }).problem).toBe("Falta la foto del comprobante de pago");
    expect(check({ ...transfer, receipt: { fileId: "r2" } }, { ...later, client_location: "whatsapp" }).problem).toBe("");
    expect(check({}, { ...later, client_location: "whatsapp" }).needsReceipt).toBe(false);
    expect(check(transfer, later).needsReceipt).toBe(false);
  });

  it("passes the rest to credit only while the order is being made", () => {
    const partial = { ...invoice, status: "partial" };
    expect(getCollectModes(partial)).toEqual(["full", "partial"]);
    expect(getCollectModes({ ...partial, order: { ...order, status: "in_Production" } })).toContain("credit");
  });
});

describe("while Control de facturación reviews it", () => {
  const waiting = { ...invoice, needs_review: true };

  it("is not collected until it has its code, which Caja then finds written", () => {
    expect(isInvoiceCollectable(waiting)).toBe(false);
    expect(canChangeBillingCode(waiting)).toBe(false);
    const reviewed = { ...waiting, needs_review: false, billing_code: "B-7" };
    expect(isInvoiceCollectable(reviewed)).toBe(true);
    expect(checkPaymentDraft(reviewed, getPaymentDraft(reviewed)).needsCode).toBe(false);
    expect(checkPaymentDraft(invoice, getPaymentDraft(invoice)).needsCode).toBe(true);
  });

  it("is corrected there unless the client already paid that amount from a distance", () => {
    expect(canCorrectInReview(waiting)).toBe(true);
    expect(canCorrectInReview({ ...waiting, client_location: "whatsapp" })).toBe(false);
    expect(canCorrectInReview({ ...waiting, client_location: "whatsapp", payment_plan: "credit" })).toBe(true);
    expect(canCorrectInReview(invoice)).toBe(false);
  });

  it("counts apart from what Caja has to collect", () => {
    expect(summarizeInvoices([waiting, invoice])).toMatchObject({ all: 2, review: 1, sent: 1 });
    expect(filterInvoices([waiting, invoice], { category: "sent" })).toEqual([invoice]);
    expect(filterInvoices([waiting, invoice], { category: "review" })).toEqual([waiting]);
  });

  it("is the turn of Control, and Caja sees that it waits there", () => {
    expect(presentInvoice(waiting, { reviews: true })).toMatchObject({ isNext: true, status: { label: "Por revisar" }, primary: { label: "Revisar" } });
    expect(presentInvoice(waiting, { collects: true })).toMatchObject({ isNext: false, status: { label: "Por revisar" } });
    expect(presentInvoice(invoice, { reviews: true })).toMatchObject({ isNext: false });
  });

  it("goes first to who waits in the shop, then in the order they arrived", () => {
    const at = (id, sent_at, change) => ({ ...waiting, id, sent_at, ...change });
    const list = [at("remoto", "2026-12-25T10:00:00Z", { client_location: "whatsapp" }), at("tarde", "2026-12-25T12:00:00Z"), at("temprano", "2026-12-25T11:00:00Z")];
    expect(sortReviews(list).map(({ id }) => id)).toEqual(["temprano", "tarde", "remoto"]);
  });
});

describe("the list of invoices", () => {
  const now = new Date();
  const paidToday = { ...invoice, id: "f2", code: "F-1002", status: "paid", client_name: "Hotel Marea", client_phone: "8095550112", payments: [{ amount: 10000, method: "card", received_at: now.toISOString() }] };
  const credit = { ...invoice, id: "f3", code: "F-1003", status: "credit", balance: 6000, order: null };

  it("counts, filters and looks for them", () => {
    expect(summarizeInvoices([invoice, paidToday, credit])).toMatchObject({ all: 3, sent: 1, paid: 1, credit: 1, today: 1, debtors: 1 });
    expect(filterInvoices([invoice, paidToday], { search: "marea" })).toEqual([paidToday]);
    expect(filterInvoices([invoice, paidToday], { search: "1001" })).toEqual([invoice]);
    expect(filterInvoices([invoice, paidToday], { category: "today" })).toEqual([paidToday]);
  });

  it("says what Caja has to receive, and only Caja collects", () => {
    const partial = { ...invoice, payment_plan: "partial", planned_amount: 4000, client_location: "whatsapp" };
    expect(getAgreedAmount(partial)).toBe(4000);
    expect(presentInvoice(partial, { collects: true })).toMatchObject({ amount: "RD$ 4,000", how: "Pagó una parte de RD$ 10,000", status: { label: "Por confirmar" }, primary: { label: "Confirmar pago" } });
    expect(presentInvoice(invoice, { collects: true })).toMatchObject({ amount: "RD$ 10,000", how: "Paga en Caja", primary: { label: "Revisar y cobrar" }, notice: "En el local. La envió Mónica Pérez" });
    expect(presentInvoice(partial)).toMatchObject({ primary: { label: "Ver factura" }, isNext: false });
    expect(presentInvoice(credit, { collects: true })).toMatchObject({ amount: "RD$ 6,000", primary: { label: "Registrar pago" }, notice: "Su orden ya no está en el sistema" });
  });

  it("writes the message for the client with its amounts", () => {
    const text = getInvoiceMessage({ ...invoice, items: [{ description: "Lona", amount: 10000 }], paid: 4000, balance: 6000 });
    expect(text).toContain("- Lona: RD$ 10,000");
    expect(text).toContain("Queda: RD$ 6,000");
    expect(text).toContain("tu factura F-1001");
    expect(getInvoiceMessage({ ...invoice, billing_code: "B-77" })).toContain("tu factura B-77");
  });
});

it("reads and writes money, and puts the whole date on paper", () => {
  expect(["1,250.5", "", "abc", "-3"].map(parseMoney)).toEqual([1250.5, 0, null, null]);
  // A comma before one or two digits is the cents: "12,50" was charged as 1,250.
  expect(["12,50", "1,5", "6,200", "RD$ 1,234,567.89", "350,"].map(parseMoney)).toEqual([12.5, 1.5, 6200, 1234567.89, 350]);
  expect(["1.250", "62,00,5", "6,2000", "1,250,5"].map(parseMoney)).toEqual([null, null, null, null]);
  expect(formatMoney(1250.5)).toBe("RD$ 1,250.50");
  expect(formatPaperDate("2026-12-26T02:00:00Z")).toBe("25/12/2026");
});

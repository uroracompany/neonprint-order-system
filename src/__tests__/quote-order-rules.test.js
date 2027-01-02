import { describe, expect, it } from "vitest";
import { canArchiveQuoteOrder, canCompletePayment, canLinkClient, isPaidWaiting, needsClientForCredit } from "../utils/quoteOrderRules";
import { AUTHORIZED, ME, makeQuoteOrder } from "../test-utils/quote-orders";

const paid = (extra) => makeQuoteOrder({ payment_status: "pagado", invoice_number: "F-1", ...extra });
const partial = (extra) => makeQuoteOrder({ payment_status: "parcial", invoice_number: "F-1", ...extra });

describe("an order of before the invoices that is already paid", () => {
  it.each(["pagado", "parcial", "credito"])("waits to go on with %s, without being charged again", (payment_status) => {
    expect(isPaidWaiting(makeQuoteOrder({ payment_status }))).toBe(true);
    expect(isPaidWaiting(makeQuoteOrder({ payment_status, status: "in_Design", ...AUTHORIZED }))).toBe(true);
  });

  it("does not wait without a payment, once it went on, or while it is stopped", () => {
    expect(isPaidWaiting(makeQuoteOrder())).toBe(false);
    expect(isPaidWaiting(paid({ status: "in_Production" }))).toBe(false);
    for (const stopped of [{ operational_status: "blocked" }, { is_archived_quote: true }, { is_archived_admin: true }, { status: "cancelled" }]) expect(isPaidWaiting(paid(stopped))).toBe(false);
  });
});

describe("the rest of a partial payment", () => {
  it.each(["in_Production", "in_Termination", "in_Completed"])("is collected in %s", (status) => {
    expect(canCompletePayment(partial({ status, ...AUTHORIZED }))).toBe(true);
  });

  it("is not collected before that, without its authorisation, when nothing is owed or while the order is stopped", () => {
    expect(canCompletePayment(partial(AUTHORIZED))).toBe(false);
    expect(canCompletePayment(partial({ status: "in_Production" }))).toBe(false);
    expect(canCompletePayment(paid({ status: "in_Production", ...AUTHORIZED }))).toBe(false);
    expect(canCompletePayment(partial({ status: "in_Production", ...AUTHORIZED, operational_status: "blocked" }))).toBe(false);
  });

  it("needs a registered client to be left on credit", () => {
    expect(needsClientForCredit(partial({ client_id: null }), "credito")).toBe(true);
    expect(needsClientForCredit(partial({ client_id: null }), "pagado")).toBe(false);
    expect(needsClientForCredit(partial(), "credito")).toBe(false);
  });
});

describe("the other steps of Control de caja", () => {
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

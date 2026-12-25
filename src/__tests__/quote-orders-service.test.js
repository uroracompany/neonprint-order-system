import { beforeEach, describe, expect, it, vi } from "vitest";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("../../supabaseClient", () => ({ supabase: { rpc } }));

import { acknowledgeReturn, authorizeProduction, linkOrderClient, returnOrderFromQuote, savePayment } from "../services/quoteOrdersService";
import { AUTHORIZED, ORDER_ID, makeQuoteOrder } from "../test-utils/quote-orders";

const save = (order, draft) => savePayment(makeQuoteOrder(order), { status: "", invoice: "", ...draft });
const names = () => rpc.mock.calls.map(([name]) => name);

beforeEach(() => {
  rpc.mockReset().mockResolvedValue({ data: { id: ORDER_ID, updated_at: "v2" }, error: null });
});

describe("saving a payment of Caja", () => {
  it("saves the code and the full payment together, bound to the version that was seen", async () => {
    await save({}, { status: "pagado", invoice: " F-1048 " });
    expect(rpc).toHaveBeenCalledExactlyOnceWith("quote_save_cashier_payment", {
      p_order_id: ORDER_ID, p_invoice_number: "F-1048", p_payment_status: "pagado", p_expected_updated_at: "v1",
    });
  });

  it.each(["parcial", "credito"])("saves the code first for %s, and then the payment over that version", async (status) => {
    await save({}, { status, invoice: "F-1048" });
    expect(rpc.mock.calls).toEqual([
      ["quote_assign_invoice_code", { p_order_id: ORDER_ID, p_invoice_number: "F-1048", p_expected_updated_at: "v1" }],
      ["quote_save_cashier_payment", { p_order_id: ORDER_ID, p_invoice_number: "F-1048", p_payment_status: status, p_expected_updated_at: "v2" }],
    ]);
  });

  it("does not write again a code that was already there", async () => {
    await save({ invoice_number: "F-1048" }, { status: "parcial", invoice: "F-1048" });
    expect(names()).toEqual(["quote_save_cashier_payment"]);
  });

  it("does not save the payment if the code could not be saved", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: "ORDER_STALE" } });
    const answer = await save({}, { status: "credito", invoice: "F-1048" });
    expect(answer.error).toEqual({ message: "ORDER_STALE" });
    expect(names()).toEqual(["quote_assign_invoice_code"]);
  });

  it("says which version was left when only the code was saved", async () => {
    rpc.mockResolvedValueOnce({ data: { id: ORDER_ID, updated_at: "v2", invoice_number: "F-1048" }, error: null }).mockResolvedValueOnce({ data: null, error: { message: "sin red" } });
    const { error, order } = await save({}, { status: "credito", invoice: "F-1048" });
    expect(error).toEqual({ message: "sin red" });
    expect(order).toMatchObject({ updated_at: "v2", invoice_number: "F-1048", payment_status: "Pending_Payment" });
  });

  it("saves the code alone", async () => {
    await save({}, { invoice: "F-1048" });
    expect(names()).toEqual(["quote_assign_invoice_code"]);
  });

  it("corrects a payment without touching its code, and lets go of its receipt", async () => {
    await save({ payment_status: "pagado", invoice_number: "F-1048" }, { status: "parcial" });
    expect(rpc).toHaveBeenCalledExactlyOnceWith("quote_set_order_payment", {
      p_order_id: ORDER_ID, p_payment_status: "parcial", p_invoice_payment: null, p_expected_updated_at: "v1",
    });
  });

  it("completes a partial payment that is already in Producción with its own step", async () => {
    await save({ payment_status: "parcial", invoice_number: "F-1048", status: "in_Completed", ...AUTHORIZED }, { status: "credito" });
    expect(rpc).toHaveBeenCalledExactlyOnceWith("quote_resolve_production_partial_payment_cashier", {
      p_order_id: ORDER_ID, p_target_status: "credito", p_expected_updated_at: "v1",
    });
  });
});

describe("the other steps of Caja", () => {
  it("authorises only the version that was seen, and does not send the order", async () => {
    await authorizeProduction(makeQuoteOrder());
    expect(rpc).toHaveBeenCalledExactlyOnceWith("authorize_order_for_production", { p_order_id: ORDER_ID, p_expected_updated_at: "v1" });
  });

  it("returns an order with its reason, and marks as seen what came back", async () => {
    await returnOrderFromQuote(makeQuoteOrder(), "Falta la medida");
    await acknowledgeReturn({ id: "h1" });
    expect(rpc.mock.calls).toEqual([
      ["return_quote_order_for_correction", { p_order_id: ORDER_ID, p_reason: "Falta la medida" }],
      ["acknowledge_order_return", { p_handoff_id: "h1" }],
    ]);
  });

  it("links a registered client without approving any credit", async () => {
    await linkOrderClient(makeQuoteOrder({ client_id: null }), { id: "c2", name: "Hotel Marea" });
    expect(rpc).toHaveBeenCalledExactlyOnceWith("quote_link_order_client", { p_order_id: ORDER_ID, p_client_id: "c2" });
  });
});

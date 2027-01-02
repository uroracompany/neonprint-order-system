import { beforeEach, describe, expect, it, vi } from "vitest";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn(async () => ({ data: {}, error: null })) }));
vi.mock("../../supabaseClient", () => ({ supabase: { rpc } }));

import { completePayment, linkOrderClient } from "../services/quoteOrdersService";
import { ORDER_ID, makeQuoteOrder } from "../test-utils/quote-orders";

beforeEach(() => rpc.mockClear());

describe("the orders without an invoice of Control de caja", () => {
  it("settles the rest over the version that was seen", async () => {
    await completePayment(makeQuoteOrder({ payment_status: "parcial" }), "credito");
    expect(rpc).toHaveBeenCalledExactlyOnceWith("quote_resolve_production_partial_payment_cashier", {
      p_order_id: ORDER_ID, p_target_status: "credito", p_expected_updated_at: "v1",
    });
  });

  it("links a registered client without approving any credit", async () => {
    await linkOrderClient(makeQuoteOrder({ client_id: null }), { id: "c2", name: "Hotel Marea" });
    expect(rpc).toHaveBeenCalledExactlyOnceWith("quote_link_order_client", { p_order_id: ORDER_ID, p_client_id: "c2" });
  });
});

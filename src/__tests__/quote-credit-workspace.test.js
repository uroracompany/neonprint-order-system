import { describe, expect, it, vi } from "vitest";
import { canSettleCredit, normalizeCreditRow, loadQuoteCreditWorkspace, reconcileCreditSettlement } from "../utils/quoteCreditWorkspace";

const row = (orderId, overrides = {}) => normalizeCreditRow({
  id: `receivable-${orderId}`, order_id: orderId, client_id: "client-a", status: "open",
  can_settle: true, invoice_number: `FAC-${orderId}`, updated_at: "2026-12-18T10:00:00Z",
  order_context: { id: orderId, updated_at: "2026-12-18T10:00:00Z", payment_status: "credito" },
  client_context: { id: "client-a", name: "Cliente A" },
  ...overrides,
});

describe("cartera compartida de Caja", () => {
  it("respects server eligibility independently of open status", () => {
    expect(canSettleCredit(row("1"))).toBe(true);
    expect(canSettleCredit(row("1", { can_settle: false }))).toBe(false);
    expect(canSettleCredit(row("1", { status: "void" }))).toBe(false);
    expect(canSettleCredit(row("1", { status: "resolved" }))).toBe(false);
  });

  it("reconciles a changed client selection without adding newly eligible orders", () => {
    const first = row("1"), second = row("2");
    const result = reconcileCreditSettlement({ client: first.client, items: [first, second], orderIds: ["1", "2"], mode: "all" }, [first, row("2", { can_settle: false }), row("3")]);
    expect(result.unchanged).toBe(false);
    expect(result.target.orderIds).toEqual(["1"]);
    expect(result.target.invoices).toEqual(["FAC-1"]);
  });

  it("requires reconfirmation for a changed order version", () => {
    const first = row("1");
    const target = { client: first.client, items: [first], orderIds: ["1"] };
    expect(reconcileCreditSettlement(target, [first]).unchanged).toBe(true);
    expect(reconcileCreditSettlement(target, [row("1", { updated_at: "2026-12-18T11:00:00Z" })]).unchanged).toBe(false);
  });

  it("loads every keyset page and rejects an incomplete response", async () => {
    const rpc = vi.fn().mockResolvedValueOnce({ data: [{ id: "a" }, { id: "b" }] }).mockResolvedValueOnce({ data: [{ id: "c" }] });
    expect(await loadQuoteCreditWorkspace({ rpc }, 2)).toEqual([{ id: "a" }, { id: "b" }, { id: "c" }]);
    expect(rpc).toHaveBeenNthCalledWith(2, "quote_credit_workspace", { p_after_id: "b", p_limit: 2 });
    await expect(loadQuoteCreditWorkspace({ rpc: vi.fn().mockResolvedValue({ error: new Error("Offline") }) })).rejects.toThrow("Offline");
  });
});

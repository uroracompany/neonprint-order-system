import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ rpc: vi.fn(), pages: [], after: [], filters: [] }));
vi.mock("../../supabaseClient", () => ({
  supabase: {
    rpc: db.rpc,
    from: (table) => {
      const query = {
        select: () => query,
        in: (field, values) => { db.filters.push([table, field, values]); return query; },
        order: () => query,
        limit: () => query,
        gt: (_field, id) => { db.after.push(id); return query; },
        then: (resolve) => resolve(db.pages.shift()),
      };
      return query;
    },
  },
}));

import { acknowledgeCreditReminder, listCreditReminders, listCredits, saveCreditReminder, settleCredits } from "../services/quoteCreditsService";
import { makeCredit, makeReminder } from "../test-utils/quote-orders";
import { normalizeCreditRow } from "../utils/quoteCreditWorkspace";

beforeEach(() => {
  db.rpc.mockReset().mockResolvedValue({ data: true, error: null });
  Object.assign(db, { pages: [], after: [], filters: [] });
});

describe("credits of Caja", () => {
  const items = [makeCredit("1"), makeCredit("2")].map(normalizeCreditRow);

  it("reads every invoice, without amounts", async () => {
    db.rpc.mockResolvedValue({ data: [makeCredit("1")], error: null });
    const { data } = await listCredits();
    expect(db.rpc).toHaveBeenCalledWith("quote_credit_workspace", { p_after_id: null, p_limit: 200 });
    expect(data).toEqual([expect.objectContaining({ clientName: "Colegio San Andrés", invoiceNumber: "F-1" })]);
    db.rpc.mockResolvedValue({ data: null, error: { message: "sin red" } });
    expect(await listCredits()).toEqual({ data: null, error: { message: "sin red" } });
  });

  it("settles exactly the versions that were seen, with no receipt", async () => {
    db.rpc.mockResolvedValue({ data: { resolved_count: 2, resolved_order_ids: ["o-1", "o-2"] }, error: null });
    expect((await settleCredits(items, { notes: "Pagó por transferencia" })).error).toBeNull();
    expect(db.rpc).toHaveBeenCalledExactlyOnceWith("settle_credit_orders_checked", {
      p_order_ids: ["o-1", "o-2"],
      p_expected_versions: {
        "o-1": { receivable_updated_at: "cobro-1", order_updated_at: "orden-1" },
        "o-2": { receivable_updated_at: "cobro-2", order_updated_at: "orden-2" },
      },
      p_receipt_url: null,
      p_notes: "Pagó por transferencia",
    });
  });

  it("says how the client paid when they have amounts", async () => {
    db.rpc.mockResolvedValue({ data: { resolved_count: 2, resolved_order_ids: ["o-1", "o-2"] }, error: null });
    await settleCredits(items, { notes: "", method: "cash" });
    expect(db.rpc).toHaveBeenCalledExactlyOnceWith("settle_invoiced_credits", expect.objectContaining({ p_order_ids: ["o-1", "o-2"], p_method: "cash", p_notes: null }));
  });

  it("does not say that it settled what the server did not confirm", async () => {
    db.rpc.mockResolvedValue({ data: { resolved_count: 1, resolved_order_ids: ["o-1"] }, error: null });
    expect((await settleCredits(items, { notes: "" })).error.message).toMatch(/No se pudo confirmar/);
  });
});

describe("reminders of Caja", () => {
  it("reads all the ones nobody attended, page by page", async () => {
    const full = Array.from({ length: 200 }, (_, index) => makeReminder({ id: `m${index}` }));
    db.pages = [{ data: full, error: null }, { data: [makeReminder({ id: "último" })], error: null }];
    expect((await listCreditReminders()).data).toHaveLength(201);
    expect(db.after).toEqual(["m199"]);
    expect(db.filters[0]).toEqual(["credit_custom_reminders", "status", ["scheduled", "due"]]);
  });

  it("makes the shared reminder of a client, or changes the one that was seen", async () => {
    await saveCreditReminder({ clientId: "c1", remindAt: "2026-12-26T13:00:00.000Z", note: "Llamar" });
    await saveCreditReminder({ clientId: "c1", reminder: makeReminder(), remindAt: "2026-12-26T13:00:00.000Z", note: "Llamar" });
    expect(db.rpc.mock.calls).toEqual([
      ["create_credit_client_reminder", { p_client_id: "c1", p_remind_at: "2026-12-26T13:00:00.000Z", p_note: "Llamar" }],
      ["update_credit_client_reminder", { p_reminder_id: "m1", p_expected_updated_at: "m-v1", p_remind_at: "2026-12-26T13:00:00.000Z", p_note: "Llamar" }],
    ]);
  });

  it("attends the shared ones with their version, and says if the server did not confirm it", async () => {
    await acknowledgeCreditReminder(makeReminder());
    await acknowledgeCreditReminder(makeReminder({ visibility_scope: "admin_and_quote" }));
    expect(db.rpc.mock.calls).toEqual([
      ["acknowledge_credit_custom_reminder_checked", { p_reminder_id: "m1", p_expected_updated_at: "m-v1" }],
      ["acknowledge_credit_custom_reminder", { p_reminder_id: "m1" }],
    ]);
    db.rpc.mockResolvedValue({ data: false, error: null });
    expect((await acknowledgeCreditReminder(makeReminder())).error).toBeInstanceOf(Error);
  });
});

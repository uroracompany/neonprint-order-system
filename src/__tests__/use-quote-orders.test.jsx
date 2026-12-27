import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ calls: [], list: null, realtime: null, names: vi.fn(), paid: vi.fn() }));
vi.mock("../../supabaseClient", () => ({
  supabase: {
    from: (table) => {
      const call = { table, eq: {} };
      db.calls.push(call);
      const query = {
        select: (columns) => { call.columns = columns; return query; },
        eq: (field, value) => { call.eq[field] = value; return query; },
        in: (field, values) => { call.in = { [field]: values }; return query; },
        or: (conditions) => { call.or = conditions; return query; },
        // By date and then by number, so that two readings go one after the other.
        order: (field, options) => { call.order = [field, options]; const reading = db.list(); return Object.assign(reading, { order: () => reading }); },
      };
      return query;
    },
  },
}));
vi.mock("../services/profilesService", () => ({ listProfileNames: db.names }));
vi.mock("../services/quoteOrdersService", () => ({ listPaidOrders: db.paid }));
vi.mock("../utils/realtimeCoordinator", () => ({ registerRealtimeListener: (listener) => { db.realtime = listener; return () => {}; } }));

import { useQuoteOrders } from "../hooks/useQuoteOrders";

const rows = [
  { id: "a", seller_id: "carla", designer_id: "monica", payment_status: "pagado", updated_at: new Date().toISOString() },
  { id: "b", created_by: "carla", payment_status: "parcial" },
];
const setup = async () => {
  const { result } = renderHook(() => useQuoteOrders("yo"));
  await waitFor(() => expect(result.current.loading).toBe(false));
  await act(async () => {});
  return result;
};

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  Object.assign(db, { calls: [], list: async () => ({ data: rows, error: null }) });
  db.names.mockReset().mockResolvedValue({ data: [{ id: "carla", name: "Carla Ruiz" }], error: null });
  db.paid.mockReset().mockResolvedValue({ data: [{ order_id: "a" }], error: null });
});

describe("orders of a cashier", () => {
  it("asks only for the orders assigned to them, newest first", async () => {
    const result = await setup();
    expect(result.current.orders).toBe(rows);
    expect(db.calls[0]).toMatchObject({ table: "orders", eq: { quote_id: "yo" }, order: ["created_at", { ascending: false }] });
    // What is over leaves the list after a month, unless it still owes money.
    expect(db.calls[0].or).toMatch(/^status\.not\.in\.\(in_Delivered,cancelled\),updated_at\.gte\."[^"]+Z",payment_status\.in\.\(credito,parcial\)$/);
    expect(db.calls[0].columns).toMatch(/order_production_files\(/);
    expect(db.calls[0].columns).not.toMatch(/amount|balance|\*/);
  });

  it("asks once for the name of each person", async () => {
    const result = await setup();
    expect(result.current.names).toEqual({ carla: "Carla Ruiz", monica: "" });
    await act(() => db.realtime.onChange({}));
    expect(db.names).toHaveBeenCalledExactlyOnceWith(["carla", "monica"]);
  });

  it("reads which ones were paid today, among the ones that changed today", async () => {
    db.list = async () => ({ data: [...rows, { id: "vieja", payment_status: "pagado", updated_at: "2026-01-05T12:00:00Z" }], error: null });
    const result = await setup();
    const [ids, from, to] = db.paid.mock.calls[0];
    expect(ids).toEqual(["a"]);
    // Midnight in Santo Domingo.
    expect([from.toISOString().slice(11), to - from]).toEqual(["04:00:00.000Z", 86_400_000]);
    expect([...result.current.paidToday]).toEqual(["a"]);
  });

  it("says that it does not know the paid ones when it cannot read them", async () => {
    db.paid.mockResolvedValue({ data: null, error: { message: "sin red" } });
    expect((await setup()).current.paidToday).toBeNull();
  });

  it("reads again only the order that changed, and which ones were paid", async () => {
    const result = await setup();
    const { length } = db.calls;
    db.list = async () => ({ data: [{ ...rows[1], payment_status: "pagado" }], error: null });
    await act(() => db.realtime.onChange({ changes: [{ id: "b", operation: "UPDATE" }] }));
    expect(db.calls).toHaveLength(length + 1);
    expect(db.calls.at(-1)).toMatchObject({ eq: { quote_id: "yo" }, in: { id: ["b"] } });
    expect(result.current.orders.map((order) => order.payment_status)).toEqual(["pagado", "pagado"]);
    expect(db.paid.mock.calls.length).toBeGreaterThan(1);
  });

  it("keeps the orders on screen when they cannot be read again", async () => {
    const result = await setup();
    db.list = async () => ({ data: null, error: { message: "sin red" } });
    await act(async () => { await result.current.refresh(); });
    expect(result.current).toMatchObject({ orders: rows, error: null });
  });

  it("does not let an old answer win over a new one", async () => {
    const result = await setup();
    const answers = [];
    db.list = () => new Promise((resolve) => { answers.push(resolve); });
    await act(async () => { void result.current.refresh(); void result.current.refresh(); });
    await act(async () => { answers[1]({ data: [{ id: "nueva" }], error: null }); });
    await act(async () => { answers[0]({ data: [{ id: "vieja" }], error: null }); });
    expect(result.current.orders).toEqual([{ id: "nueva" }]);
  });
});

import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ calls: [], list: null, realtime: null, names: vi.fn() }));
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

  it("reads again only the order that changed", async () => {
    const result = await setup();
    const { length } = db.calls;
    db.list = async () => ({ data: [{ ...rows[1], payment_status: "pagado" }], error: null });
    await act(() => db.realtime.onChange({ changes: [{ id: "b", operation: "UPDATE" }] }));
    expect(db.calls).toHaveLength(length + 1);
    expect(db.calls.at(-1)).toMatchObject({ eq: { quote_id: "yo" }, in: { id: ["b"] } });
    expect(result.current.orders.map((order) => order.payment_status)).toEqual(["pagado", "pagado"]);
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

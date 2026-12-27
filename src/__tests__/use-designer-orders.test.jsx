import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ calls: [], list: null, one: null, realtime: null, found: null }));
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
        order: (field, options) => { call.order = [field, options]; if (call.match) return query; const reading = db.list(); return Object.assign(reading, { order: () => reading }); },
        match: (owner) => { call.match = owner; return query; },
        limit: (count) => { call.limit = count; return db.found(); },
        maybeSingle: () => db.one(),
      };
      return query;
    },
  },
}));
vi.mock("../utils/realtimeCoordinator", () => ({ registerRealtimeListener: (listener) => { db.realtime = listener; return () => {}; } }));

import { useDesignerOrders } from "../hooks/useDesignerOrders";

const row = (id, extra = {}) => ({ id, status: "in_Design", updated_at: "1", updated_by: "yo", ...extra });
const answer = (data, error = null) => async () => ({ data, error });

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  Object.assign(db, { calls: [], list: answer([row("b"), row("a")]), one: answer(null) });
});

const setup = async (options) => {
  const { result } = renderHook(() => useDesignerOrders("yo", options));
  await waitFor(() => expect(result.current.loading).toBe(false));
  return result;
};

describe("orders of a designer", () => {
  it("asks only for their own orders, newest first, and nothing about the money", async () => {
    const result = await setup();
    expect(result.current.orders.map(({ id }) => id)).toEqual(["b", "a"]);
    const [call] = db.calls;
    expect(call).toMatchObject({ table: "orders", eq: { designer_id: "yo" }, order: ["created_at", { ascending: false }] });
    expect(call.columns).not.toMatch(/invoice|amount|price|total|balance|\*/);
    // The files say which order they belong to, and the rules check it.
    expect(call.columns).toMatch(/order_files\(id, order_id/);
    expect(call.columns).toMatch(/order_production_files\(id, order_id/);
  });

  it("leaves out what was over a month ago, and finds it when it is searched or it is the one of the address", async () => {
    db.found = answer([row("vieja"), row("a")]);
    db.one = answer(row("de la dirección"));
    const result = await setup({ search: "Aurora", openId: "de la dirección" });
    expect(db.calls[0].or).toMatch(/^status\.not\.in\.\(in_Delivered,cancelled\),updated_at\.gte\./);
    await waitFor(() => expect(result.current.orders.map(({ id }) => id)).toEqual(["de la dirección", "b", "a", "vieja"]));
    expect(result.current.isReady).toBe(true);
    expect(db.calls.find((call) => call.limit)).toMatchObject({ match: { designer_id: "yo" }, or: expect.stringContaining("client_name.ilike") });
  });

  it("reads all of them again when anything may have changed", async () => {
    const result = await setup();
    db.list = answer([row("c")]);
    await act(() => db.realtime.onChange({ changes: [{ id: null, operation: "RECONCILE" }] }));
    expect(db.calls.at(-1).in).toBeUndefined();
    expect(result.current.orders.map(({ id }) => id)).toEqual(["c"]);
  });

  it("reads only the orders that changed: one arrives in its place, one is new inside, and one is no longer theirs", async () => {
    db.list = answer([row("b", { created_at: "2026-12-20" }), row("a", { created_at: "2026-12-10" })]);
    const result = await setup();
    db.list = answer([row("c", { created_at: "2026-12-15" }), row("a", { created_at: "2026-12-10", status: "in_Quote" })]);
    await act(() => db.realtime.onChange({ changes: ["a", "b", "c"].map((id) => ({ id, operation: "UPDATE" })) }));
    expect(db.calls.at(-1)).toMatchObject({ in: { id: ["a", "b", "c"] }, eq: { designer_id: "yo" } });
    expect(result.current.orders.map(({ id, status }) => [id, status])).toEqual([["c", "in_Design"], ["a", "in_Quote"]]);
  });

  it("never leaves the list half read when a change arrives during the first reading", async () => {
    let answerFirst;
    db.list = () => new Promise((resolve) => { answerFirst = resolve; });
    const { result } = renderHook(() => useDesignerOrders("yo"));
    db.list = answer([row("b"), row("a")]);
    await act(() => db.realtime.onChange({ changes: [{ id: "a", operation: "UPDATE" }] }));
    expect(db.calls.at(-1).in).toBeUndefined();
    await act(async () => answerFirst({ data: [row("vieja")], error: null }));
    expect(result.current.orders.map(({ id }) => id)).toEqual(["b", "a"]);
  });

  it("keeps on screen what was there when it cannot read again", async () => {
    const result = await setup();
    db.list = answer(null, { message: "sin red" });
    let read;
    await act(async () => { read = await result.current.refresh(); });
    expect(read).toBe(false);
    expect(result.current).toMatchObject({ error: null, orders: [{ id: "b" }, { id: "a" }] });
  });

  it("says that it failed when there is nothing to show, and recovers", async () => {
    db.list = answer(null, { message: "sin red" });
    const result = await setup();
    expect(result.current.error).toBeTruthy();
    db.list = answer([row("a")]);
    await act(() => result.current.refresh());
    expect(result.current).toMatchObject({ error: null, orders: [{ id: "a" }] });
  });

  it("ignores an answer that arrives after a newer one", async () => {
    const result = await setup();
    let answerLate;
    db.list = () => new Promise((resolve) => { answerLate = resolve; });
    let late;
    act(() => { late = result.current.refresh(); });
    db.list = answer([row("nueva")]);
    await act(() => result.current.refresh());
    await act(async () => { answerLate({ data: [row("vieja")], error: null }); await late; });
    expect(result.current.orders.map(({ id }) => id)).toEqual(["nueva"]);
  });

  it("reads one order again only while it is theirs", async () => {
    const result = await setup();
    db.one = answer(row("a", { description: "nueva" }));
    let fresh;
    await act(async () => { fresh = await result.current.refreshOrder("a"); });
    expect(db.calls.at(-1).eq).toEqual({ id: "a", designer_id: "yo" });
    expect(fresh.description).toBe("nueva");
    expect(result.current.orders[1].description).toBe("nueva");
    db.one = answer(null);
    await act(async () => { fresh = await result.current.refreshOrder("a"); });
    expect(fresh).toBeNull();
  });

  it("marks what someone else changed until it is opened, also after reloading the page", async () => {
    const result = await setup();
    db.list = answer([row("b", { updated_at: "2", updated_by: "ventas", description: "otra" }), row("a", { updated_at: "2", description: "mía" })]);
    await act(() => result.current.refresh());
    expect(Object.keys(result.current.edited)).toEqual(["b"]);
    expect(Object.keys(JSON.parse(localStorage.getItem("pd_edited_orders")))).toEqual(["b"]);
    act(() => result.current.markSeen("b"));
    expect(result.current.edited).toEqual({});
  });
});

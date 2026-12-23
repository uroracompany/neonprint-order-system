import { beforeEach, describe, expect, it, vi } from "vitest";
import { applyOrderView, applyPaymentFilter, describeOrderAttention } from "../../server/admin-order-attention.js";
import { getHomePeriodStart, handleAdminHomeSummary, summarizeOrders } from "../../server/admin-home-summary-handler.js";

let currentClient;
const { requireAdmin } = vi.hoisted(() => ({ requireAdmin: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => currentClient) }));
vi.mock("../../server/auth-middleware.js", () => ({ requireAdmin }));

// 23:30 on 2026-12-22 in Santo Domingo; already the 23rd in UTC.
const NOW = "2026-12-23T03:30:00.000Z";
const env = { SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "key", authHeader: "Bearer x", now: NOW };

const order = (id, status, extra = {}) => ({
  id, status, payment_status: "pagado", delivery_date: null, status_changed_at: "2026-12-22T12:00:00Z", ...extra,
});
const orders = [
  order("sales", "Pending", { payment_status: "Pending_Payment", delivery_date: "2026-12-22" }),
  order("late", "in_Quote", { payment_status: "parcial", delivery_date: "2026-12-18" }),
  order("still", "in_Design", { status_changed_at: "2026-12-13T12:00:00Z" }),
  order("both", "in_Termination", { delivery_date: "2026-12-21", status_changed_at: "2026-12-01T12:00:00Z" }),
  order("ready", "in_Completed", { delivery_date: "2026-12-21", status_changed_at: "2026-12-01T12:00:00Z" }),
  order("owed", "in_Delivered", { payment_status: "credito", delivery_date: "2026-12-01" }),
];

const makeClient = ({ failOn = null } = {}) => {
  const calls = [];
  const resolveQuery = ({ table, steps }) => {
    const select = steps.find(([name]) => name === "select");
    if (failOn === table) return { data: null, count: null, error: { code: "42501", message: "secret detail" } };
    if (table === "order_events") return { data: [{ order_id: "a" }, { order_id: "a" }, { order_id: "b" }], error: null };
    if (table === "profiles") return { data: [{ id: "v1", name: "Vendedor 1" }], error: null };
    if (select[2]?.head) return { count: { created_at: 14, delivered_at: 6, cancelled_at: 1 }[steps.find(([name]) => name === "gte")[1]], error: null };
    const byId = steps.find(([name]) => name === "in");
    return { data: byId ? orders.filter((item) => byId[2].includes(item.id)).map((item) => ({ ...item, seller_id: "v1" })) : orders, error: null };
  };
  return {
    calls,
    from: (table) => {
      const call = { table, steps: [] };
      calls.push(call);
      const builder = new Proxy({}, {
        get: (_, name) => (name === "then"
          ? (done, fail) => Promise.resolve(resolveQuery(call)).then(done, fail)
          : (...args) => { call.steps.push([name, ...args]); return builder; }),
      });
      return builder;
    },
  };
};

describe("admin Inicio summary", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    requireAdmin.mockResolvedValue({ authorized: true });
    currentClient = makeClient();
  });

  it("counts each indicator with one definition", () => {
    const summary = summarizeOrders(orders, NOW);

    expect(summary.in_progress).toBe(4); // completed and delivered orders are not in progress
    expect(summary.overdue).toBe(3); // due today is not late; delivered is never late
    expect(summary.stalled).toBe(2); // a finished order waiting for pickup is not stalled
    expect(summary.receivable).toEqual({ total: 3, unpaid: 1, partial: 1, credit: 1 });
    expect(summary.stages).toEqual({ Pending: 1, in_Design: 1, in_Quote: 1, in_Production: 0, in_Termination: 1, in_Completed: 1 });
    expect(summary.attention.map((item) => item.id)).toEqual(["late", "both", "ready", "still"]);
  });

  it("needs more than 7 days in the same stage to call an order stalled", () => {
    expect(describeOrderAttention(order("x", "in_Design", { status_changed_at: "2026-12-16T03:30:00.000Z" }), NOW).daysStalled).toBe(0);
    expect(describeOrderAttention(order("x", "in_Design", { status_changed_at: "2026-12-16T03:29:59.000Z" }), NOW).daysStalled).toBe(7);
  });

  it("starts every period at midnight in Santo Domingo, with weeks from Monday", () => {
    expect(getHomePeriodStart("today", NOW)).toBe("2026-12-22T04:00:00.000Z");
    expect(getHomePeriodStart("week", NOW)).toBe("2026-12-21T04:00:00.000Z");
    expect(getHomePeriodStart("week", "2026-12-20T15:00:00Z")).toBe("2026-12-14T04:00:00.000Z");
    expect(getHomePeriodStart("month", NOW)).toBe("2026-12-01T04:00:00.000Z");
    expect(getHomePeriodStart("year", NOW)).toBe("2026-01-01T04:00:00.000Z");
  });

  it("answers with fewer than 10 queries and the orders ready to open", async () => {
    const result = await handleAdminHomeSummary({ period: "week" }, env);

    expect(result.status).toBe(200);
    expect(result.body.period).toEqual({ key: "week", created: 14, delivered: 6, cancelled: 1, returned: 2 });
    expect(result.body.attention.total).toBe(4);
    expect(result.body.attention.items[0]).toMatchObject({ days_overdue: 4, days_stalled: 0, seller_name: "Vendedor 1", order: { id: "late" } });
    expect(currentClient.calls.length + 2).toBeLessThan(10); // requireAdmin adds two
    expect(currentClient.calls[0].steps).toContainEqual(["or", "is_archived_admin.is.false,is_archived_admin.is.null"]);
  });

  it("rejects other roles and unknown periods before reading orders", async () => {
    requireAdmin.mockResolvedValueOnce({ authorized: false, status: 403, error: "No", code: "FORBIDDEN" });
    expect((await handleAdminHomeSummary({}, env)).status).toBe(403);
    expect((await handleAdminHomeSummary({ period: "constructor" }, env)).status).toBe(400);
    expect(currentClient.calls).toHaveLength(0);
  });

  it("hides database details when a query fails", async () => {
    currentClient = makeClient({ failOn: "order_events" });
    const result = await handleAdminHomeSummary({}, env);
    expect(result.status).toBe(500);
    expect(JSON.stringify(result.body)).not.toContain("secret detail");
  });

  it("filters the orders list with the same rules as the cards", () => {
    const run = (apply) => {
      const steps = [];
      const query = new Proxy({}, { get: (_, name) => (...args) => { steps.push([name, ...args]); return query; } });
      apply(query);
      return steps;
    };
    const notArchived = ["or", "is_archived_admin.is.false,is_archived_admin.is.null"];
    const view = (name) => run((query) => applyOrderView(query, name, NOW));
    expect(view("overdue")).toEqual([notArchived, ["not", "delivery_date", "is", null], ["lt", "delivery_date", "2026-12-22"], ["not", "status", "in", "(in_Delivered,cancelled)"]]);
    expect(view("stalled")).toEqual([notArchived, ["in", "status", ["Pending", "in_Design", "in_Quote", "in_Production", "in_Termination"]], ["lt", "status_changed_at", "2026-12-16T03:30:00.000Z"]]);
    expect(view("blocked")).toEqual([notArchived, ["eq", "operational_status", "blocked"]]);
    expect(view("archived")).toEqual([["eq", "is_archived_admin", true]]);
    expect(view("all")).toEqual([notArchived]);
    expect(view("toString")).toEqual([notArchived]);
    expect(run((query) => applyPaymentFilter(query, "receivable"))).toEqual([["neq", "status", "cancelled"], ["neq", "payment_status", "pagado"]]);
    expect(run((query) => applyPaymentFilter(query, "credito"))).toEqual([["eq", "payment_status", "credito"]]);
  });
});

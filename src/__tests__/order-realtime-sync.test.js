/* global process */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { applyOrdersSnapshot } from "../utils/orderRealtime";

const readProjectFile = (path) => readFileSync(join(process.cwd(), path), "utf8");
const readLatestMigration = (suffix) => {
  const dir = join(process.cwd(), "supabase", "migrations");
  const file = readdirSync(dir).filter((name) => name.endsWith(suffix)).sort().at(-1);
  return readFileSync(join(dir, file), "utf8");
};

describe("order realtime synchronization", () => {
  it("secures private per-user topics and emits minimal database broadcasts", () => {
    const migration = readLatestMigration("_order_realtime_broadcast_sync.sql");

    expect(migration).toContain("on realtime.messages");
    expect(migration).toContain("realtime.messages.extension = 'broadcast'");
    expect(migration).toContain("'orders:user:' || (select auth.uid())::text");
    expect(migration).not.toMatch(/on realtime\.messages\s+for insert/i);
    expect(migration).toContain("perform realtime.send(");
    expect(migration).toContain("'order_id', target_order_id");
    expect(migration).toContain("'operation', tg_op");
    expect(migration).not.toContain("to_jsonb(new)");
  });

  it("targets old and new participants, active admins, production and delivery", () => {
    const migration = readLatestMigration("_order_realtime_broadcast_sync.sql");

    expect(migration).toContain("select p_old as order_row");
    expect(migration).toContain("select p_new as order_row");
    expect(migration).toContain("public.get_admin_user_ids()");
    expect(migration).toContain("public.admin_order_edit_production_recipients(order_row)");
    expect(migration).toContain("public.get_role_user_ids('delivery')");
    expect(migration).toContain("array_agg(distinct candidate.recipient_id)");
    expect(migration).toContain("coalesce(profile.employment_status, true) = true");
    expect(migration).toContain("before delete on public.orders");
  });

  it("keeps Postgres Changes enabled as an idempotent fallback", () => {
    const migration = readLatestMigration("_order_realtime_broadcast_sync.sql");

    expect(migration).toContain("pg_publication_tables");
    expect(migration).toContain("alter publication supabase_realtime add table public.orders");
    expect(migration).not.toContain("replica identity full");
  });

  it("adopts the shared hook and authoritative snapshots in every internal module", () => {
    const modules = [
      "src/pages/dashboard.jsx",
      "src/pages/pages-seller.jsx",
      "src/pages/page-designer.jsx",
      "src/pages/page-quote.jsx",
      "src/pages/page-production.jsx",
      "src/pages/page-delivery.jsx",
    ];

    modules.forEach((path) => {
      const source = readProjectFile(path);
      expect(source).toContain("useOrdersRealtimeSync({");
      expect(source).toMatch(/applyOrdersSnapshot\s*\(\s*\{/);
      expect(source).not.toContain('{ event: "*", schema: "public", table: "orders" }');
      expect(source).not.toContain("{ event: '*', schema: 'public', table: 'orders' }");
    });
    const dashboard = readProjectFile("src/pages/dashboard.jsx");
    const quote = readProjectFile("src/pages/page-quote.jsx");
    expect(dashboard).toContain("preserveMissingOpenOrders: silent");
    expect(dashboard).not.toContain("openOrderSetters: [setSettingsOrder, setPaymentModalOrder]");
    expect(dashboard).not.toContain("const freshOrder = ordersById[selectedOrder.id]");
    expect(quote).toContain("openOrderSetters: [setPaymentModalOrder]");
    expect(quote).toContain("preserveMissingOpenOrders: true");
    expect(quote).toContain("preserveOpenOrderState: false");
    expect(quote).toContain("remoteOrderMissing={paymentModalOrderRemoteMissing || Boolean(paymentModalOrder");
    expect(quote).not.toContain("const freshOrder = [...orders, ...creditOrders].find");
    expect(readProjectFile("src/hooks/usePublicTracking.js")).not.toContain("useOrdersRealtimeSync");
  });

  it("updates or closes an open modal from an explicitly authoritative snapshot", () => {
    const setOrders = vi.fn();
    const setSelectedOrder = vi.fn();
    const freshOrder = { id: "order-1", payment_status: "pagado" };

    applyOrdersSnapshot({
      orders: [freshOrder],
      setOrders,
      setSelectedOrder,
      preserveOpenOrderState: false,
    });
    expect(setOrders).toHaveBeenCalledWith([freshOrder]);
    expect(setSelectedOrder.mock.calls[0][0]({ id: "order-1", payment_status: "Pending_Payment" })).toEqual(freshOrder);
    expect(setSelectedOrder.mock.calls[0][0]({ id: "order-2" })).toBeNull();
  });

  it("keeps an open modal during a silent snapshot that transiently omits its order", () => {
    const setOrders = vi.fn();
    const setSelectedOrder = vi.fn();
    const openOrder = { id: "order-1", payment_status: "Pending_Payment" };

    applyOrdersSnapshot({
      orders: [],
      setOrders,
      setSelectedOrder,
      preserveMissingOpenOrders: true,
    });

    expect(setSelectedOrder.mock.calls[0][0](openOrder)).toEqual(openOrder);
  });

  it("keeps an open order object stable while a background snapshot refreshes the list", () => {
    const setOrders = vi.fn();
    const setSelectedOrder = vi.fn();
    const openOrder = { id: "order-1", payment_status: "Pending_Payment" };
    const freshOrder = { id: "order-1", payment_status: "pagado" };

    applyOrdersSnapshot({ orders: [freshOrder], setOrders, setSelectedOrder });

    expect(setOrders).toHaveBeenCalledWith([freshOrder]);
    expect(setSelectedOrder.mock.calls[0][0](openOrder)).toBe(openOrder);
  });

  it("reconciles secondary open order modals without dropping hydrated production relations", () => {
    const setOrders = vi.fn();
    const setSelectedOrder = vi.fn();
    const setAdvancedOrder = vi.fn();
    const setPaymentModalOrder = vi.fn();
    const setAdvancedProduction = vi.fn();
    const freshOrder = { id: "order-1", payment_status: "pagado", status: "in_Quote" };
    const staleHydratedOrder = {
      id: "order-1",
      payment_status: "Pending_Payment",
      order_production_files: [{ id: "file-1", production_area_code: "digital" }],
    };

    applyOrdersSnapshot({
      orders: [freshOrder],
      setOrders,
      setSelectedOrder,
      openOrderSetters: [setAdvancedOrder, setPaymentModalOrder],
      openOrderContainers: [{ setter: setAdvancedProduction }],
      preserveOpenOrderState: false,
    });

    const nextAdvancedOrder = setAdvancedOrder.mock.calls[0][0](staleHydratedOrder);
    const nextPaymentOrder = setPaymentModalOrder.mock.calls[0][0](staleHydratedOrder);
    const nextProduction = setAdvancedProduction.mock.calls[0][0]({ order: staleHydratedOrder, reasonDetail: "motivo operativo" });

    expect(nextAdvancedOrder.payment_status).toBe("pagado");
    expect(nextPaymentOrder.status).toBe("in_Quote");
    expect(nextProduction.order.payment_status).toBe("pagado");
    expect(nextProduction.order.order_production_files).toEqual(staleHydratedOrder.order_production_files);
    expect(setAdvancedOrder.mock.calls[0][0]({ id: "missing" })).toBeNull();
  });

  it("retains an omitted payment modal order for its caller to flag as stale", () => {
    const setOrders = vi.fn();
    const setSelectedOrder = vi.fn();
    const setPaymentModalOrder = vi.fn();
    const openOrder = { id: "order-1", updated_at: "v1" };

    applyOrdersSnapshot({
      orders: [],
      setOrders,
      setSelectedOrder,
      openOrderSetters: [setPaymentModalOrder],
      preserveMissingOpenOrders: true,
      preserveOpenOrderState: false,
    });

    expect(setPaymentModalOrder.mock.calls[0][0](openOrder)).toEqual(openOrder);
  });

  it("reconciles the selected production order and its nested file rows from realtime snapshots", () => {
    const setOrders = vi.fn();
    const setSelectedOrder = vi.fn();
    const openOrder = {
      id: "order-production",
      status: "in_Production",
      order_production_files: [{ id: "file-1", status: "in_Production" }],
    };
    const freshOrder = {
      id: "order-production",
      status: "in_Termination",
      order_production_files: [{ id: "file-1", status: "in_Termination" }],
    };

    applyOrdersSnapshot({
      orders: [freshOrder],
      setOrders,
      setSelectedOrder,
      preserveMissingOpenOrders: true,
      preserveOpenOrderState: false,
    });

    expect(setSelectedOrder.mock.calls[0][0](openOrder)).toEqual(freshOrder);
  });
});

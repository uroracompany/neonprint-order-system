import React, { useCallback, useState } from "react";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OrderDetailModal } from "../pages/page-production.jsx";
import { applyOrdersSnapshot } from "../utils/orderRealtime";
import { filterProductionOrdersForRoleParticipation } from "../utils/production";
import useOrdersRealtimeSync from "../hooks/useOrdersRealtimeSync";
import { __resetRealtimeCoordinatorForTests } from "../utils/realtimeCoordinator";

const state = vi.hoisted(() => ({ channels: [], snapshots: {} }));

vi.mock("../../supabaseClient", () => ({
  supabase: {
    realtime: { setAuth: vi.fn().mockResolvedValue(undefined) },
    channel: vi.fn((name, options) => {
      const handlers = { broadcast: [], postgres_changes: [] };
      const channel = {
        name,
        options,
        handlers,
        statusCallback: null,
        on: vi.fn((type, filter, callback) => {
          handlers[type].push({ filter, callback });
          return channel;
        }),
        subscribe: vi.fn((callback) => {
          channel.statusCallback = callback;
          queueMicrotask(() => callback("SUBSCRIBED"));
          return channel;
        }),
      };
      state.channels.push(channel);
      return channel;
    }),
    removeChannel: vi.fn().mockResolvedValue(undefined),
    rpc: vi.fn().mockResolvedValue({ data: [], error: null }),
    from: vi.fn(() => {
      const query = {
        select: vi.fn(() => query),
        eq: vi.fn(() => query),
        in: vi.fn(() => query),
        is: vi.fn(() => query),
        order: vi.fn(() => query),
        single: vi.fn(async () => ({ data: { name: "Operador" }, error: null })),
        then: (resolve, reject) => Promise.resolve({ data: [], error: null }).then(resolve, reject),
      };
      return query;
    }),
  },
}));

const initialOrder = {
  id: "order-area-realtime",
  client_name: "Cliente Realtime",
  description: "Orden con cambio de área",
  created_at: "2026-12-11T10:00:00.000Z",
  status: "in_Production",
  payment_status: "pagado",
  order_type: "normal",
  designer_id: "designer-1",
  created_by: "seller-1",
  order_production_files: [
    {
      id: "digital-existing",
      order_id: "order-area-realtime",
      order_file_id: "asset-digital-existing",
      url: "https://files.example/digital-existing.pdf",
      filename: "digital-existing.pdf",
      public_label: "Archivo Digital existente",
      production_area_code: "digital",
      assigned_to: "digital-worker",
      status: "pending",
    },
    {
      id: "ploteo-existing",
      order_id: "order-area-realtime",
      order_file_id: "asset-ploteo-existing",
      url: "https://files.example/ploteo-existing.pdf",
      filename: "ploteo-existing.pdf",
      public_label: "Archivo Ploteo existente",
      production_area_code: "ploteo",
      assigned_to: "ploteo-worker",
      status: "pending",
    },
    {
      id: "file-being-reassigned",
      order_id: "order-area-realtime",
      order_file_id: "asset-reassigned",
      url: "https://files.example/reassigned.pdf",
      filename: "reassigned.pdf",
      public_label: "Archivo reasignado a Digital",
      production_area_code: "ploteo",
      assigned_to: "ploteo-worker",
      status: "pending",
    },
  ],
  order_files: [],
};

const updatedOrder = {
  ...initialOrder,
  updated_at: "2026-12-11T10:05:00.000Z",
  order_production_files: initialOrder.order_production_files.map((file) => (
    file.id === "file-being-reassigned"
      ? { ...file, production_area_code: "digital", assigned_to: "digital-worker", updated_at: "2026-12-11T10:05:00.000Z" }
      : file
  )),
};

function ProductionQueueHarness({ role, userId, initialSelectedOrder = initialOrder }) {
  const [orders, setOrders] = useState([initialOrder]);
  const [selectedOrder, setSelectedOrder] = useState(initialSelectedOrder);
  const refreshOrders = useCallback(async (changeSet) => {
    const relevant = [...(changeSet?.tables || [])].some((table) => (
      ["orders", "order_production_files", "order_production_assignments", "order_production_user_archives"].includes(table)
    ));
    if (!relevant) return;
    applyOrdersSnapshot({
      orders: state.snapshots[userId] || [],
      setOrders,
      setSelectedOrder,
      reconcileSelection: true,
      preserveMissingOpenOrders: true,
      preserveOpenOrderState: false,
    });
  }, [userId]);

  useOrdersRealtimeSync({
    userId,
    scope: "production",
    refreshOrders,
    tables: ["orders", "order_files", "order_production_files", "order_production_assignments", "order_production_user_archives"],
  });

  const visibleOrders = filterProductionOrdersForRoleParticipation(orders, role, userId);
  return (
    <section data-testid={`queue-${userId}`}>
      <div aria-label={`Órdenes de ${role}`}>
        {visibleOrders.map((order) => <span key={order.id}>{order.client_name}</span>)}
      </div>
      <OrderDetailModal
        onClose={() => setSelectedOrder(null)}
        order={selectedOrder}
        producerRole={role}
        currentUserId={userId}
        reworkHandoffsReady
      />
    </section>
  );
}

const flushSubscription = async () => {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 120));
    await Promise.resolve();
  });
};

describe("Production area ownership realtime flow", () => {
  beforeEach(() => {
    state.channels.length = 0;
    state.snapshots = {
      "digital-worker": [initialOrder],
      "ploteo-worker": [initialOrder],
      "dtf-worker": [initialOrder],
    };
  });

  afterEach(() => {
    cleanup();
    __resetRealtimeCoordinatorForTests();
    vi.useRealTimers();
  });

  it("reconciles open Production snapshots from an order event and exposes the file only to its new area owner", async () => {
    render(
      <>
        <ProductionQueueHarness role="digital_producer" userId="digital-worker" />
        <ProductionQueueHarness role="ploteo_producer" userId="ploteo-worker" />
        <ProductionQueueHarness role="dtf_producer" userId="dtf-worker" initialSelectedOrder={null} />
      </>,
    );
    await flushSubscription();

    const productionModals = document.querySelectorAll('[role="dialog"]');
    const digitalQueue = within(productionModals[0]);
    const ploteoQueue = within(productionModals[1]);
    expect(digitalQueue.getByText("Archivo Digital existente")).toBeInTheDocument();
    expect(ploteoQueue.getByText("Archivo reasignado a Digital")).toBeInTheDocument();
    expect(digitalQueue.queryByText("Archivo reasignado a Digital")).not.toBeInTheDocument();

    state.snapshots = {
      "digital-worker": [updatedOrder],
      "ploteo-worker": [updatedOrder],
      "dtf-worker": [updatedOrder],
    };
    const productionChannels = state.channels.filter((channel) => channel.name.startsWith("realtime:data:"));
    expect(productionChannels).toHaveLength(3);
    act(() => productionChannels.forEach((channel) => {
      const orderChange = channel.handlers.postgres_changes.find(({ filter }) => filter.table === "orders");
      orderChange.callback({ eventType: "UPDATE", new: { id: updatedOrder.id } });
    }));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 150));
    });

    expect(digitalQueue.getByText("Archivo reasignado a Digital")).toBeInTheDocument();
    expect(ploteoQueue.queryByText("Archivo reasignado a Digital")).not.toBeInTheDocument();
    const dtfQueue = within(screen.getByTestId("queue-dtf-worker"));
    expect(dtfQueue.queryByText("Cliente Realtime")).not.toBeInTheDocument();
    expect(dtfQueue.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OrderDetailModal } from "../pages/page-designer.jsx";
import { ORDER_STATUS } from "../utils/constants";

const { rpc, resolveOrderAssetUrl } = vi.hoisted(() => ({
  rpc: vi.fn(),
  resolveOrderAssetUrl: vi.fn(),
}));

vi.mock("../../supabaseClient", () => ({
  supabase: {
    from: vi.fn((table) => {
      if (!["production_areas", "orders"].includes(table)) {
        throw new Error(`Unexpected Supabase table in designer modal test: ${table}`);
      }
      const result = table === "orders"
        ? { data: { tracking_token: null }, error: null }
        : { data: [], error: null };
      const query = {
        select: vi.fn(() => query),
        eq: vi.fn(() => query),
        not: vi.fn(() => query),
        order: vi.fn(() => query),
        single: vi.fn(() => Promise.resolve({ data: null, error: null })),
        maybeSingle: vi.fn(() => Promise.resolve(result)),
        then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
      };
      return query;
    }),
    channel: vi.fn(() => {
      const realtimeChannel = { on: vi.fn(), subscribe: vi.fn() };
      realtimeChannel.on.mockReturnValue(realtimeChannel);
      realtimeChannel.subscribe.mockReturnValue(realtimeChannel);
      return realtimeChannel;
    }),
    removeChannel: vi.fn(),
    rpc,
  },
}));

vi.mock("../utils/fileAccess", () => ({
  resolveOrderAssetUrl,
  openOrderAssetUrl: vi.fn(),
  requiresOrderAssetGateway: () => false,
}));

const order = {
  id: "57aacf7a-0e05-4dd0-9f97-77911fd03bd9",
  created_at: "2026-08-29T10:00:00.000Z",
  updated_at: "2026-08-29T10:00:00.000Z",
  status: ORDER_STATUS.IN_DESIGN,
  designer_id: "assigned-designer",
  client_name: "Cliente de prueba",
  client_contact: "8090000000",
  description: "Orden de prueba",
  material: "Vinilo",
  order_type: "normal",
  seller_name: "Vendedor de prueba",
  preview_image: "https://example.test/preview.webp",
  order_file_url: JSON.stringify(["https://example.test/archivo.pdf"]),
  order_production_files: [{
    id: "63b8ab44-3ece-4dc8-8f3c-4f8dd13f6053",
    order_id: "57aacf7a-0e05-4dd0-9f97-77911fd03bd9",
    url: "https://example.test/archivo.pdf",
  }],
};

function renderModal(nextOrder = order, onRefresh = vi.fn(), currentUserId = "assigned-designer") {
  return {
    onRefresh,
    ...render(
      <OrderDetailModal
        onClose={() => {}}
        order={nextOrder}
        currentUserId={currentUserId}
        initialTab="files"
        designerFiles={[]}
        designerPreview={nextOrder.preview_image}
        onRefresh={onRefresh}
        onSendToQuotation={() => {}}
        quotationSending={false}
      />,
    ),
  };
}

describe("Designer OrderDetailModal file removal", () => {
  beforeEach(() => {
    rpc.mockReset();
    rpc.mockResolvedValue({ error: null });
    resolveOrderAssetUrl.mockReset();
    resolveOrderAssetUrl.mockResolvedValue("https://signed.example.test/preview.webp");
    vi.spyOn(window, "confirm").mockReturnValue(true);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("removes only the selected persisted file through the versioned designer RPC", async () => {
    const { onRefresh } = renderModal();

    fireEvent.click(screen.getByTitle("Eliminar archivo"));

    await waitFor(() => {
      expect(rpc).toHaveBeenCalledWith("designer_mutate_order_file", {
        p_order_id: order.id,
        p_action: "remove",
        p_file_id: order.order_production_files[0].id,
        p_expected_url: order.order_production_files[0].url,
        p_area_code: null,
        p_assigned_to: null,
        p_order_file_id: null,
      });
    });
    expect(window.confirm).not.toHaveBeenCalled();
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it("keeps removal available to the assigned Designer after the order leaves Diseño", () => {
    renderModal({ ...order, status: ORDER_STATUS.IN_QUOTE });
    expect(screen.getByRole("button", { name: /Eliminar archivo\.pdf/ })).toBeEnabled();
  });

  it("does not offer removal to a different Designer", () => {
    renderModal(order, vi.fn(), "another-designer");
    expect(screen.queryByTitle("Eliminar archivo")).not.toBeInTheDocument();
  });
});

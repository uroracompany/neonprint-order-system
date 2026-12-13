import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { OrderDetailModal } from "../pages/page-designer.jsx";
import { ORDER_STATUS } from "../utils/constants";

vi.mock("../utils/fileAccess", () => ({
  resolveOrderAssetUrl: vi.fn(() => Promise.resolve("")),
  openOrderAssetUrl: vi.fn(),
  requiresOrderAssetGateway: () => false,
}));

vi.mock("../../supabaseClient", () => ({
  supabase: {
    from: vi.fn(() => {
      const result = { data: [], error: null };
      const query = {
        select: vi.fn(() => query),
        eq: vi.fn(() => query),
        not: vi.fn(() => query),
        order: vi.fn(() => query),
        single: vi.fn(() => Promise.resolve({ data: null, error: null })),
        then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
      };
      return query;
    }),
    rpc: vi.fn(() => Promise.resolve({ data: [], error: null })),
    channel: vi.fn(() => {
      const channel = { on: vi.fn(() => channel), subscribe: vi.fn(() => channel) };
      return channel;
    }),
    removeChannel: vi.fn(),
  },
}));

vi.mock("../components/orders/OrderTrackingLink", () => ({ default: () => null }));

const DESIGNER_ID = "designer-1";
const baseOrder = {
  id: "57aacf7a-0e05-4dd0-9f97-77911fd03bd9",
  created_at: "2026-08-29T10:00:00.000Z",
  updated_at: "2026-08-29T10:00:00.000Z",
  status: ORDER_STATUS.IN_DESIGN,
  client_name: "Cliente de prueba",
  client_contact: "8090000000",
  description: "Orden de prueba",
  material: "Vinilo",
  order_type: "normal",
  order_design_type: "INTERNAL_DESING",
  designer_id: DESIGNER_ID,
  created_by: "seller-1",
  seller_name: "Vendedor de prueba",
  delivery_date: "2999-01-01",
  order_file_url: null,
  preview_image: null,
};

const renderModal = (order, props = {}) => render(
  <OrderDetailModal
    onClose={() => {}}
    order={{ ...baseOrder, ...order }}
    designerFiles={[]}
    designerPreview={order.preview_image}
    onRefresh={() => Promise.resolve()}
    onSendToQuotation={() => {}}
    onOpenProductionAssignment={() => {}}
    quotationSending={false}
    currentUserId={DESIGNER_ID}
    {...props}
  />
);

const banner = () => document.querySelector("[data-next-action]");

describe("Designer detail modal next-action banner", () => {
  it("tells an overdue order with nothing uploaded exactly what to do", () => {
    renderModal({ delivery_date: "2020-01-01" });
    expect(banner()).toHaveAttribute("data-next-action", "overdue-empty");
    expect(banner()).toHaveAttribute("role", "alert");
    expect(banner()).toHaveClass("is-danger");
    expect(screen.getByText(/y sin trabajo cargado/)).toBeInTheDocument();
    expect(within(banner()).getByRole("button", { name: "Subir archivos" })).toBeInTheDocument();
  });

  it("asks for the Voucher first when the order is on time", () => {
    renderModal({});
    expect(banner()).toHaveAttribute("data-next-action", "missing-voucher");
    expect(banner()).toHaveClass("designer-order-detail-missing-files", "is-warning");
    expect(screen.getByText("Falta el Voucher y los archivos de producción para poder enviar a Caja.")).toBeInTheDocument();
  });

  it("no longer shows the misleading 'Asigna un área de producción' copy without delivery date", () => {
    renderModal({ delivery_date: null });
    expect(screen.queryByText("Asigna un área de producción para habilitar el envío a Caja.")).not.toBeInTheDocument();
  });

  it("shows a read-only wait state while the order sits in Caja without payment", () => {
    renderModal({ status: ORDER_STATUS.IN_QUOTE, payment_status: "Pending_Payment", preview_image: "https://x/y.png" });
    expect(banner()).toHaveAttribute("data-next-action", "waiting-payment");
    expect(banner()).toHaveClass("is-info");
    expect(banner().querySelector("button")).toBeNull();
  });

  it("shows no banner to someone who is not the assigned designer", () => {
    renderModal({}, { currentUserId: "someone-else" });
    expect(banner()).toBeNull();
  });
});

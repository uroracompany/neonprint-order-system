// How Ventas opens an order in its own page. What the page shows is in seller-order-page.test.jsx.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ api: vi.fn(), user: {}, profile: {}, realtime: null, handoffs: {}, bellOrder: "" }));
const empty = vi.hoisted(() => ({ then: (done) => Promise.resolve({ data: [], error: null }).then(done), select: () => empty, eq: () => empty, order: () => empty }));

vi.mock("../../supabaseClient", () => ({ supabase: { from: () => empty } }));
vi.mock("../services/materialsService", () => ({ listMaterialCatalog: async () => ({ data: [] }), createMaterial: vi.fn() }));
vi.mock("../utils/adminApi", () => ({ adminApiFetch: mocks.api }));
vi.mock("../utils/clients", async (importOriginal) => ({ ...(await importOriginal()), loadClients: async () => [] }));
vi.mock("../hooks/useAuth", () => ({ useAuth: () => ({ user: mocks.user, profile: mocks.profile, signOut: vi.fn() }) }));
vi.mock("../hooks/useNotifications", () => ({ default: () => mocks.notif }));
vi.mock("../hooks/useOrderEventReviews", () => ({ default: () => ({ pendingByOrder: {}, acknowledgeOrder: vi.fn(), acknowledgeError: "" }) }));
vi.mock("../hooks/useNewOrderAssignments", () => ({ default: () => ({ pendingByOrder: mocks.newOrders, acknowledgeOrder: mocks.acknowledge }) }));
vi.mock("../hooks/useOrderReturnHandoffs", () => ({ default: () => ({ incomingByOrder: mocks.handoffs, historyByOrder: {}, refresh: vi.fn() }) }));
vi.mock("../hooks/useOrderInvoices", () => ({ useOrderInvoices: () => mocks.invoices }));
vi.mock("../components/invoices/OrderInvoice", () => ({ default: ({ order, canWrite, share, onBack }) => <button type="button" onClick={onBack}>{`factura de ${order.client_name} ${canWrite} ${share}`}</button> }));
vi.mock("../hooks/useOrdersRealtimeSync", () => ({ default: ({ refreshOrders }) => { mocks.realtime = refreshOrders; } }));
vi.mock("../hooks/useBoardLayout", () => ({
  useBoardLayout: () => ({ page: 1, setPage: mocks.setPage, viewMode: "cards", changeViewMode: vi.fn(), cardColumns: 4, changeCardColumns: vi.fn(), pageOptions: mocks.pageOptions, isPageSizeKnown: true }),
}));
vi.mock("../components/NotificationCenter", () => ({
  default: ({ onOpenOrderId }) => <button type="button" onClick={() => onOpenOrderId(mocks.bellOrder)}>campana</button>,
}));
vi.mock("../components/seller/SellerOrderPage", () => ({
  default: ({ order, loading, onAction, onBack, onRetry }) => (
    <section aria-label="detalle" aria-busy={loading}>
      <p>{order.client_name}, {order.status}, {order.order_production_files?.length ?? "sin"} archivos</p>
      <button type="button" onClick={onBack}>Regresar</button>
      <button type="button" onClick={onRetry}>Reintentar</button>
      <button type="button" onClick={() => onAction({ key: "cancel" }, order)}>Cancelar la abierta</button>
      <button type="button" onClick={() => onAction({ key: "return_to_cashier" }, order)}>Contestar a Caja</button>
    </section>
  ),
}));
vi.mock("../components/seller/CancelOrderWindow", () => ({ default: ({ onCancel }) => <button type="button" onClick={() => onCancel("Cambió de idea")}>confirmar cancelar</button> }));
vi.mock("../components/orders/ReturnToCashierWindow", () => ({ default: ({ handoff }) => <p>{`contestar ${handoff.id}`}</p> }));

import PageSeller from "../pages/pages-seller";

const listed = { id: "9f3a21b0-1111-4111-8111-111111111111", client_name: "Hotel Marea", status: "Pending", payment_status: "Pending_Payment", order_design_type: "INTERNAL_DESING", seller_id: "seller-1", created_by: "seller-1", created_at: "2026-12-24T12:00:00Z", updated_at: "2026-12-24T12:00:00Z" };
const other = { ...listed, id: "7a10c000-2222-4222-8222-222222222222", client_name: "Boutique Lía" };
const file = { id: "f1", url: "https://files.test/a.png" };
let server;
const Address = () => <output>{useLocation().search}</output>;
const open = (path = "/page-seller") => act(async () => { render(<MemoryRouter initialEntries={["/antes", path]}><PageSeller /><Address /></MemoryRouter>); });
const press = (name) => act(async () => { fireEvent.click(screen.getByRole("button", { name })); });
const detail = () => screen.queryByRole("region", { name: "detalle" });
const count = (action) => mocks.api.mock.calls.filter(([, body]) => body.action === action).length;

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  mocks.user = { id: "seller-1", email: "carla@example.com" };
  mocks.profile = { role: "seller" };
  mocks.notif = { notifications: [], toasts: [], unreadCount: 0, refresh: vi.fn() };
  mocks.setPage = vi.fn();
  mocks.pageOptions = { pageSize: 16, reserveFirstSlot: true };
  mocks.handoffs = {};
  mocks.newOrders = {};
  mocks.acknowledge = vi.fn();
  mocks.invoices = { enabled: false, loaded: true, byOrder: {}, refresh: vi.fn() };
  server = {
    list: () => ({ orders: [listed], page: 1, totalPages: 1, total: 1 }),
    detail: ({ order_id }) => {
      const order = [listed, other].find((item) => item.id === order_id);
      return order && { order: { ...order, order_production_files: [file] } };
    },
    cancel: () => ({ order: { ...listed, status: "cancelled" } }),
  };
  mocks.api.mockImplementation(async (_path, body) => {
    const result = await server[body.action]?.(body);
    return result ? { response: { ok: true }, result } : { response: { ok: false }, result: { error: "Orden no encontrada." } };
  });
});

describe("an order of Ventas in its own page", () => {
  it("opens at once with what the list knows, then brings its files, and goes back to the list as it was", async () => {
    let answer;
    server.detail = () => new Promise((resolve) => { answer = resolve; });
    await open();
    const search = screen.getByRole("searchbox");
    await press(/^Ver Orden/);
    expect(detail()).toHaveTextContent("Hotel Marea, Pending, sin archivos");
    expect(detail()).toHaveAttribute("aria-busy", "true");
    expect(screen.getByText(`?orderId=${listed.id}`)).toBeInTheDocument();
    expect(search.closest(".ob-page")).toHaveAttribute("inert");
    expect(screen.getAllByRole("button", { name: "campana" })).toHaveLength(1);
    await act(async () => answer({ order: { ...listed, order_production_files: [file] } }));
    expect(detail()).toHaveTextContent("1 archivos");
    await press("Regresar");
    expect(detail()).not.toBeInTheDocument();
    expect(screen.getByRole("searchbox")).toBe(search);
  });

  it("opens with its link an order that is not on this page of the list", async () => {
    await open(`/page-seller?orderId=${other.id}`);
    expect(detail()).toHaveTextContent("Boutique Lía");
    expect(count("detail")).toBe(1);
  });

  it("stops marking as new the one Administración gave them when it is opened", async () => {
    mocks.newOrders = { [listed.id]: { assigned_at: listed.created_at } };
    await open();
    expect(mocks.acknowledge).not.toHaveBeenCalled();
    await press(/^Ver Orden/);
    expect(mocks.acknowledge).toHaveBeenCalledWith(listed.id);
  });

  it("opens from the bell an order that is not on this page of the list", async () => {
    mocks.bellOrder = other.id;
    await open();
    await press("campana");
    expect(detail()).toHaveTextContent("Boutique Lía");
  });

  it("brings the open order again when its own notification is pressed", async () => {
    mocks.bellOrder = other.id;
    await open(`/page-seller?orderId=${other.id}`);
    await press("campana");
    expect(count("detail")).toBe(2);
    expect(detail()).toHaveTextContent("1 archivos");
  });

  it("says that it cannot open an order of somebody else, and shows the list", async () => {
    await open("/page-seller?orderId=de-otra-persona");
    expect(detail()).not.toBeInTheDocument();
    expect(screen.getAllByRole("alert").some((alert) => alert.textContent)).toBe(true);
    expect(screen.queryByText(/orderId/)).not.toBeInTheDocument();
  });

  it("keeps what it knows when the files do not arrive, and asks again", async () => {
    const good = server.detail;
    server.detail = () => null;
    await open();
    await press(/^Ver Orden/);
    expect(detail()).toHaveTextContent("Hotel Marea, Pending, sin archivos");
    server.detail = good;
    await press("Reintentar");
    expect(detail()).toHaveTextContent("1 archivos");
  });

  it("ignores the answer about an order that is no longer open", async () => {
    let answer;
    server.detail = () => new Promise((resolve) => { answer = resolve; });
    await open();
    await press(/^Ver Orden/);
    await press("Regresar");
    await act(async () => answer(null));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("cancels the open order and keeps its files in sight", async () => {
    await open(`/page-seller?orderId=${listed.id}`);
    await press("Cancelar la abierta");
    await press("confirmar cancelar");
    expect(detail()).toHaveTextContent("Hotel Marea, cancelled, 1 archivos");
  });

  it("tries again over the new version when somebody changed the order first", async () => {
    const newer = "2026-12-24T12:05:00Z";
    const sent = [];
    server.detail = () => ({ order: { ...listed, updated_at: sent.length ? newer : listed.updated_at, order_production_files: [file] } });
    server.cancel = (body) => {
      sent.push(body.expected_updated_at);
      return body.expected_updated_at === newer ? { order: { ...listed, status: "cancelled", updated_at: "2026-12-24T12:06:00Z" } } : null;
    };
    const answer = mocks.api.getMockImplementation();
    mocks.api.mockImplementation(async (path, body) => {
      const result = await answer(path, body);
      return body.action === "cancel" && !result.response.ok ? { response: { ok: false, status: 409 }, result: { error: "La orden cambió mientras la editabas.", code: "ORDER_STALE" } } : result;
    });
    await open(`/page-seller?orderId=${listed.id}`);
    await press("Cancelar la abierta");
    await press("confirmar cancelar");
    expect(sent).toEqual([listed.updated_at]);
    await press("confirmar cancelar");
    expect(sent).toEqual([listed.updated_at, newer]);
    expect(detail()).toHaveTextContent("Hotel Marea, cancelled, 1 archivos");
  });

  it("does not go back to an old reading that arrives after a change", async () => {
    let answer;
    await open(`/page-seller?orderId=${listed.id}`);
    server.detail = () => new Promise((resolve) => { answer = resolve; });
    await act(async () => { void mocks.realtime({ changes: [{ id: listed.id, operation: "UPDATE" }] }); });
    server.cancel = () => ({ order: { ...listed, status: "cancelled", updated_at: "2026-12-24T12:06:00Z" } });
    await press("Cancelar la abierta");
    await press("confirmar cancelar");
    await act(async () => answer({ order: { ...listed, order_production_files: [file] } }));
    expect(detail()).toHaveTextContent("Hotel Marea, cancelled");
  });

  it("answers the return of Caja from the order", async () => {
    mocks.handoffs = { [listed.id]: { id: "h1" } };
    await open(`/page-seller?orderId=${listed.id}`);
    await press("Contestar a Caja");
    expect(screen.getByText("contestar h1")).toBeInTheDocument();
  });

  it("follows what others change in the open order, and only in that one", async () => {
    await open(`/page-seller?orderId=${listed.id}`);
    await act(async () => mocks.realtime({ changes: [{ id: other.id, operation: "UPDATE" }] }));
    expect(count("detail")).toBe(1);
    server.detail = () => ({ order: { ...listed, status: "in_Design", order_production_files: [] } });
    await act(async () => mocks.realtime({ changes: [{ id: listed.id, operation: "UPDATE" }] }));
    expect(detail()).toHaveTextContent("Hotel Marea, in_Design, 0 archivos");
  });

  it("opens the invoice from the list and from its address, also when its order is not in the list", async () => {
    mocks.invoices.enabled = true;
    const external = { ...listed, order_design_type: "EXTERNAL_DESING" };
    server.list = () => ({ orders: [external], page: 1, totalPages: 1, total: 1 });
    server.detail = ({ order_id }) => ({ order: { ...external, id: order_id, client_name: order_id === listed.id ? "Hotel Marea" : "Boutique Lía", order_production_files: [file] } });
    await open();
    await press("Crear factura");
    expect(screen.getByText(`?invoice=${listed.id}`)).toBeInTheDocument();
    await press("factura de Hotel Marea true true");
    expect(screen.getByRole("button", { name: "Crear factura" })).toBeEnabled();
    cleanup();

    await open(`/page-seller?invoice=${other.id}`);
    await press("factura de Boutique Lía true true");
    expect(screen.queryByRole("button", { name: /^factura de/ })).not.toBeInTheDocument();
    cleanup();

    // The switch is off and there is no invoice.
    mocks.invoices.enabled = false;
    await open(`/page-seller?invoice=${other.id}`);
    expect(screen.queryByRole("button", { name: /^factura de/ })).not.toBeInTheDocument();
    expect(detail()).toBeNull();
  });
});

import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), list: {}, invoices: {}, assign: null }));
vi.mock("../../supabaseClient", () => ({ supabase: { rpc: mocks.rpc, from: vi.fn() } }));
vi.mock("../hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "yo", email: "tomas@food.test", user_metadata: { display_name: "Tomás Reyes" } }, profile: { role: "semi_admin" }, signOut: vi.fn() }) }));
vi.mock("../hooks/useSemiAdminOrders", () => ({ useSemiAdminOrders: () => mocks.list }));
vi.mock("../hooks/useClients", () => ({ useClients: () => ({ clients: [], clientsLoading: false, addClient: vi.fn(), search: vi.fn() }) }));
vi.mock("../hooks/useOrderInvoices", () => ({ useOrderInvoices: () => ({ byOrder: mocks.invoices, enabled: false, loaded: true, refresh: vi.fn() }) }));
vi.mock("../hooks/useOrderReturnHandoffs", () => ({ default: () => ({ incomingByOrder: {}, historyByOrder: {}, refresh: vi.fn() }) }));
vi.mock("../hooks/useNewOrderAssignments", () => ({ ANY_MODULE: "any", default: () => ({ pendingByOrder: {}, acknowledgeOrder: vi.fn() }) }));
vi.mock("../hooks/useNotifications", () => ({ default: () => ({ notifications: [], toasts: [], unreadCount: 0, refresh: vi.fn() }) }));
vi.mock("../hooks/useOrderEventReviews", () => ({ default: () => ({ pendingByOrder: {}, acknowledgeOrder: vi.fn(), acknowledgeError: "" }) }));
vi.mock("../hooks/useProductionThumbnails", () => ({ useProductionThumbnails: () => ({ get: () => null, add: () => {}, ready: false }) }));
vi.mock("../hooks/useSecureFileUrl", () => ({ useSecureFileUrl: () => ({ url: "", loading: false, error: null }), prefetchSecureImage: vi.fn() }));
vi.mock("../components/NotificationCenter", () => ({ default: () => null }));
vi.mock("../components/workbench/orderpage/OrderHistoryCard", () => ({ default: () => null }));
vi.mock("../components/ui/AssignModal", () => ({
  AssignModal: (props) => (props.open ? <div role="dialog" aria-label={props.title || props.role}><button type="button" onClick={() => props.onConfirm("elegida")}>Elegir</button></div> : null),
}));

import PageSemiAdmin from "../pages/page-semi-admin";
import { ORDER_ID, makeQuoteOrder } from "../test-utils/quote-orders";

const NO_FILES = { order_files: [], order_production_files: [], preview_image: "" };
const make = (order = {}) => makeQuoteOrder({ status: "Pending", designer_id: null, quote_id: null, ...NO_FILES, ...order });
const OWN = { created_by: "yo", seller_id: "yo" };
const button = (name, where = screen) => where.getByRole("button", { name });
const press = (name, where) => act(async () => { fireEvent.click(button(name, where)); });
const open = (path = "/page-seller") => act(async () => { render(<MemoryRouter initialEntries={[path]}><PageSemiAdmin /></MemoryRouter>); });
const show = (...orders) => { mocks.list.orders = orders; };
const card = () => within(document.querySelector(".ob-card"));
const dialog = () => within(screen.getByRole("dialog"));
const command = (action, payload) => ["semi_admin_execute_order_command", { p_order_id: ORDER_ID, p_action: action, p_payload: payload, p_expected_updated_at: "v1" }];

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  mocks.rpc.mockResolvedValue({ data: null, error: null });
  mocks.invoices = {};
  mocks.list = {
    orders: [], isReady: true, loading: false, isSearching: false, error: null, names: { monica: "Mónica Pérez", carla: "Carla Ruiz", julia: "Julia Mota", eladio: "Eladio Díaz" },
    refresh: vi.fn(async () => true), refreshOrder: vi.fn(async (id) => mocks.list.orders.find((order) => order.id === id) || null),
  };
});

describe("the list", () => {
  it("opens on what they have to do, and shows the rest when asked", async () => {
    show(make({ ...OWN, client_name: "La mía" }), make({ id: "otra", client_name: "La de Ventas" }));
    await open();
    expect(screen.getByText("La mía")).toBeInTheDocument();
    expect(screen.queryByText("La de Ventas")).not.toBeInTheDocument();
    await press(/^Todas/);
    expect(screen.getByText("La de Ventas")).toBeInTheDocument();
  });

  it("sends its own order to Diseño", async () => {
    show(make(OWN));
    await open();
    await press("Enviar a Diseño", card());
    await press("Elegir");
    expect(mocks.rpc).toHaveBeenCalledWith(...command("send_to_designer", { target_user_id: "elegida" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText("Enviada a Diseño")).toBeInTheDocument();
  });
});

describe("taking a stage", () => {
  it("asks why when somebody else loses it", async () => {
    show(make({ status: "in_Quote", quote_id: "julia" }));
    await open(`/page-seller?orderId=${ORDER_ID}`);
    await press("Tomar Caja");
    expect(dialog().getByText(/La tiene Julia Mota/)).toBeInTheDocument();
    expect(button("Tomar Caja", dialog())).toBeDisabled();
    await press("No está en el local", dialog());
    await press("Tomar Caja", dialog());
    expect(mocks.rpc).toHaveBeenCalledWith(...command("stage_responsibility", { stage: "quote", assignee_id: "yo", reason: "No está en el local" }));
    expect(screen.getByText("Ya la tienes tú. Julia recibió el aviso.")).toBeInTheDocument();
  });

  it("takes it at once when nobody has it", async () => {
    show(make({ status: "in_Quote" }));
    await open(`/page-seller?orderId=${ORDER_ID}`);
    await press("Tomar Caja");
    expect(mocks.rpc).toHaveBeenCalledWith(...command("stage_responsibility", { stage: "quote", assignee_id: "yo" }));
  });

  it("passes the one they have", async () => {
    show(make({ status: "in_Quote", quote_id: "yo" }));
    await open(`/page-seller?orderId=${ORDER_ID}`);
    await press("Pasarla");
    await press("Elegir", within(screen.getByRole("dialog", { name: "Pasar Caja" })));
    expect(mocks.rpc).toHaveBeenCalledWith(...command("stage_responsibility", { stage: "quote", assignee_id: "elegida" }));
  });

  it("keeps the window, over the newest version, when somebody changed the order first", async () => {
    show(make({ status: "in_Quote", quote_id: "julia" }));
    await open(`/page-seller?orderId=${ORDER_ID}`);
    await press("Tomar Caja");
    await press("No está en el local", dialog());
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { message: "ORDER_STALE" } });
    mocks.list.refreshOrder.mockResolvedValueOnce(make({ status: "in_Quote", quote_id: "julia", updated_at: "v2" }));
    await press("Tomar Caja", dialog());
    expect(screen.getByText(/Alguien cambió esta orden antes que tú/)).toBeInTheDocument();
    await press("Tomar Caja", dialog());
    expect(mocks.rpc).toHaveBeenLastCalledWith("semi_admin_execute_order_command", expect.objectContaining({ p_expected_updated_at: "v2" }));
  });
});

it("hands over its own order, always in its name", async () => {
  show(make({ ...OWN, status: "in_Completed", payment_status: "pagado", delivery_id: "eladio" }));
  await open();
  await press("Entregar", card());
  expect(dialog().queryByText("¿Quién la entrega?")).not.toBeInTheDocument();
  await press("Confirmar entrega");
  expect(mocks.rpc).toHaveBeenCalledWith("deliver_order", { p_order_id: ORDER_ID, p_receiver_name: null, p_comment: null, p_other_executor_name: null, p_expected_updated_at: "v1" });
  expect(screen.getByText(/Entrega recibió el aviso/)).toBeInTheDocument();
});

it("cancels its own order with a reason", async () => {
  show(make(OWN));
  await open(`/page-seller?orderId=${ORDER_ID}`);
  await press("Cancelar orden");
  fireEvent.change(dialog().getByRole("textbox"), { target: { value: "El cliente cambió de idea" } });
  await press("Sí, cancelar", dialog());
  expect(mocks.rpc).toHaveBeenCalledWith("semi_admin_cancel_owned_unpaid_order", { p_order_id: ORDER_ID, p_reason: "El cliente cambió de idea", p_expected_updated_at: "v1" });
});

it("shows its people, its client and what is missing of an order of somebody else", async () => {
  show(make({ status: "in_Design", designer_id: "monica" }));
  await open(`/page-seller?orderId=${ORDER_ID}`);
  const people = within(screen.getByRole("heading", { name: "Quién la tiene" }).closest("section"));
  expect(people.getByText("Mónica Pérez")).toBeInTheDocument();
  expect(people.getByText("Diseño, la tiene ahora")).toBeInTheDocument();
  expect(button("Tomarla", people)).toBeEnabled();
  expect(screen.getByText("Lo sube Diseño")).toBeInTheDocument();
});

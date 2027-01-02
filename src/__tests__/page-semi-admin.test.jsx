import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), list: {}, invoices: {}, assign: null }));
vi.mock("../../supabaseClient", () => ({ supabase: { rpc: mocks.rpc, from: vi.fn() } }));
vi.mock("../hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "yo", email: "tomas@food.test", user_metadata: { display_name: "Tomás Reyes" } }, profile: { role: "semi_admin" }, signOut: vi.fn() }) }));
vi.mock("../hooks/useProfileName", () => ({ useProfileName: () => "" }));
vi.mock("../hooks/useSemiAdminOrders", () => ({ useSemiAdminOrders: () => mocks.list }));
vi.mock("../hooks/useShopAreas", () => ({ useShopAreas: () => ({ areas: [{ code: "dtf", label: "DTF", is_active: true }], printers: [], loaded: true, failed: false, refresh: vi.fn() }) }));
vi.mock("../services/productionService", async (original) => ({ ...(await original()), listReturnedWork: async () => ({ data: [], error: null }), listOpenWork: async () => ({ data: [], error: null }) }));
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
import { makeWorkFile, makeWorkOrder } from "../test-utils/production-work";
import { ORDER_ID, makeQuoteOrder } from "../test-utils/quote-orders";

const NO_FILES = { order_files: [], order_production_files: [], preview_image: "" };
const make = (order = {}) => makeQuoteOrder({ status: "Pending", designer_id: null, quote_id: null, ...NO_FILES, ...order });
const OWN = { created_by: "yo", seller_id: "yo" };
const button = (name, where = screen) => where.getByRole("button", { name });
const press = (name, where) => act(async () => { fireEvent.click(button(name, where)); });
const open = async (path = "/page-seller") => {
  let page;
  await act(async () => { page = render(<MemoryRouter initialEntries={[path]}><PageSemiAdmin /></MemoryRouter>); });
  return page;
};
const show = (...orders) => { mocks.list.orders = orders; };
const row = () => within(document.querySelector(".ob-row"));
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
    show(make({ ...OWN, client_name: "La mía" }), make({ id: "otra", client_name: "La de otra persona" }));
    await open();
    expect(screen.getByText("La mía")).toBeInTheDocument();
    expect(screen.queryByText("La de Ventas")).not.toBeInTheDocument();
    await press(/^Todas/);
    expect(screen.getByText("La de otra persona")).toBeInTheDocument();
  });

  it("sends its own order to Diseño", async () => {
    show(make(OWN));
    await open();
    await press("Enviar a Diseño", row());
    await press("Elegir");
    expect(mocks.rpc).toHaveBeenCalledWith(...command("send_to_designer", { target_user_id: "elegida" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText("Enviada a Diseño")).toBeInTheDocument();
  });
});

describe("taking a stage", () => {
  const theirs = (order) => make({ status: "in_Design", designer_id: "monica", ...order });

  it("asks why when somebody else loses it", async () => {
    show(theirs());
    await open(`/page-seller?orderId=${ORDER_ID}`);
    await press("Tomar Diseño");
    expect(dialog().getByText(/La tiene Mónica Pérez/)).toBeInTheDocument();
    expect(button("Tomar Diseño", dialog())).toBeDisabled();
    await press("No está en el local", dialog());
    await press("Tomar Diseño", dialog());
    expect(mocks.rpc).toHaveBeenCalledWith(...command("stage_responsibility", { stage: "design", assignee_id: "yo", reason: "No está en el local" }));
    expect(screen.getByText("Ya la tienes tú. Mónica recibió el aviso.")).toBeInTheDocument();
  });

  it("takes it at once when nobody has it", async () => {
    show(theirs({ designer_id: null }));
    await open(`/page-seller?orderId=${ORDER_ID}`);
    await press("Tomar Diseño");
    expect(mocks.rpc).toHaveBeenCalledWith(...command("stage_responsibility", { stage: "design", assignee_id: "yo" }));
  });

  it("passes the one they have", async () => {
    show(theirs({ designer_id: "yo" }));
    await open(`/page-seller?orderId=${ORDER_ID}`);
    await press("Pasarla");
    await press("Elegir", within(screen.getByRole("dialog", { name: "Pasar Diseño" })));
    expect(mocks.rpc).toHaveBeenCalledWith(...command("stage_responsibility", { stage: "design", assignee_id: "elegida" }));
  });

  it("keeps the window, over the newest version, when somebody changed the order first", async () => {
    show(theirs());
    await open(`/page-seller?orderId=${ORDER_ID}`);
    await press("Tomar Diseño");
    await press("No está en el local", dialog());
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { message: "ORDER_STALE" } });
    mocks.list.refreshOrder.mockResolvedValueOnce(theirs({ updated_at: "v2" }));
    await press("Tomar Diseño", dialog());
    expect(screen.getByText(/Alguien cambió esta orden antes que tú/)).toBeInTheDocument();
    await press("Tomar Diseño", dialog());
    expect(mocks.rpc).toHaveBeenLastCalledWith("semi_admin_execute_order_command", expect.objectContaining({ p_expected_updated_at: "v2" }));
  });

  it("never offers Control de caja, in any state of the order", async () => {
    for (const order of [{}, { quote_id: "julia" }, { quote_id: "yo" }, { ...OWN, payment_status: "pagado" }]) {
      show(make({ status: "in_Quote", ...order }));
      const { unmount } = await open(`/page-seller?orderId=${ORDER_ID}`);
      expect(screen.queryByRole("button", { name: /Tomar|Pasarla|Confirmar|Cobrar|pago/ })).not.toBeInTheDocument();
      unmount();
    }
  });
});

describe("what they designed and also make", () => {
  const inProduction = (order, file) => makeWorkOrder({ id: ORDER_ID, designer_id: "yo", ...order }, [makeWorkFile("Camiseta", file), makeWorkFile("De otra persona", { assigned_to: "ana" })]);

  it("goes from the order to its board, with only their files", async () => {
    show(inProduction());
    await open();
    await press("Producir lo tuyo", row());
    expect(screen.getByText("Camiseta")).toBeInTheDocument();
    expect(screen.queryByText("De otra persona")).not.toBeInTheDocument();
    await act(async () => { fireEvent.click(screen.getAllByText("Camiseta")[0]); });
    expect(screen.getByRole("heading", { name: /Camiseta/ })).toBeInTheDocument();
  });

  it("does not offer the files of an order that they did not design, nor of one that is not paid", async () => {
    show(inProduction({ designer_id: "monica" }), inProduction({ id: "otra", status: "in_Quote" }));
    await open();
    await press(/^Todas/);
    expect(screen.queryByRole("button", { name: "Producir lo tuyo" })).not.toBeInTheDocument();
  });
});

it("hands over its own order, always in its name", async () => {
  show(make({ ...OWN, status: "in_Completed", payment_status: "pagado", delivery_id: "eladio" }));
  await open();
  await press("Entregar", row());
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

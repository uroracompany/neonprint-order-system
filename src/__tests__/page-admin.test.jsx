import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), list: {}, invoices: {}, invoicesOn: false, summary: null, catalog: null }));
vi.mock("../../supabaseClient", () => ({ supabase: { rpc: mocks.rpc, from: vi.fn() } }));
vi.mock("../hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "yo", email: "rosa@food.test", user_metadata: { display_name: "Rosa Gil" } }, profile: { role: "admin" }, signOut: vi.fn() }) }));
vi.mock("../hooks/useAdminOrders", () => ({ useAdminOrders: () => mocks.list }));
vi.mock("../hooks/useClients", () => ({ useClients: () => ({ clients: [], clientsLoading: false, addClient: vi.fn(), search: vi.fn() }) }));
vi.mock("../hooks/useOrderInvoices", () => ({ useOrderInvoices: () => ({ byOrder: mocks.invoices, enabled: mocks.invoicesOn, loaded: true, refresh: vi.fn() }), useInvoiceDetail: () => ({ invoice: null, isLatest: false, failed: false, retry: vi.fn() }) }));
vi.mock("../hooks/useOrdersRealtimeSync", () => ({ default: vi.fn() }));
vi.mock("../hooks/useNotifications", () => ({ default: () => ({ notifications: [], toasts: [], unreadCount: 0, refresh: vi.fn() }) }));
vi.mock("../hooks/useProductionThumbnails", () => ({ useProductionThumbnails: () => ({ get: () => null, add: () => {}, ready: false }) }));
vi.mock("../hooks/useSecureFileUrl", () => ({ useSecureFileUrl: () => ({ url: "", loading: false, error: null }), prefetchSecureImage: vi.fn() }));
const people = vi.hoisted(() => ({ or: () => people, is: async () => ({ data: [{ id: "monica", name: "Mónica Pérez" }], error: null }) }));
vi.mock("../services/profilesService", () => ({ listProfilesByRole: () => people, listActiveProfilesByRoles: vi.fn(async () => ({ data: [{ id: "julia", name: "Julia Mota" }, { id: "eva", name: "Eva Sosa" }], error: null })), getProfileName: vi.fn(async () => ({ data: null })) }));
vi.mock("../components/NotificationCenter", () => ({ default: () => null }));
vi.mock("../components/workbench/orderpage/OrderHistoryCard", () => ({ default: () => null }));

import PageAdmin from "../pages/page-admin";
import { makeEmptySummary, makeSummary } from "../test-utils/business-summary";
import { AUTHORIZED, ORDER_ID, makeQuoteOrder } from "../test-utils/quote-orders";

const button = (name, where = screen) => where.getByRole("button", { name });
const press = (name, where) => act(async () => { fireEvent.click(button(name, where)); });
const open = (path = "/dashboard") => act(async () => { render(<MemoryRouter initialEntries={[path]}><PageAdmin /></MemoryRouter>); });
const dialog = () => within(screen.getByRole("dialog"));
const role = () => within(screen.getByRole("region", { name: "Tu rol en esta orden" })).getByRole("status");
const available = (key, extra) => ({ key, available: true, ...extra });
const command = (action, payload, category, detail, version = "v1") => ["admin_execute_order_command", expect.objectContaining({ p_order_id: ORDER_ID, p_action: action, p_payload: payload, p_reason_category: category, p_reason_detail: detail, p_expected_updated_at: version })];

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  mocks.summary = makeSummary();
  mocks.catalog = {
    actions: [available("return_to_design"), available("route_quote", { requirements: { target_required: true } }), available("block_order"), available("cancel_order")],
    unavailable_actions: [],
    internal_actions: [{ key: "edit_order" }],
  };
  mocks.answers = {};
  mocks.rpc.mockImplementation(async (name) => {
    if (mocks.answers[name]) return mocks.answers[name].shift() || { data: null, error: null };
    return { data: { admin_business_summary: mocks.summary, admin_get_order_command_catalog: mocks.catalog }[name] ?? null, error: null };
  });
  mocks.invoices = {};
  mocks.invoicesOn = false;
  mocks.list = {
    orders: [makeQuoteOrder({ status: "in_Design" })], isReady: true, loading: false, isSearching: false, error: null, names: { yo: "Rosa Gil", monica: "Mónica Pérez", carla: "Carla Ruiz" },
    refresh: vi.fn(async () => true), refreshOrder: vi.fn(async (id) => mocks.list.orders.find((order) => order.id === id) || null),
  };
});

describe("Inicio", () => {
  it("opens on the money of the month and its goal", async () => {
    await open();
    expect(screen.getByRole("region", { name: "Facturado en diciembre" })).toHaveTextContent("RD$ 120,000");
    expect(screen.getByText("60%")).toBeInTheDocument();
    expect(button(/^Diciembre 2026: facturado RD\$ 120,000, cobrado RD\$ 90,000/)).toHaveAttribute("aria-pressed", "true");
  });

  it("reads another month when one is pressed", async () => {
    await open();
    await press(/^Noviembre 2026/);
    expect(mocks.rpc).toHaveBeenCalledWith("admin_business_summary", { p_month: "2026-11-01" });
  });

  it("does not read the numbers of the business while an order covers them", async () => {
    await open(`/dashboard?orderId=${ORDER_ID}`);
    expect(mocks.rpc).not.toHaveBeenCalledWith("admin_business_summary", expect.anything());
  });

  it("saves the goal that is written, and says what went wrong", async () => {
    mocks.answers.admin_set_business_goal = [{ data: null, error: { message: "sin red" } }, { data: null, error: null }];
    await open();
    await press("Cambiar la meta");
    fireEvent.change(dialog().getByRole("textbox"), { target: { value: "250,000" } });
    await press("Guardar meta", dialog());
    expect(dialog().getByRole("alert")).toBeInTheDocument();
    await press("Guardar meta", dialog());
    expect(mocks.rpc).toHaveBeenCalledWith("admin_set_business_goal", { p_month: "2026-12-01", p_amount: 250000 });
    expect(screen.getByText("Meta guardada")).toBeInTheDocument();
  });

  it("leads from what needs care to the list with it", async () => {
    mocks.list.orders = [makeQuoteOrder({ client_name: "La atrasada", delivery_date: "2020-01-10" }), makeQuoteOrder({ id: "otra", client_name: "La que va bien", delivery_date: "2099-01-10" })];
    await open();
    await press("Ver atrasadas");
    expect(screen.getByText("La atrasada")).toBeInTheDocument();
    expect(screen.queryByText("La que va bien")).not.toBeInTheDocument();
  });

  it("explains itself while there are no invoices", async () => {
    mocks.summary = makeEmptySummary();
    await open();
    expect(screen.getByText("El dinero empieza a contar con la primera factura que llegue a Caja.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /meta/ })).not.toBeInTheDocument();
  });
});

describe("Órdenes", () => {
  it("shows them in cards or in a table, and opens again as it was left", async () => {
    const path = "/dashboard?tab=orders";
    await open(path);
    expect(screen.getByLabelText("Cartas de órdenes")).toBeInTheDocument();
    await act(async () => { fireEvent.click(screen.getAllByRole("button", { name: "Ver en tabla" })[0]); });
    const table = within(screen.getByRole("table", { name: "Tabla de órdenes" }));
    expect(table.getByRole("row", { name: /Café Aurora/ })).toHaveTextContent("Mónica Pérez");
    cleanup();
    await open(path);
    expect(screen.getByRole("table", { name: "Tabla de órdenes" })).toBeInTheDocument();
  });
});

describe("¿En qué va una orden?", () => {
  const search = (value) => act(async () => { fireEvent.change(screen.getByRole("searchbox", { name: /Buscar una orden/ }), { target: { value } }); });

  it("answers in one sentence, and opens it with Enter", async () => {
    await open();
    await search("aurora");
    expect(screen.getByText("Se está diseñando.")).toBeInTheDocument();
    await act(async () => { fireEvent.keyDown(screen.getByRole("searchbox", { name: /Buscar una orden/ }), { key: "Enter" }); });
    expect(dialog().getByText("Mónica Pérez")).toBeInTheDocument();
    expect(dialog().getByRole("link", { name: "Decírselo al cliente" })).toHaveAttribute("href", expect.stringContaining("18095550112"));
    await press("Abrir la orden", dialog());
    expect(role()).toHaveTextContent("Rol de DiseñoLa tiene Mónica Pérez");
  });

  it("says so when there is none", async () => {
    await open();
    await search("nadie");
    expect(screen.getByText("No hay ninguna orden con «nadie».")).toBeInTheDocument();
  });
});

describe("the open order", () => {
  const BLOCK = { owner_id: "yo", expected_resolution_at: "2026-12-29" };
  const openOrder = () => open(`/dashboard?tab=orders&orderId=${ORDER_ID}`);
  const manage = async (name) => {
    await openOrder();
    await press("Administrar");
    await press(name, dialog());
  };

  it("moves it with who receives it and the reason", async () => {
    await manage(/^Mover a otra etapa/);
    await press("Caja", dialog());
    await press("Ya puede avanzar", dialog());
    expect(button("Mover orden", dialog())).toBeDisabled();
    await press(/Julia Mota/, dialog());
    await press("Mover orden", dialog());
    expect(mocks.rpc).toHaveBeenCalledWith(...command("route_quote", expect.objectContaining({ target_user_id: "julia" }), "workflow_correction", "Ya puede avanzar"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("blocks it with a reason", async () => {
    await manage(/^Bloquear/);
    await press("Falta material", dialog());
    await press("Bloquear orden", dialog());
    expect(mocks.rpc).toHaveBeenCalledWith(...command("block_order", BLOCK, "operational_priority", "Falta material"));
    expect(screen.getByText("Orden bloqueada")).toBeInTheDocument();
  });

  it("keeps the window, over the newest version, when somebody changed the order first", async () => {
    mocks.answers.admin_execute_order_command = [{ data: null, error: { message: "La orden cambió mientras trabajabas." } }];
    await manage(/^Bloquear/);
    await press("Falta material", dialog());
    mocks.list.refreshOrder.mockResolvedValueOnce(makeQuoteOrder({ status: "in_Design", updated_at: "v2" }));
    await press("Bloquear orden", dialog());
    expect(screen.getByText(/Alguien cambió esta orden antes que tú/)).toBeInTheDocument();
    await press("Bloquear orden", dialog());
    expect(mocks.rpc).toHaveBeenLastCalledWith(...command("block_order", BLOCK, "operational_priority", "Falta material", "v2"));
  });

  it("frees a blocked one with one press", async () => {
    mocks.list.orders = [makeQuoteOrder({ status: "in_Design", operational_status: "blocked" })];
    await openOrder();
    expect(screen.queryByRole("region", { name: "Tu rol en esta orden" })).not.toBeInTheDocument();
    await press(/^Liberar la orden/);
    expect(mocks.rpc).toHaveBeenCalledWith(...command("resume_order", {}, "operational_priority", "Liberada por Administración"));
  });
});

describe("an order worked with the role of its stage", () => {
  const openOrder = async (order = {}, invoice = null) => {
    mocks.list.orders = [makeQuoteOrder(order)];
    if (invoice) mocks.invoices = { [ORDER_ID]: { id: "f1", order_id: ORDER_ID, items: [], total: 5000, balance: 5000, ...invoice } };
    await open(`/dashboard?tab=orders&orderId=${ORDER_ID}`);
  };
  const roles = () => within(screen.getByRole("group", { name: "Cambiar rol" })).getAllByRole("button").map((item) => item.textContent);

  it("opens in the role that has the next step, and only goes back to the ones before", async () => {
    await openOrder({ status: "in_Quote" });
    expect(role()).toHaveTextContent("Rol de CajaLa tienes tú");
    expect(roles()).toEqual(["Atención", "Diseño", "Cajaahora"]);
    expect(button("Autorizar Producción")).toBeInTheDocument();
  });

  it("corrects what another role did without moving the order, and comes back", async () => {
    await openOrder({ status: "in_Quote" });
    await press("Atención");
    expect(role()).toHaveTextContent("Rol de AtenciónLa orden sigue en Caja");
    expect(screen.getByText("Corriges lo de Atención")).toBeInTheDocument();
    expect(mocks.rpc).not.toHaveBeenCalledWith("admin_execute_order_command", expect.anything());
    await press("Volver a Caja");
    expect(role()).toHaveTextContent("Rol de Caja");
  });

  it("changes the client and the priority with the role of whoever attends", async () => {
    await openOrder({ status: "in_Quote" });
    await press("Atención");
    await press("Editar");
    await press(/^911/, dialog());
    await press("Guardar cambios", dialog());
    expect(mocks.rpc).toHaveBeenCalledWith("admin_edit_order_with_file_specifications", expect.objectContaining({ p_order_id: ORDER_ID, p_expected_updated_at: "v1", p_changes: { order_type: "orden 911" } }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("sends it to Diseño, also to oneself", async () => {
    await openOrder({ status: "Pending", designer_id: null, quote_id: null });
    expect(role()).toHaveTextContent("Rol de Atención");
    await press("Enviar a Diseño");
    await press(/^Yo/, dialog());
    await press(/Enviar/, dialog());
    expect(mocks.rpc).toHaveBeenCalledWith(...command("route_design", { target_user_id: "yo" }, "workflow_correction", expect.any(String)));
    expect(screen.getByText("Ahora Diseño la llevas tú")).toBeInTheDocument();
  });

  it("goes back to whoever prepared it once Caja collected the invoice", async () => {
    mocks.invoicesOn = true;
    await openOrder({ status: "in_Quote", ...AUTHORIZED }, { status: "paid", balance: 0 });
    expect(role()).toHaveTextContent("Rol de Diseño");
    expect(roles()).toEqual(["Atención", "Diseñoahora", "Caja"]);
    expect(button("Enviar a Producción")).toBeInTheDocument();
  });

  it("only reads what was done in a delivered order", async () => {
    await openOrder({ status: "in_Delivered", payment_status: "pagado" });
    expect(role()).toHaveTextContent("Ya se entregó");
    await press("Atención");
    expect(screen.getByText("Lo que hizo Atención")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Editar" })).not.toBeInTheDocument();
  });
});

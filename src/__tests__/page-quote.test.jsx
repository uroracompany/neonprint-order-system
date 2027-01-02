import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  service: Object.fromEntries(["savePayment", "authorizeProduction", "returnOrderFromQuote", "linkOrderClient", "acknowledgeReturn"].map((name) => [name, vi.fn()])),
  invoiceService: { collectInvoice: vi.fn(), returnInvoice: vi.fn(), findInvoiceWithCode: async () => ({ data: null, error: null }) },
  invoices: {},
  archive: vi.fn(),
  list: {},
  credits: {},
  answered: {},
  reviews: {},
  toasts: [],
  acknowledge: vi.fn(),
  seenReview: vi.fn(),
  refreshReturns: vi.fn(),
  signOut: vi.fn(),
  copyText: vi.fn(),
  search: vi.fn(),
  bell: {},
}));
vi.mock("../../supabaseClient", () => ({ supabase: { supabaseUrl: "https://proyecto.example", rpc: async () => ({ data: false, error: null }) } }));
vi.mock("../services/quoteOrdersService", () => mocks.service);
vi.mock("../utils/archive", async (original) => ({ ...(await original()), archiveOrder: mocks.archive }));
vi.mock("../hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "yo" }, profile: { name: "Julia Mota" }, signOut: mocks.signOut }) }));
// The list is drawn again when a test changes its orders, as the real one does.
vi.mock("../hooks/useQuoteOrders", async () => {
  const { useReducer } = await import("react");
  return {
    useQuoteOrders: () => {
      mocks.redraw = useReducer((count) => count + 1, 0)[1];
      return mocks.list;
    },
  };
});
vi.mock("../hooks/useQuoteCredits", () => ({ useQuoteCredits: () => mocks.credits }));
vi.mock("../hooks/useInvoiceList", () => ({ useInvoiceList: () => mocks.invoices, useListedInvoice: ({ all }, id) => all.find((invoice) => invoice.id === id) || null }));
vi.mock("../services/invoicesService", async (original) => ({ ...(await original()), ...mocks.invoiceService }));
vi.mock("../hooks/useClients", () => ({ useClients: (userId) => ({ clients: userId ? [{ id: "c2", name: "Hotel Marea", phone: "8095550199" }] : [], clientsLoading: false, search: mocks.search }) }));
vi.mock("../hooks/useNewOrderAssignments", () => ({ default: () => ({ pendingByOrder: { [mocks.newOrderId]: {} }, acknowledgeOrder: mocks.acknowledge }) }));
vi.mock("../hooks/useNotifications", () => ({ default: () => ({ notifications: [], toasts: mocks.toasts, unreadCount: 0, refresh: vi.fn() }) }));
vi.mock("../hooks/useOrderEventReviews", () => ({ default: () => ({ pendingByOrder: mocks.reviews, acknowledgeOrder: mocks.seenReview, acknowledgeError: "" }) }));
vi.mock("../hooks/useOrderReturnHandoffs", () => ({ default: () => ({ acknowledgementByOrder: mocks.answered, refresh: mocks.refreshReturns }) }));
vi.mock("../hooks/useSecureFileUrl", () => ({ useSecureFileUrl: () => ({ url: "", loading: false, error: null }), prefetchSecureImage: vi.fn() }));
vi.mock("../components/NotificationCenter", () => ({
  default: (props) => {
    mocks.bell = props;
    return <button type="button" onClick={() => props.onOpenOrder(props.orders[0])}>campana</button>;
  },
}));
vi.mock("../utils/copyText", () => ({ copyText: mocks.copyText }));

import PageQuote from "../pages/page-quote";
import { AUTHORIZED, ORDER_ID, WITHOUT_AREA, makeQuoteOrder } from "../test-utils/quote-orders";

const button = (name) => screen.getByRole("button", { name });
const press = (name) => act(async () => { fireEvent.click(button(name)); });
const fromMenu = async (name) => {
  fireEvent.click(button(/^Más acciones/));
  await act(async () => { fireEvent.click(screen.getByRole("menuitem", { name })); });
};
const Address = () => <output>{useLocation().search}</output>;
const open = (path = "/quote") => act(async () => { render(<MemoryRouter initialEntries={[path]}><PageQuote /><Address /></MemoryRouter>); });
const show = (...orders) => {
  mocks.list = { ...mocks.list, orders: orders.map(makeQuoteOrder) };
  mocks.redraw?.();
};
const page = () => screen.queryByRole("region", { name: "Cobro" });
const stale = { data: null, error: { message: "ORDER_STALE" } };

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  sessionStorage.clear();
  Object.values(mocks.service).forEach((step) => step.mockResolvedValue({ data: {}, error: null }));
  mocks.archive.mockResolvedValue({ data: {}, error: null });
  mocks.copyText.mockResolvedValue(true);
  Object.assign(mocks, { redraw: null, newOrderId: ORDER_ID, answered: {}, reviews: {}, toasts: [] });
  mocks.list = {
    orders: [makeQuoteOrder()], loaded: true, isReady: true, loading: false, error: null, names: { carla: "Carla Ruiz", monica: "Mónica Pérez" }, paidToday: new Set(),
    refresh: vi.fn(async () => true), refreshOrder: vi.fn(async () => null), patchOrder: vi.fn(),
  };
  mocks.invoices = { enabled: false, isInUse: false, invoices: [], all: [], ownOrderIds: [], collectedToday: 0, creditBalance: 0, loaded: true, loading: false, failed: false, refresh: vi.fn(async () => true) };
  mocks.credits = {
    groups: [], loading: false, error: "", staleProblem: "", ready: true, remindersProblem: "", authors: {}, now: Date.now(), dueReminders: [],
    refresh: vi.fn(async () => true),
  };
});

describe("list of Caja", () => {
  it("goes between the orders and the credits, and says where it is", async () => {
    await open();
    expect(button("Órdenes")).toHaveAttribute("aria-pressed", "true");
    await press("Créditos");
    expect(button("Créditos")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("?view=credits")).toBeInTheDocument();
    expect(screen.getByText("Nadie te debe facturas")).toBeInTheDocument();
    await press("Órdenes");
    expect(screen.getByText("Café Aurora")).toBeInTheDocument();
  });

  it("does not offer to create orders", async () => {
    await open();
    expect(screen.queryByRole("button", { name: /nueva orden|crear/i })).not.toBeInTheDocument();
  });

  it("filters with its counters, and says it when there is nothing left to do", async () => {
    show({}, { id: "otra", client_name: "Hotel Marea", payment_status: "pagado" });
    await open();
    await press(/Por autorizar/);
    expect(screen.queryByText("Café Aurora")).not.toBeInTheDocument();
    expect(screen.getByText("Hotel Marea")).toBeInTheDocument();
    await press(/Con pago parcial/);
    expect(screen.getByText("Ninguna orden debe el resto")).toBeInTheDocument();
  });

  it("never shows a zero while it does not know", async () => {
    mocks.list = { ...mocks.list, orders: [], loaded: false, isReady: false, loading: true };
    await open();
    expect(button(/Por cobrar/)).not.toHaveTextContent(/\d/);
  });

  it("offers to try again when the orders could not be read", async () => {
    mocks.list = { ...mocks.list, orders: [], loaded: false, isReady: false, error: new Error("sin red") };
    await open();
    await press("Reintentar");
    expect(mocks.list.refresh).toHaveBeenCalledOnce();
  });

  it("marks what is new, what was changed and what came back", async () => {
    mocks.answered = { [ORDER_ID]: { id: "h1" } };
    mocks.reviews = { [ORDER_ID]: { reviews: [] } };
    await open();
    for (const label of ["Orden nueva", "Corregida", "Cambió Administración"]) expect(screen.getByText(label)).toBeInTheDocument();
  });

  it("says so if something could not be updated", async () => {
    mocks.credits.refresh.mockResolvedValue(false);
    await open();
    await press("Recargar");
    expect(screen.getByText(/No se pudo actualizar todo/)).toBeInTheDocument();
  });

  it("gives the bell the orders to open", async () => {
    await open();
    expect(mocks.bell.orders).toBe(mocks.list.orders);
    await press("campana");
    expect(page()).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "campana" })).toHaveLength(1);
  });

  it("signs out", async () => {
    await open();
    await press("Cerrar sesión");
    expect(mocks.signOut).toHaveBeenCalledOnce();
  });
});

describe("steps from the list", () => {
  it("collects in a window, and offers to authorise right there", async () => {
    const paid = makeQuoteOrder({ invoice_number: "F-1048", payment_status: "pagado", updated_at: "v2" });
    mocks.service.savePayment.mockImplementation(async () => {
      mocks.list.refreshOrder.mockResolvedValue(paid);
      return { data: {}, error: null };
    });
    await open();
    await press("Registrar pago");
    fireEvent.change(screen.getByLabelText("Código de factura"), { target: { value: "F-1048" } });
    fireEvent.click(button("Pagado"));
    await press("Guardar pago");
    expect(mocks.service.savePayment).toHaveBeenCalledExactlyOnceWith(makeQuoteOrder(), expect.objectContaining({ status: "pagado", invoice: "F-1048" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText("Pago guardado")).toBeInTheDocument();
    expect(mocks.credits.refresh).toHaveBeenCalled();
    await press("Autorizar Producción");
    expect(mocks.service.authorizeProduction).toHaveBeenCalledExactlyOnceWith(paid);
    expect(screen.getByText("Producción autorizada")).toBeInTheDocument();
  });

  it("keeps the window when the payment fails, over the version that was left", async () => {
    const left = makeQuoteOrder({ invoice_number: "F-1048", updated_at: "v2" });
    mocks.service.savePayment.mockResolvedValue({ data: null, error: { message: "Failed to fetch" }, order: left });
    mocks.list.patchOrder.mockImplementation(() => show(left));
    await open();
    await press("Registrar pago");
    fireEvent.change(screen.getByLabelText("Código de factura"), { target: { value: "F-1048" } });
    fireEvent.click(button("Crédito"));
    await press("Guardar pago");
    expect(mocks.list.patchOrder).toHaveBeenCalledWith(ORDER_ID, left);
    expect(within(screen.getByRole("dialog")).getByRole("alert")).toBeInTheDocument();
    expect(button("Crédito")).toHaveAttribute("aria-pressed", "true");
  });

  it("authorises once, and reads the order again if it had changed", async () => {
    show({ payment_status: "credito" });
    mocks.service.authorizeProduction.mockResolvedValue(stale);
    await open();
    await press("Autorizar Producción");
    expect(mocks.service.authorizeProduction).toHaveBeenCalledOnce();
    expect(mocks.list.refreshOrder).toHaveBeenCalledWith(ORDER_ID);
    expect(screen.queryByText("Producción autorizada")).not.toBeInTheDocument();
  });

  it("does not authorise what still waits for its files", async () => {
    show({ payment_status: "pagado", order_production_files: [WITHOUT_AREA] });
    await open();
    expect(screen.queryByRole("button", { name: "Autorizar Producción" })).not.toBeInTheDocument();
    expect(screen.getByText("Diseño debe elegir el área de 1 archivo")).toBeInTheDocument();
  });

  it("returns an order with its reason", async () => {
    await open();
    await fromMenu("Devolver a Diseño");
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByRole("textbox"), { target: { value: "Falta la medida del letrero" } });
    await act(async () => { fireEvent.click(within(dialog).getAllByRole("button").at(-1)); });
    expect(mocks.service.returnOrderFromQuote).toHaveBeenCalledExactlyOnceWith(makeQuoteOrder(), "Falta la medida del letrero");
    expect(screen.getByText("Orden devuelta")).toBeInTheDocument();
    expect(mocks.refreshReturns).toHaveBeenCalled();
  });

  it("archives an order and takes it out at once", async () => {
    show({ payment_status: "pagado", status: "in_Delivered", ...AUTHORIZED });
    await open();
    await fromMenu("Archivar orden");
    await act(async () => { fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: /^Archivar/ })); });
    expect(mocks.archive).toHaveBeenCalledWith(expect.objectContaining({ id: ORDER_ID }), "quote");
    expect(mocks.list.patchOrder).toHaveBeenCalledWith(ORDER_ID, { is_archived_quote: true });
  });

  it("chooses a registered client over the payment, without losing what was written", async () => {
    show({ client_id: null });
    mocks.list.patchOrder.mockImplementation((_id, patch) => show({ ...patch }));
    await open();
    await press("Registrar pago");
    fireEvent.change(screen.getByLabelText("Código de factura"), { target: { value: "F-1048" } });
    fireEvent.click(button("Crédito"));
    await press("Elegir cliente");
    fireEvent.click(screen.getByRole("button", { name: /Hotel Marea/ }));
    await press("Guardar cliente");
    expect(mocks.service.linkOrderClient).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: ORDER_ID }), expect.objectContaining({ id: "c2" }));
    expect(mocks.service.savePayment).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog", { name: "Elegir cliente registrado" })).not.toBeInTheDocument();
    expect(screen.getByLabelText("Código de factura")).toHaveValue("F-1048");
    expect(button("Guardar pago")).toBeEnabled();
  });

  it("does not let Caja register a new client", async () => {
    show({ client_id: null });
    await open();
    await fromMenu("Elegir cliente registrado");
    expect(screen.queryByRole("button", { name: /cliente nuevo/i })).not.toBeInTheDocument();
  });

  it("copies the link of the client", async () => {
    await open();
    await press(/^(Copiar|Enlace)/);
    expect(mocks.copyText).toHaveBeenCalledWith(expect.stringContaining("token"));
    expect(screen.getByText("Enlace de seguimiento copiado")).toBeInTheDocument();
  });
});

describe("page of an order", () => {
  const path = `/quote?orderId=${ORDER_ID}`;

  it("opens the order of the address, once, and marks it as seen", async () => {
    await open(path);
    expect(page()).toBeInTheDocument();
    expect(mocks.acknowledge).toHaveBeenCalledExactlyOnceWith(ORDER_ID);
    expect(mocks.list.refreshOrder).toHaveBeenCalledExactlyOnceWith(ORDER_ID);
  });

  it("shows only what Caja needs: payment, voucher, work and client", async () => {
    await open(path);
    expect(screen.getAllByRole("region").map((item) => item.getAttribute("aria-label") || document.getElementById(item.getAttribute("aria-labelledby"))?.textContent)).toEqual(expect.arrayContaining(["Cobro", "Voucher", "Trabajo", "Cliente"]));
    expect(screen.queryByText("Archivos")).not.toBeInTheDocument();
    expect(screen.queryByText("Historial")).not.toBeInTheDocument();
    expect(screen.getByText("Letrero para la entrada")).toBeInTheDocument();
    expect(screen.getByRole("textbox")).toBe(screen.getByLabelText("Código de factura"));
  });

  it("saves the payment and authorises without leaving the order", async () => {
    show({ invoice_number: "F-1048" });
    mocks.service.savePayment.mockImplementation(async () => {
      show({ invoice_number: "F-1048", payment_status: "pagado" });
      mocks.list.refreshOrder.mockResolvedValue(mocks.list.orders[0]);
      return { data: {}, error: null };
    });
    await open(path);
    expect(button("Autorizar Producción")).toBeDisabled();
    fireEvent.click(button("Pagado"));
    await press("Guardar pago");
    expect(page()).toBeInTheDocument();
    await press("Autorizar Producción");
    expect(mocks.service.authorizeProduction).toHaveBeenCalledOnce();
  });

  it("goes back to the list after returning the order", async () => {
    await open(path);
    await fromMenu("Devolver a Diseño");
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByRole("textbox"), { target: { value: "Falta la medida del letrero" } });
    await act(async () => { fireEvent.click(within(dialog).getAllByRole("button").at(-1)); });
    await waitFor(() => expect(page()).not.toBeInTheDocument());
  });

  it("says what came back corrected until it is seen", async () => {
    mocks.answered = { [ORDER_ID]: { id: "h1", recipient_name: "Mónica Pérez", response_note: "Ya tiene la medida" } };
    await open(path);
    expect(screen.getByText("Ya tiene la medida")).toBeInTheDocument();
    await press(/entendido|vi/i);
    expect(mocks.service.acknowledgeReturn).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: "h1" }));
    expect(mocks.refreshReturns).toHaveBeenCalled();
  });

  it("says that it cannot open an order of somebody else", async () => {
    await open("/quote?orderId=de-otra-caja");
    expect(page()).not.toBeInTheDocument();
    expect(screen.getByText(/No se pudo abrir la orden/)).toBeInTheDocument();
  });

  it("shows that the order is on its way while the list loads", async () => {
    mocks.list = { ...mocks.list, orders: [], loaded: false, isReady: false, loading: true };
    await open(path);
    expect(screen.getByRole("status", { name: "Cargando la orden" })).toBeInTheDocument();
  });
});

describe("express invoices", () => {
  const invoice = {
    id: "f1", order_id: ORDER_ID, code: "F-1001", status: "sent", owner_id: "monica", owner_name: "Mónica Pérez", client_id: "c1", client_name: "Boutique Lía", client_phone: "8095550111",
    total: 350, paid: 0, balance: 350, discount: 0, payment_plan: "full", planned_amount: null, client_location: "shop", payments: [], sent_at: "2026-12-25T18:00:00Z", version: 1,
    items: [{ position: 1, description: "Logo", quantity: 1, unit_price: 350, amount: 350 }],
    order: { id: ORDER_ID, status: "in_Quote", express: [{ name: "Logo", area: "digital", type: null }], is_ready: true },
  };

  it("collects one without leaving the list, and says where the order went", async () => {
    mocks.invoices = { ...mocks.invoices, enabled: true, isInUse: true, invoices: [invoice], all: [invoice] };
    mocks.invoiceService.collectInvoice.mockResolvedValue({ data: { ...invoice, status: "paid" }, error: null });
    await open();
    expect(screen.getByText("Express")).toBeInTheDocument();
    await press("Cobrar");
    fireEvent.change(screen.getByRole("textbox", { name: "Código de facturación" }), { target: { value: "B-1" } });
    fireEvent.click(button("Efectivo"));
    await act(async () => { fireEvent.submit(button("Cobrar RD$ 350").form); });
    expect(mocks.invoiceService.collectInvoice).toHaveBeenCalledWith(expect.objectContaining({ id: "f1" }), expect.objectContaining({ mode: "full", code: "B-1", method: "cash" }));
    expect(screen.getByText("Factura F-1001 cobrada. La orden pasó a Producción")).toBeInTheDocument();
  });
});

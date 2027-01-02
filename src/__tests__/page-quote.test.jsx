import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  service: Object.fromEntries(["completePayment", "linkOrderClient"].map((name) => [name, vi.fn()])),
  invoiceService: { collectInvoice: vi.fn(), returnInvoice: vi.fn(), passConfirmedOrder: vi.fn(), openInvoice: vi.fn(async () => ({ data: null, error: null })), findInvoiceWithCode: async () => ({ data: null, error: null }) },
  invoices: {},
  archive: vi.fn(),
  list: {},
  credits: {},
  reviews: {},
  toasts: [],
  acknowledge: vi.fn(),
  seenReview: vi.fn(),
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
vi.mock("../hooks/useSecureFileUrl", () => ({ useSecureFileUrl: () => ({ url: "", loading: false, error: null }), prefetchSecureImage: vi.fn() }));
vi.mock("../components/NotificationCenter", () => ({
  default: (props) => {
    mocks.bell = props;
    return <button type="button" onClick={() => props.onOpenOrder(props.orders[0])}>campana</button>;
  },
}));
vi.mock("../utils/copyText", () => ({ copyText: mocks.copyText }));

import PageQuote from "../pages/page-quote";
import { AUTHORIZED, ORDER_ID, makeQuoteOrder } from "../test-utils/quote-orders";

const button = (name) => screen.getByRole("button", { name });
const press = (name) => act(async () => { fireEvent.click(button(name)); });
const fromMenu = async (name) => {
  fireEvent.click(button(/^Más acciones/));
  await act(async () => { fireEvent.click(screen.getByRole("menuitem", { name })); });
};
const Address = () => <output>{useLocation().search}</output>;
const ORDERS = "/quote?view=orders";
const open = (path = ORDERS) => act(async () => { render(<MemoryRouter initialEntries={[path]}><PageQuote /><Address /></MemoryRouter>); });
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
  [...Object.values(mocks.service), mocks.invoiceService.passConfirmedOrder].forEach((step) => step.mockResolvedValue({ data: {}, error: null }));
  mocks.archive.mockResolvedValue({ data: {}, error: null });
  mocks.copyText.mockResolvedValue(true);
  Object.assign(mocks, { redraw: null, newOrderId: ORDER_ID, reviews: {}, toasts: [] });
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

// The orders of before the invoices, and the ones that already have one.
const PAID = { payment_status: "pagado", invoice_number: "F-1048" };
const PARTIAL = { payment_status: "parcial", invoice_number: "F-1048", status: "in_Production", ...AUTHORIZED };
const invoice = {
  id: "f1", order_id: ORDER_ID, code: "F-1001", status: "sent", owner_id: "monica", owner_name: "Mónica Pérez", client_id: "c1", client_name: "Boutique Lía", client_phone: "8095550111",
  total: 350, paid: 0, balance: 350, discount: 0, payment_plan: "full", planned_amount: null, client_location: "shop", payments: [], sent_at: "2026-12-25T18:00:00Z", version: 1,
  items: [{ position: 1, description: "Logo", quantity: 1, unit_price: 350, amount: 350 }],
  order: { id: ORDER_ID, status: "in_Quote", files: [], express: [{ name: "Logo", area: "digital", type: null }], missing: [] },
};
const withInvoices = (...invoices) => {
  mocks.invoices = { ...mocks.invoices, invoices, all: invoices, ownOrderIds: invoices.map((item) => item.order_id) };
};

describe("list of Control de caja", () => {
  it("starts in the orders with their invoice, and goes to the credits", async () => {
    withInvoices(invoice);
    await open("/quote");
    expect(button("Órdenes")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("Boutique Lía")).toBeInTheDocument();
    await press("Créditos");
    expect(button("Créditos")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("?view=credits")).toBeInTheDocument();
    expect(screen.getByText("Nadie te debe facturas")).toBeInTheDocument();
  });

  it("keeps the orders without an invoice apart, and only while there are any", async () => {
    await open("/quote");
    await press("Sin factura");
    expect(screen.getByText("Café Aurora")).toBeInTheDocument();
    withInvoices(invoice);
    await press("Órdenes");
    expect(screen.queryByRole("button", { name: "Sin factura" })).not.toBeInTheDocument();
  });

  it("does not offer to create orders", async () => {
    await open();
    expect(screen.queryByRole("button", { name: /nueva orden|crear/i })).not.toBeInTheDocument();
  });

  it("filters with its categories, and says it when there is nothing left to do", async () => {
    show({}, { id: "otra", client_name: "Hotel Marea", ...PAID });
    await open();
    await press(/^Por pasar/);
    expect(screen.queryByText("Café Aurora")).not.toBeInTheDocument();
    expect(screen.getByText("Hotel Marea")).toBeInTheDocument();
    await press(/^Con pago parcial/);
    expect(screen.getByText("Ninguna orden debe el resto")).toBeInTheDocument();
  });

  it("never shows a zero while it does not know", async () => {
    mocks.list = { ...mocks.list, orders: [], loaded: false, isReady: false, loading: true };
    await open();
    expect(button(/^Por pasar/)).not.toHaveTextContent(/\d/);
  });

  it("offers to try again when the orders could not be read", async () => {
    mocks.list = { ...mocks.list, orders: [], loaded: false, isReady: false, error: new Error("sin red") };
    await open();
    await press("Reintentar");
    expect(mocks.list.refresh).toHaveBeenCalledOnce();
  });

  it("marks what is new and what Administración changed", async () => {
    mocks.reviews = { [ORDER_ID]: { reviews: [] } };
    await open();
    expect(screen.getByText("Cambió Administración")).toBeInTheDocument();
    withInvoices(invoice);
    await press("Órdenes");
    expect(screen.getByText("Orden nueva")).toBeInTheDocument();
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

describe("orders without an invoice", () => {
  const path = `/quote?orderId=${ORDER_ID}`;

  it("passes a paid one to Producción without charging it again", async () => {
    show(PAID);
    await open();
    await press("Terminar de pasar");
    expect(mocks.invoiceService.passConfirmedOrder).toHaveBeenCalledExactlyOnceWith(mocks.list.orders[0]);
    expect(mocks.service.completePayment).not.toHaveBeenCalled();
    expect(screen.getByText("La orden pasó a Producción")).toBeInTheDocument();
    expect(mocks.credits.refresh).toHaveBeenCalled();
  });

  it("reads the order again if it had changed", async () => {
    show(PAID);
    mocks.invoiceService.passConfirmedOrder.mockResolvedValue(stale);
    await open();
    await press("Terminar de pasar");
    expect(mocks.list.refreshOrder).toHaveBeenCalledWith(ORDER_ID);
    expect(screen.queryByText("La orden pasó a Producción")).not.toBeInTheDocument();
  });

  it("settles the rest in its page", async () => {
    show(PARTIAL);
    await open();
    await press("Completar pago");
    fireEvent.click(button("Pagado"));
    await press("Guardar pago");
    expect(mocks.service.completePayment).toHaveBeenCalledExactlyOnceWith(mocks.list.orders[0], "pagado");
    expect(screen.getByText("Pago guardado")).toBeInTheDocument();
    expect(page()).toBeInTheDocument();
  });

  it("chooses a registered client over the payment, without losing what was chosen", async () => {
    show({ ...PARTIAL, client_id: null });
    mocks.list.patchOrder.mockImplementation((_id, patch) => show({ ...PARTIAL, ...patch }));
    await open(path);
    fireEvent.click(button("Crédito"));
    await press("Elegir cliente");
    expect(screen.queryByRole("button", { name: /cliente nuevo/i })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Hotel Marea/ }));
    await press("Guardar cliente");
    expect(mocks.service.linkOrderClient).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: ORDER_ID }), expect.objectContaining({ id: "c2" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(button("Crédito")).toHaveAttribute("aria-pressed", "true");
    expect(button("Guardar pago")).toBeEnabled();
  });

  it("archives an order and takes it out at once", async () => {
    show({ ...PAID, status: "in_Delivered", ...AUTHORIZED });
    await open();
    await fromMenu("Archivar orden");
    await act(async () => { fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: /^Archivar/ })); });
    expect(mocks.archive).toHaveBeenCalledWith(expect.objectContaining({ id: ORDER_ID }), "quote");
    expect(mocks.list.patchOrder).toHaveBeenCalledWith(ORDER_ID, { is_archived_quote: true });
  });

  it("copies the link of the client", async () => {
    await open();
    await press(/^(Copiar|Enlace)/);
    expect(mocks.copyText).toHaveBeenCalledWith(expect.stringContaining("token"));
    expect(screen.getByText("Enlace de seguimiento copiado")).toBeInTheDocument();
  });

  it("opens the order of the address, once, and marks it as seen", async () => {
    await open(path);
    expect(page()).toBeInTheDocument();
    expect(mocks.acknowledge).toHaveBeenCalledExactlyOnceWith(ORDER_ID);
    expect(mocks.list.refreshOrder).toHaveBeenCalledExactlyOnceWith(ORDER_ID);
  });

  it("shows only what Control de caja needs: payment, voucher, work and client", async () => {
    await open(path);
    expect(screen.getAllByRole("region").map((item) => item.getAttribute("aria-label") || document.getElementById(item.getAttribute("aria-labelledby"))?.textContent)).toEqual(expect.arrayContaining(["Cobro", "Voucher", "Trabajo", "Cliente"]));
    expect(screen.queryByText("Archivos")).not.toBeInTheDocument();
    expect(screen.queryByText("Historial")).not.toBeInTheDocument();
    expect(screen.getByText("Letrero para la entrada")).toBeInTheDocument();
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

describe("orders with their invoice", () => {
  it("opens the invoice from the address of its order", async () => {
    withInvoices(invoice);
    await open(`/quote?orderId=${ORDER_ID}`);
    expect(button("Confirmar y pasar a Producción")).toBeInTheDocument();
    expect(page()).not.toBeInTheDocument();
  });

  it("confirms the payment and says that the order went on", async () => {
    withInvoices(invoice);
    mocks.invoiceService.collectInvoice.mockResolvedValue({ data: { ...invoice, status: "paid" }, error: null });
    await open("/quote?invoice=f1");
    expect(button("Confirmar y pasar a Producción")).toBeDisabled();
    fireEvent.change(screen.getByRole("textbox", { name: /Código/ }), { target: { value: "B-1" } });
    fireEvent.click(button("Efectivo"));
    await press("Confirmar y pasar a Producción");
    expect(mocks.invoiceService.collectInvoice).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: "f1" }), expect.objectContaining({ mode: "full", code: "B-1", method: "cash" }));
    expect(screen.getByText("Pago confirmado")).toBeInTheDocument();
  });
});

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  service: Object.fromEntries(["cancelDesignerOrder", "passOrder"].map((name) => [name, vi.fn()])),
  invoiceService: Object.fromEntries(["takeBackInvoice", "passConfirmedOrder"].map((name) => [name, vi.fn()])),
  list: {},
  user: {},
  acknowledge: vi.fn(),
  signOut: vi.fn(),
  handoffs: {},
  copyText: vi.fn(),
  deliverOrder: vi.fn(),
  bell: null,
  playAlarm: vi.fn(),
}));
vi.mock("../../supabaseClient", () => ({ supabase: { supabaseUrl: "https://proyecto.example" } }));
vi.mock("../services/designerOrdersService", () => mocks.service);
vi.mock("../services/invoicesService", async (original) => ({ ...await original(), ...mocks.invoiceService }));
vi.mock("../services/deliveryService", () => ({ deliverOrder: mocks.deliverOrder }));
vi.mock("../services/profilesService", () => ({ getProfileName: async () => ({ data: { name: "Laura Núñez" }, error: null }) }));
vi.mock("../hooks/useAuth", () => ({ useAuth: () => ({ user: mocks.user, signOut: mocks.signOut }) }));
vi.mock("../hooks/useDesignerOrders", () => ({ useDesignerOrders: () => mocks.list }));
vi.mock("../hooks/useOrderInvoices", () => ({ useOrderInvoices: () => mocks.invoices }));
vi.mock("../components/invoices/OrderInvoice", () => ({ default: ({ order, canWrite, onBack }) => <button type="button" onClick={onBack}>{`factura de ${order.client_name} ${canWrite}`}</button> }));
vi.mock("../hooks/useClients", () => ({ useClients: () => ({ clients: [], clientsLoading: false, addClient: vi.fn(), search: vi.fn() }) }));
vi.mock("../hooks/useNewOrderAssignments", () => ({ default: () => ({ pendingByOrder: { [mocks.newOrderId]: {} }, acknowledgeOrder: mocks.acknowledge }) }));
vi.mock("../hooks/useNotifications", () => ({ default: () => ({ notifications: [], toasts: [], unreadCount: 0, refresh: vi.fn() }) }));
vi.mock("../hooks/useOrderEventReviews", () => ({ default: () => ({ pendingByOrder: {}, acknowledgeOrder: vi.fn(), acknowledgeError: "" }) }));
vi.mock("../hooks/useOrderReturnHandoffs", () => ({ default: () => ({ incomingByOrder: mocks.handoffs, historyByOrder: {}, refresh: vi.fn() }) }));
vi.mock("../components/NotificationCenter", () => ({ default: ({ orders, onOpenOrder }) => <button type="button" onClick={() => onOpenOrder(orders[0])}>campana</button> }));
vi.mock("../components/designer/DesignerOrderPage", () => ({
  default: ({ order, startAt, onAction, onBack }) => (
    <section aria-label="detalle">
      {order.client_name} {startAt}
      <button type="button" onClick={() => onAction({ key: "pass" }, order)}>Pasar desde el detalle</button>
      <button type="button" onClick={onBack}>Órdenes</button>
    </section>
  ),
}));
vi.mock("../components/designer/DesignerOrderWindow", () => ({
  default: ({ order, initialWork, onSaved }) => <button type="button" title={initialWork} onClick={() => onSaved(order || mocks.list.orders[0])}>{order ? "guardar edición" : "guardar nueva"}</button>,
}));
vi.mock("../components/designer/PassOrderWindow", () => ({ default: ({ onConfirm }) => <button type="button" onClick={() => onConfirm({ id: "luis", name: "Luis Mota" }, "Urge")}>confirmar a Luis</button> }));
vi.mock("../hooks/useExpressOrders", () => ({ useExpressOrders: () => mocks.express }));
vi.mock("../components/express/ExpressWindow", () => ({
  default: ({ onCreate, onFull }) => (
    <>
      <button type="button" onClick={() => onCreate("o2", "borrador")}>enviar express</button>
      <button type="button" onClick={() => onFull({ client: { id: "c1" }, products: [{ description: "Logo", quantity: "2" }] })}>orden normal</button>
    </>
  ),
}));
vi.mock("../components/express/ExpressFilesWindow", () => ({ default: ({ missing, onSave }) => <button type="button" onClick={() => onSave(missing)}>guardar archivos</button> }));
vi.mock("../utils/notificationSound", () => ({ ALARM_EVERY_MS: 30_000, playAlarmSound: mocks.playAlarm }));
vi.mock("../utils/copyText", () => ({ copyText: mocks.copyText }));

import PageDesigner from "../pages/page-designer";
import { ME, ORDER_ID, makeDesignerOrder } from "../test-utils/designer-orders";

const order = makeDesignerOrder();
const button = (name) => screen.getByRole("button", { name });
const press = (name) => act(async () => { fireEvent.click(button(name)); });
const fromMenu = async (name) => {
  fireEvent.click(button(/^Más acciones de la orden/));
  await act(async () => { fireEvent.click(screen.getByRole("menuitem", { name })); });
};
const Address = () => <output>{useLocation().search}</output>;
const open = (path = "/designer") => act(async () => { render(<MemoryRouter initialEntries={[path]}><PageDesigner /><Address /></MemoryRouter>); });

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  [...Object.values(mocks.service), ...Object.values(mocks.invoiceService)].forEach((step) => step.mockResolvedValue({ data: {}, error: null }));
  mocks.user = { id: ME, email: "sofia@example.com" };
  mocks.newOrderId = ORDER_ID;
  mocks.handoffs = {};
  mocks.express = { uploads: {}, create: vi.fn(async () => ({})), upload: vi.fn() };
  mocks.invoices = { loaded: true, byOrder: {}, refresh: vi.fn() };
  mocks.list = {
    orders: [order], isReady: true, loading: false, error: null, edited: {},
    refresh: vi.fn(async () => true), refreshOrder: vi.fn(async () => null), patchOrder: vi.fn(), markSeen: vi.fn(),
  };
});

describe("page of Diseño", () => {
  it("opens the order of the address once, and marks it as seen", async () => {
    await open(`/designer?orderId=${ORDER_ID}&vista=1`);
    expect(screen.getByRole("region", { name: "detalle" })).toHaveTextContent("Café Aurora");
    expect(screen.getByText(`?orderId=${ORDER_ID}&vista=1`)).toBeInTheDocument();
    expect(mocks.list.markSeen).toHaveBeenCalledExactlyOnceWith(ORDER_ID);
    expect(mocks.acknowledge).toHaveBeenCalledWith(ORDER_ID);
  });

  it("says that it cannot open an order that is not in their list", async () => {
    await open("/designer?orderId=de-otra-persona");
    expect(screen.queryByRole("region", { name: "detalle" })).not.toBeInTheDocument();
    expect(screen.getByText(/No se pudo abrir la orden/)).toBeInTheDocument();
  });

  it("shows that the order is on its way while the list loads", async () => {
    mocks.list = { ...mocks.list, orders: [], isReady: false, loading: true };
    await open(`/designer?orderId=${ORDER_ID}`);
    expect(screen.getByRole("status", { name: "Cargando la orden" })).toBeInTheDocument();
  });

  it("leaves the list as it was, with what was searched, under the order", async () => {
    await open();
    const search = screen.getByRole("searchbox");
    fireEvent.change(search, { target: { value: "aurora" } });
    await press("campana");
    expect(search.closest(".ob-page")).toHaveAttribute("inert");
    expect(screen.getAllByRole("button", { name: "campana" })).toHaveLength(1);
    await press("Órdenes");
    expect(screen.queryByRole("region", { name: "detalle" })).not.toBeInTheDocument();
    expect(screen.getByRole("searchbox")).toBe(search);
    expect(search).toHaveValue("aurora");
    expect(search.closest(".ob-page")).not.toHaveAttribute("inert");
  });

  it("opens an order from the bell", async () => {
    await open();
    await press("campana");
    expect(screen.getByRole("region", { name: "detalle" })).toBeInTheDocument();
  });

  it("marks and rings what Producción sent back until it is answered, although its notice is closed", async () => {
    const returned = makeDesignerOrder({ status: "in_Production" });
    returned.order_production_files[0].problem = "La medida está mal";
    const other = makeDesignerOrder({ id: "otra", client_name: "Otro cliente" });
    mocks.list.orders = [other, returned];
    await open();
    const isMarked = () => Boolean(screen.getByText("Producción devolvió un archivo").closest(".ob-card, .ob-row")?.textContent.includes("Café Aurora"));
    expect(isMarked()).toBe(true);
    // It goes before the others.
    expect([...document.querySelectorAll("[data-item-id]")].map((item) => item.dataset.itemId)).toEqual([returned.id, "otra"]);
    expect(mocks.playAlarm).toHaveBeenCalledTimes(1);
    const bar = within(screen.getByRole("alert"));
    expect(bar.getByText("Producción te devolvió un archivo")).toBeInTheDocument();
    expect(bar.getByText(/La medida está mal/)).toBeInTheDocument();
    await press("Cerrar el aviso");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(isMarked()).toBe(true);
    await press("Corregir archivo");
    expect(screen.getByRole("region", { name: "detalle" })).toHaveTextContent("files");
    // Back in the list without an answer, it rings again.
    await press("Órdenes");
    expect(mocks.playAlarm).toHaveBeenCalledTimes(2);
  });

  it("shows the notice again when another file comes back, and not in the order that says it by itself", async () => {
    const returned = makeDesignerOrder({ status: "in_Production" });
    Object.assign(returned.order_production_files[0], { problem: "No abre", problem_at: "2026-12-27T12:00:00Z" });
    mocks.list.orders = [returned];
    await open();
    await press("Cerrar el aviso");
    Object.assign(returned.order_production_files[0], { problem: "Sigue sin abrir", problem_at: "2026-12-27T13:00:00Z" });
    mocks.list.orders = [{ ...returned }];
    cleanup();
    await open();
    expect(within(screen.getByRole("alert")).getByText(/Sigue sin abrir/)).toBeInTheDocument();
    await press("Ver y corregir");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it.each([
    [{ id: ME, user_metadata: { display_name: "Sofía Lara" } }, "Sofía Lara"],
    [{ id: ME, email: "sofia@example.com" }, "sofia"],
  ])("names whoever is working", async (user, name) => {
    mocks.user = user;
    await open();
    expect(within(screen.getByRole("banner")).getByText(new RegExp(name))).toBeInTheDocument();
  });

  it("brings back what Control de caja has not confirmed, with the invoice that was read", async () => {
    const invoice = { id: "f1", order_id: ORDER_ID, code: "F-1", status: "sent", owner_id: ME, client_location: "shop", payments: [], items: [] };
    mocks.list.orders = [makeDesignerOrder({ status: "in_Quote" })];
    mocks.invoices.byOrder = { [ORDER_ID]: invoice };
    await open();
    await fromMenu("Traer de vuelta");
    expect(mocks.invoiceService.takeBackInvoice).toHaveBeenCalledExactlyOnceWith(invoice);
    expect(mocks.list.patchOrder).toHaveBeenCalledWith(ORDER_ID, { status: "in_Design" });
    expect(screen.getByText("La orden volvió a Diseño")).toBeInTheDocument();
    expect(mocks.invoices.refresh).toHaveBeenCalled();
  });

  it("finishes passing to Producción what was already paid", async () => {
    const paid = makeDesignerOrder({ status: "in_Quote", payment_status: "pagado", production_authorized_at: "2026-12-24", production_authorized_by: "caja" });
    mocks.list.orders = [paid];
    await open();
    await press("Terminar de pasar");
    expect(mocks.invoiceService.passConfirmedOrder).toHaveBeenCalledExactlyOnceWith(paid);
    expect(screen.getByText("Ya está en Producción")).toBeInTheDocument();
  });

  it("keeps the window, over the new version, when the step fails", async () => {
    const fresh = { ...order, updated_at: "nueva" };
    mocks.service.cancelDesignerOrder.mockResolvedValueOnce({ data: null, error: { message: "ORDER_STALE" } });
    mocks.list.refreshOrder.mockResolvedValue(fresh);
    await open();
    await fromMenu("Cancelar orden");
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "El cliente ya no la quiere" } });
    await press("Sí, cancelar");
    expect(screen.getByText(/Alguien cambió esta orden/)).toBeInTheDocument();
    expect(screen.getByRole("textbox")).toHaveValue("El cliente ya no la quiere");
    await press("Sí, cancelar");
    expect(mocks.service.cancelDesignerOrder).toHaveBeenLastCalledWith(fresh, "El cliente ya no la quiere");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("gives the order to another designer and goes back to the list", async () => {
    await open(`/designer?orderId=${ORDER_ID}`);
    await press("Pasar desde el detalle");
    await press("confirmar a Luis");
    expect(mocks.service.passOrder).toHaveBeenCalledExactlyOnceWith(order, "luis", "Urge");
    expect(screen.getByText("Ahora la lleva Luis Mota")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "detalle" })).not.toBeInTheDocument();
  });

  it("hands over the order it designed, in its own name, once it is in Entrega", async () => {
    mocks.list.orders = [makeDesignerOrder({ status: "in_Completed", payment_status: "pagado" })];
    mocks.deliverOrder.mockResolvedValue({ data: {}, error: null });
    await open();
    await press("Entregar");
    expect(screen.queryByText("¿Quién la entrega?")).not.toBeInTheDocument();
    await press("Confirmar entrega");
    expect(mocks.deliverOrder).toHaveBeenCalledWith(expect.objectContaining({ id: ORDER_ID }), { receiver: "", comment: "", executor: "" });
    expect(screen.getByText("Orden entregada. Entrega ya recibió el aviso.")).toBeInTheDocument();
  });

  it("offers to upload the files of an order that was just created", async () => {
    await open();
    await press("Nueva orden");
    await press("guardar nueva");
    expect(screen.getByText("Orden creada")).toBeInTheDocument();
    await press("Subir archivos");
    expect(screen.getByRole("region", { name: "detalle" })).toHaveTextContent("files");
  });

  it("makes an express invoice, and closes its window once it is made", async () => {
    mocks.express.create.mockResolvedValueOnce({ problem: "Sin conexión" });
    await open();
    await press("Factura express");
    await press("enviar express");
    expect(button("enviar express")).toBeInTheDocument();
    await press("enviar express");
    expect(mocks.express.create).toHaveBeenLastCalledWith("o2", "borrador");
    expect(screen.queryByRole("button", { name: "enviar express" })).not.toBeInTheDocument();
    await press("Factura express");
    await press("orden normal");
    expect(button("guardar nueva")).toHaveAttribute("title", "2 x Logo");
  });

  it("uploads the file that an express order waits for", async () => {
    const express = [{ name: "Logo", area: "digital", type: null, person: "ana", file: null }];
    mocks.list = { ...mocks.list, orders: [makeDesignerOrder({ status: "in_Quote", express }, [])] };
    mocks.invoices = { ...mocks.invoices, byOrder: { [ORDER_ID]: { id: "f1", order_id: ORDER_ID, code: "F-1", status: "sent", owner_id: ME, client_location: "shop", payments: [], items: [] } } };
    await open();
    await press("Subir archivo");
    await press("guardar archivos");
    expect(mocks.express.upload).toHaveBeenCalledWith(ORDER_ID, [expect.objectContaining({ position: 0, name: "Logo" })]);
  });

  it("copies the link of the order, and says if it could not", async () => {
    mocks.copyText.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    await open();
    await fromMenu("Copiar enlace");
    expect(screen.getByText("Enlace de seguimiento copiado")).toBeInTheDocument();
    await fromMenu("Copiar enlace");
    expect(screen.getByText(/No se pudo copiar el enlace/)).toBeInTheDocument();
  });

  it("says when the list could not be brought up to date", async () => {
    mocks.list.refresh.mockResolvedValue(false);
    await open();
    await press(/Recargar|Actualizar/);
    expect(screen.getByText(/Revisa tu conexión/)).toBeInTheDocument();
  });

  it("opens the invoice from the list and from its address, and forgets an address that leads nowhere", async () => {
    await open();
    await press("Crear factura");
    expect(screen.getByText(`?invoice=${ORDER_ID}`)).toBeInTheDocument();
    await press("factura de Café Aurora true");
    expect(button("Crear factura")).toBeEnabled();
    cleanup();

    await open("/designer?invoice=de-otra-persona&vista=1");
    expect(screen.queryByRole("button", { name: /factura de/ })).not.toBeInTheDocument();
    expect(screen.getByText("?vista=1")).toBeInTheDocument();
  });
});

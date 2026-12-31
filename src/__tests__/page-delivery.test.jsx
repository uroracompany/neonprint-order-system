import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), list: {}, newOrders: {}, acknowledgeOrder: vi.fn() }));
vi.mock("../../supabaseClient", () => ({ supabase: { rpc: mocks.rpc } }));
vi.mock("../hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "yo" }, profile: { name: "Eladio Díaz", role: "delivery" }, signOut: vi.fn() }) }));
vi.mock("../hooks/useDeliveryOrders", () => ({ useDeliveryOrders: () => mocks.list }));
vi.mock("../hooks/useNewOrderAssignments", () => ({ default: () => ({ pendingByOrder: mocks.newOrders, acknowledgeOrder: mocks.acknowledgeOrder }) }));
vi.mock("../hooks/useNotifications", () => ({ default: () => ({ notifications: [], toasts: [], unreadCount: 0, refresh: vi.fn() }) }));
vi.mock("../hooks/useOrderEventReviews", () => ({ default: () => ({ pendingByOrder: {}, acknowledgeOrder: vi.fn(), acknowledgeError: "" }) }));
vi.mock("../hooks/useProductionThumbnails", () => ({ useProductionThumbnails: () => ({ get: () => null, add: () => {}, ready: false }) }));
vi.mock("../hooks/useSecureFileUrl", () => ({ useSecureFileUrl: () => ({ url: "", loading: false, error: null }), prefetchSecureImage: vi.fn() }));
vi.mock("../components/NotificationCenter", () => ({ default: () => null }));

import PageDelivery from "../pages/page-delivery";
import { NOW, ORDER_ID, makeDeliveryOrder, makeDelivered } from "../test-utils/delivery-orders";
import { makeWorkFile } from "../test-utils/production-work";

const button = (name, where = screen) => where.getByRole("button", { name });
const press = (name, where) => act(async () => { fireEvent.click(button(name, where)); });
const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const open = (path = "/delivery") => act(async () => { render(<MemoryRouter initialEntries={[path]}><PageDelivery /></MemoryRouter>); });
const openOrder = () => open(`/delivery?orderId=${ORDER_ID}`);
const card = () => document.querySelector(".dl-card");
const chooseCards = () => localStorage.setItem("neonprint:list-view:delivery-orders:yo", "cards");
const VERSION = { p_order_id: ORDER_ID, p_expected_updated_at: "v1" };

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  vi.clearAllMocks();
  localStorage.clear();
  mocks.rpc.mockResolvedValue({ data: null, error: null });
  mocks.newOrders = {};
  mocks.list = {
    orders: [makeDeliveryOrder()], isReady: true, loading: false, error: null, names: { carla: "Carla Ruiz", monica: "Mónica Pérez", yo: "Eladio Díaz" },
    corrections: {}, corrected: {}, debts: {}, forgetCorrected: vi.fn(), refresh: vi.fn(async () => true), refreshOrder: vi.fn(async () => null), patchOrder: vi.fn(),
  };
});
afterEach(() => vi.useRealTimers());

describe("handing an order over", () => {
  it("needs nothing else when it is the client and oneself", async () => {
    await open();
    await press("Entregar");
    await press("Confirmar entrega");
    expect(mocks.rpc).toHaveBeenCalledWith("deliver_order", { ...VERSION, p_receiver_name: null, p_comment: null, p_other_executor_name: null });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText("Orden entregada")).toBeInTheDocument();
  });

  it("asks for the name of whoever took it and of whoever received it", async () => {
    await open();
    await press("Entregar");
    const others = screen.getAllByRole("button", { name: "Otra persona" });
    others.forEach((other) => fireEvent.click(other));
    expect(button("Confirmar entrega")).toBeDisabled();
    type("Nombre de quien la lleva", " Pedro ");
    type("Nombre de quien la recibe", "La hermana");
    type("Comentario (opcional)", "En su casa");
    await press("Confirmar entrega");
    expect(mocks.rpc).toHaveBeenCalledWith("deliver_order", { ...VERSION, p_receiver_name: "La hermana", p_comment: "En su casa", p_other_executor_name: "Pedro" });
  });

  it("keeps what was written when it could not be saved, and reads the order again if it changed", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "ORDER_STALE" } });
    await open();
    await press("Entregar");
    type("Comentario (opcional)", "En el local");
    await press("Confirmar entrega");
    expect(screen.getByLabelText("Comentario (opcional)")).toHaveValue("En el local");
    expect(mocks.list.refreshOrder).toHaveBeenCalledWith(ORDER_ID);
  });

  it("shows it delivered at once, and closes the window if another one did it first", async () => {
    mocks.rpc.mockResolvedValue({ data: { id: ORDER_ID, updated_at: "v2", delivered_at: "2026-12-26T16:00:00Z" }, error: null });
    await open();
    await press("Entregar");
    await press("Confirmar entrega");
    expect(mocks.list.patchOrder).toHaveBeenCalledWith(ORDER_ID, { status: "in_Delivered", updated_at: "v2", delivered_at: "2026-12-26T16:00:00Z" });

    mocks.rpc.mockResolvedValue({ data: null, error: { message: "ORDER_STALE" } });
    mocks.list.refreshOrder.mockResolvedValue(makeDelivered());
    await press("Entregar");
    await press("Confirmar entrega");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("is off while something is owed", async () => {
    mocks.list.orders = [makeDeliveryOrder({ payment_status: "parcial" })];
    chooseCards();
    await open();
    await press(/Falta el pago/);
    expect(button("Falta el pago", within(card()))).toBeDisabled();
  });
});

describe("the one that somebody else handed over", () => {
  it("says who in the table, with Enterado beside it", async () => {
    mocks.list.orders = [makeDelivered()];
    await open();
    expect(screen.getByText("Ya la entregó Mónica Pérez, de Diseño")).toBeInTheDocument();
    await press(/^Marcar que te enteraste/);
    expect(mocks.rpc).toHaveBeenCalledWith("acknowledge_order_handover", { p_order_id: ORDER_ID });
  });

  it("is a dark card with who and to whom, until Enterado", async () => {
    chooseCards();
    mocks.list.orders = [makeDelivered({}, { receiver_type: "other_person", receiver_name: "La hermana" })];
    await open();
    expect(card()).toHaveClass("is-handed");
    expect(within(card()).getByText("Ya la entregó Mónica Pérez, de Diseño")).toBeInTheDocument();
    expect(within(card()).getByText(/La recibió: La hermana/)).toBeInTheDocument();
    await press("Enterado");
    expect(mocks.rpc).toHaveBeenCalledWith("acknowledge_order_handover", { p_order_id: ORDER_ID });
  });
});

describe("what comes back", () => {
  it("sends to Producción only the works that were chosen, with the same reason", async () => {
    mocks.list.orders = [makeDeliveryOrder({}, [makeWorkFile("Logo"), makeWorkFile("Gorra")])];
    await openOrder();
    await press("Devolver a Producción");
    await press("Mal cortado");
    expect(button("Devolver")).toBeDisabled();
    await press(/^Gorra/, within(screen.getByRole("group", { name: "¿Qué trabajo hay que repetir?" })));
    await press("Devolver");
    expect(mocks.rpc).toHaveBeenCalledWith("delivery_return_completed_files_to_production", { ...VERSION, p_items: [{ file_id: "Gorra", correction_note: "Mal cortado" }] });
    // It is not here any more.
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Voucher" })).not.toBeInTheDocument());
  });

  it("is green and says that it was corrected, until it is opened", async () => {
    chooseCards();
    mocks.list.corrected = { [ORDER_ID]: { order_id: ORDER_ID, returned_at: "2026-12-26T15:00:00Z" } };
    await open();
    expect(within(card()).getByText("Corregida")).toBeInTheDocument();
    fireEvent.click(card().querySelector(".ob-card__open"));
    await waitFor(() => expect(mocks.list.forgetCorrected).toHaveBeenCalled());
    expect(mocks.rpc).toHaveBeenCalledWith("acknowledge_delivery_rework_return", { p_order_id: ORDER_ID });
  });

  it("undoes a delivery only after asking", async () => {
    mocks.list.orders = [makeDelivered({}, { confirmed_by: "yo", executor_type: "assigned_delivery", executor_name: "Eladio Díaz" })];
    await openOrder();
    await press("Deshacer la entrega");
    expect(mocks.rpc).not.toHaveBeenCalled();
    await press("Deshacer la entrega", within(screen.getByRole("dialog")));
    expect(mocks.rpc).toHaveBeenCalledWith("delivery_revert_order_to_completed", VERSION);
  });
});

it("stops being new when it is opened", async () => {
  mocks.newOrders = { [ORDER_ID]: { assigned_at: "2026-12-26T15:00:00Z" } };
  await openOrder();
  expect(mocks.acknowledgeOrder).toHaveBeenCalledWith(ORDER_ID);
  expect(screen.getByRole("heading", { name: "Voucher" })).toBeInTheDocument();
  expect(screen.getByText("Carla Ruiz")).toBeInTheDocument();
});

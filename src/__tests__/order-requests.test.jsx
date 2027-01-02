import { act, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), uploadReceipt: vi.fn(), requests: [] }));
vi.mock("../../supabaseClient", () => ({ supabase: { rpc: mocks.rpc } }));
vi.mock("../services/invoicesService", () => ({ uploadReceipt: mocks.uploadReceipt }));
vi.mock("../utils/imageValidation", () => ({ validateImage: async (file) => (file.name.endsWith(".txt") ? { isValid: false, error: "Elige una imagen." } : { isValid: true }) }));
vi.mock("../components/orders/OrderFileThumbnail", () => ({ default: ({ name }) => <img alt={name} /> }));

import OrderRequestsCard from "../components/requests/OrderRequestsCard";
import NewOrderWindow from "../components/orders/NewOrderWindow";
import { useOrderPriority } from "../hooks/useOrderPriority";

const order = { id: "9f3a21b0-1111-4111-8111-111111111111", client_name: "Hotel Marea", status: "in_Design", designer_id: "d1" };
const make = (id, body, changes = {}) => ({ id, body, created_at: "2026-12-27T14:00:00Z", author_name: "Marta Ruiz", can_remove: true, files: [], ...changes });
const photo = (name = "whatsapp.jpg") => new File(["x"], name, { type: "image/jpeg" });
const button = (name) => screen.getByRole("button", { name });
const called = (name) => mocks.rpc.mock.calls.filter(([command]) => command === name).map(([, params]) => params);

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requests = [];
  mocks.uploadReceipt.mockResolvedValue({ receipt: { fileId: "file-1" } });
  mocks.rpc.mockImplementation(async (name) => ({ data: name === "list_order_requests" ? mocks.requests : name.includes("create") ? order : null, error: null }));
  URL.createObjectURL ||= () => "blob:x";
  URL.revokeObjectURL ||= () => {};
});

describe("what the client asked for", () => {
  it("is not in the page of whoever only reads it while there is nothing", async () => {
    const { container } = render(<OrderRequestsCard order={order} hideEmpty />);
    await waitFor(() => expect(called("list_order_requests")).toHaveLength(1));
    expect(container).toBeEmptyDOMElement();
  });

  it("shows each thing with its author and its photos, and lets nobody write who does not attend the client", async () => {
    mocks.requests = [make("r2", "Ahora de 4 x 6", { can_remove: false }), make("r1", "Banner de 3 x 5", { can_remove: false, files: [{ id: "f1", name: "foto.jpg", reference: "supabase://payment-invoice/orders/x/foto.jpg" }] })];
    render(<OrderRequestsCard order={order} hideEmpty />);
    const items = await screen.findAllByRole("listitem");
    expect(items.map((item) => within(item).getByText(/de \d x \d/).textContent)).toEqual(["Ahora de 4 x 6", "Banner de 3 x 5"]);
    expect(items[0]).toHaveTextContent("Marta Ruiz");
    expect(screen.queryByRole("button", { name: /Agregar|Escribir|Quitar/ })).not.toBeInTheDocument();
    fireEvent.click(button("Ver la foto en grande"));
    expect(within(screen.getByRole("dialog")).getByAltText("foto.jpg")).toBeInTheDocument();
  });

  it("keeps the old ones behind a button", async () => {
    mocks.requests = [1, 2, 3, 4, 5].map((number) => make(`r${number}`, `Pedido ${number}`));
    render(<OrderRequestsCard order={order} canWrite />);
    expect(await screen.findAllByRole("listitem")).toHaveLength(3);
    fireEvent.click(button("Ver los 5"));
    expect(screen.getAllByRole("listitem")).toHaveLength(5);
  });

  it("adds a change with its photo, pasted while writing, and only sends again what failed", async () => {
    render(<OrderRequestsCard order={order} canWrite />);
    fireEvent.click(button("Escribir"));
    expect(button("Guardar")).toBeDisabled();
    const field = screen.getByLabelText("¿Qué pidió?");
    fireEvent.change(field, { target: { value: "De 4 x 6 pies" } });
    fireEvent.paste(field, { clipboardData: { files: [photo("uno.jpg"), photo("dos.jpg"), photo("nota.txt")] } });
    expect(await screen.findByText("Elige una imagen.")).toBeInTheDocument();
    expect(button("Quitar dos.jpg")).toBeInTheDocument();

    mocks.uploadReceipt.mockResolvedValueOnce({ receipt: { fileId: "file-1" } }).mockResolvedValueOnce({ problem: "Sin conexión." });
    fireEvent.click(button("Guardar"));
    expect(await screen.findByText("Sin conexión.")).toBeInTheDocument();
    expect(called("add_order_request")).toHaveLength(0);

    mocks.uploadReceipt.mockResolvedValue({ receipt: { fileId: "file-2" } });
    fireEvent.click(button("Guardar"));
    await waitFor(() => expect(called("add_order_request")).toEqual([{ p_order_id: order.id, p_body: "De 4 x 6 pies", p_file_ids: ["file-1", "file-2"] }]));
    expect(mocks.uploadReceipt).toHaveBeenCalledTimes(3);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(called("list_order_requests").length).toBeGreaterThan(1);
  });

  it("asks before taking one away", async () => {
    mocks.requests = [make("r1", "Era de otro cliente")];
    render(<OrderRequestsCard order={order} canWrite />);
    fireEvent.click(await screen.findByRole("button", { name: "Quitar" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Quitar" }));
    await waitFor(() => expect(called("remove_order_request")).toEqual([{ p_request_id: "r1" }]));
  });
});

describe("a new order with what the client asked for", () => {
  const setup = () => {
    const onCreated = vi.fn();
    render(<NewOrderWindow userId="s1" initialClient={{ id: "c1", name: "Hotel Marea", phone: "809" }} clients={[]} recentClientIds={[]} onClose={vi.fn()} onCreated={onCreated} />);
    fireEvent.change(screen.getByLabelText(/Lo que pidió el cliente/), { target: { value: "Dos banners" } });
    return onCreated;
  };

  it("saves it right after the order", async () => {
    const onCreated = setup();
    fireEvent.click(button("Crear orden"));
    await waitFor(() => expect(onCreated).toHaveBeenCalledWith(order));
    expect(called("add_order_request")).toEqual([{ p_order_id: order.id, p_body: "Dos banners", p_file_ids: [] }]);
  });

  it("never creates the order twice when it could not be saved", async () => {
    const onCreated = setup();
    mocks.rpc.mockImplementation(async (name) => (name === "add_order_request" ? { data: null, error: { message: "network" } } : { data: order, error: null }));
    fireEvent.click(button("Crear orden"));
    expect(await screen.findByText(/La orden ya está creada/)).toBeInTheDocument();
    expect(onCreated).not.toHaveBeenCalled();
    fireEvent.click(button("Intentar otra vez"));
    await waitFor(() => expect(called("add_order_request")).toHaveLength(2));
    expect(called("create_seller_order_with_file_specifications")).toHaveLength(1);
    await waitFor(() => expect(button("Seguir sin eso")).toBeEnabled());
    fireEvent.click(button("Seguir sin eso"));
    expect(onCreated).toHaveBeenCalledWith(order);
  });
});

describe("the priority of an order that exists", () => {
  it("changes with one press and can be undone", async () => {
    const onSaved = vi.fn();
    const onMessage = vi.fn();
    const { result } = renderHook(() => useOrderPriority({ onSaved, onMessage }));
    await act(() => result.current({ ...order, order_type: "orden normal" }));
    expect(called("set_order_priority")).toEqual([{ p_order_id: order.id, p_urgent: true }]);
    expect(onMessage).toHaveBeenLastCalledWith("La orden de Hotel Marea ahora es 911", "success", expect.objectContaining({ label: "Deshacer" }));
    await act(async () => onMessage.mock.calls[0][2].onClick());
    expect(called("set_order_priority")[1]).toEqual({ p_order_id: order.id, p_urgent: false });
    expect(onSaved).toHaveBeenCalledTimes(2);
  });
});

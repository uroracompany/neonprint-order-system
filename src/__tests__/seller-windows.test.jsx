import { readFileSync } from "node:fs";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  insert: vi.fn(),
  searchClients: vi.fn(),
  openOrderAssetUrl: vi.fn(),
  designers: [],
  semiAdmins: [],
  timeline: [],
}));

vi.mock("../../supabaseClient", () => ({
  supabase: {
    rpc: mocks.rpc,
    from: () => ({ insert: (payload) => ({ select: () => ({ single: () => mocks.insert(payload) }) }) }),
  },
}));
vi.mock("../utils/clients", async (importOriginal) => ({ ...(await importOriginal()), searchClients: mocks.searchClients }));
vi.mock("../utils/fileAccess", async (importOriginal) => ({ ...(await importOriginal()), openOrderAssetUrl: mocks.openOrderAssetUrl }));
vi.mock("../services/profilesService", () => ({
  listActiveDesigners: async () => ({ data: mocks.designers, error: null }),
  listActiveSemiAdmins: async () => ({ data: mocks.semiAdmins, error: null }),
  getProfileName: async () => ({ data: { name: "Laura Núñez" }, error: null }),
}));
vi.mock("../hooks/useOrderParticipation", () => ({
  useOrderParticipation: () => ({ timeline: mocks.timeline, loading: false, error: null }),
}));

import CancelOrderWindow from "../components/seller/CancelOrderWindow";
import ClientWindow from "../components/workbench/orderforms/ClientWindow";
import EditOrderWindow from "../components/seller/EditOrderWindow";
import NewOrderWindow from "../components/seller/NewOrderWindow";
import OrderPanel from "../components/seller/OrderPanel";
import SendToDesignWindow from "../components/seller/SendToDesignWindow";

const seller = { actorId: "seller-1", isSemiAdmin: false };
const semiAdmin = { actorId: "semi-1", isSemiAdmin: true };
const clients = [
  { id: "c1", name: "Café Aurora", phone: "809-555-0112" },
  { id: "c2", name: "Hotel Marea", phone: "809-555-0199" },
];
const order = {
  id: "9f3a21b0-1111-4111-8111-111111111111",
  client_name: "Hotel Marea",
  client_contact: "809-555-0199",
  seller_id: "seller-1",
  created_by: "seller-1",
  status: "Pending",
  payment_status: "Pending_Payment",
  order_design_type: "INTERNAL_DESING",
  tracking_token: "token",
  description: null,
  created_at: "2026-12-24T12:00:00.000Z",
  updated_at: "2026-12-24T12:00:00.000Z",
};
const button = (name) => screen.getByRole("button", { name });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.searchClients.mockResolvedValue([]);
  mocks.rpc.mockResolvedValue({ data: order, error: null });
  mocks.designers = [{ id: "d1", name: "Mónica Pérez" }, { id: "d2", name: "Laura Núñez" }];
  mocks.semiAdmins = [];
  mocks.timeline = [];
});

describe("new order of Sales", () => {
  const setup = (props = {}) => {
    const spies = { onClose: vi.fn(), onCreated: vi.fn(), onClientSaved: vi.fn(), onClientSearch: vi.fn().mockResolvedValue([]) };
    render(<NewOrderWindow userId="seller-1" isSemiAdmin={false} clients={clients} recentClientIds={[]} {...spies} {...props} />);
    return spies;
  };
  const sentOrder = (call = 0) => mocks.rpc.mock.calls[call][1];

  it("asks only for the client first, then creates with the priority and the day chosen", async () => {
    const { onCreated } = setup();
    expect(screen.queryByText("Prioridad")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Crear orden" })).not.toBeInTheDocument();

    fireEvent.click(button(/Café Aurora/));
    expect(button("Normal")).toHaveAttribute("aria-pressed", "true");
    expect(button("Por definir")).toHaveAttribute("aria-pressed", "true");
    const date = screen.getByLabelText("Fecha de entrega");
    fireEvent.click(button("Hoy"));
    expect(date).toHaveValue(date.min);
    fireEvent.click(button("911 · Urgente"));
    fireEvent.click(button("Crear orden"));

    await waitFor(() => expect(onCreated).toHaveBeenCalledWith(order));
    expect(mocks.rpc.mock.calls[0][0]).toBe("create_seller_order_with_file_specifications");
    expect(sentOrder().p_order).toMatchObject({
      id: sentOrder().p_idempotency_key,
      client_id: "c1",
      client_name: "Café Aurora",
      client_contact: "809-555-0112",
      order_type: "orden 911",
      order_design_type: "INTERNAL_DESING",
      invoice_assignment_mode: "cashier",
      description: null,
      delivery_date: date.min,
      status: "Pending",
      seller_id: "seller-1",
    });
  });

  it("sends the Semi-Administrador's order through their own command", async () => {
    setup({ isSemiAdmin: true, initialClient: clients[1] });
    fireEvent.click(button("Crear orden"));
    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith("semi_admin_create_order_with_client", expect.objectContaining({ p_client: null })));
    expect(sentOrder().p_order.delivery_date).toBeNull();
  });

  it("retries with the same id, and with another one when something changed", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "network" } });
    setup({ initialClient: clients[0] });
    const create = async (times) => {
      fireEvent.click(await screen.findByRole("button", { name: "Crear orden" }));
      await waitFor(() => expect(mocks.rpc).toHaveBeenCalledTimes(times));
      await screen.findByRole("alert");
    };
    await create(1);
    await create(2);
    expect(sentOrder(1).p_idempotency_key).toBe(sentOrder(0).p_idempotency_key);
    await waitFor(() => expect(button("911 · Urgente")).toBeEnabled());
    fireEvent.click(button("911 · Urgente"));
    await create(3);
    expect(sentOrder(2).p_idempotency_key).not.toBe(sentOrder(0).p_idempotency_key);
  });

  it("does not accept a day that has passed", () => {
    setup({ initialClient: clients[0] });
    fireEvent.change(screen.getByLabelText("Fecha de entrega"), { target: { value: "2020-01-01" } });
    fireEvent.click(button("Crear orden"));
    expect(screen.getByRole("alert")).toHaveTextContent("ya pasó");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("asks before losing what was filled in, and closes at once when there is nothing", () => {
    const { onClose } = setup();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.click(button(/Café Aurora/));
    fireEvent.click(button("Cerrar"));
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(button("Seguir creando"));
    expect(button("Crear orden")).toBeInTheDocument();
    fireEvent.click(button("Cerrar"));
    fireEvent.click(button("Salir"));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("registers a new client without leaving the window", async () => {
    const saved = { id: "c9", name: "Zapatería Sol", phone: "829-555-0101" };
    mocks.insert.mockResolvedValue({ data: saved, error: null });
    const { onClientSaved } = setup();
    fireEvent.change(screen.getByLabelText("Buscar cliente"), { target: { value: "Zapatería Sol" } });
    fireEvent.click(button("Agregar «Zapatería Sol»"));
    expect(screen.getByLabelText("Nombre")).toHaveValue("Zapatería Sol");
    expect(button("Guardar y usar")).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Teléfono"), { target: { value: "829-555-0101" } });
    fireEvent.click(button("Guardar y usar"));

    expect(await screen.findByText("Prioridad")).toBeInTheDocument();
    expect(onClientSaved).toHaveBeenCalledWith(saved, { reusedExisting: false });
    expect(screen.getByText("Zapatería Sol")).toBeInTheDocument();
  });
});

describe("edit an order of Sales", () => {
  const editable = { ...order, client_id: "c2", delivery_date: "2020-01-15", invoice_assignment_mode: "cashier", invoice_number: "B-1042" };
  const setup = (props = {}) => {
    const spies = { onClose: vi.fn(), onSave: vi.fn().mockResolvedValue(), onClientSaved: vi.fn(), onClientSearch: vi.fn().mockResolvedValue([]) };
    render(<EditOrderWindow order={editable} actor={seller} clients={clients} recentClientIds={[]} {...spies} {...props} />);
    return spies;
  };
  const save = () => button("Guardar cambios");

  it("starts with what the order has and sends only what changed", async () => {
    const { onSave } = setup();
    const date = screen.getByLabelText("Fecha de entrega");
    expect(screen.getByRole("dialog", { name: "Editar orden" })).toHaveTextContent("#9F3A21B0");
    expect(screen.getByText("Hotel Marea")).toBeInTheDocument();
    expect(date).toHaveValue("2020-01-15");
    expect(save()).toBeDisabled();

    fireEvent.click(button("Hoy"));
    fireEvent.click(save());
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(editable, { delivery_date: date.min }));
  });

  it("changes the client, with the current one first in the list", () => {
    const { onSave } = setup();
    fireEvent.click(button("Cambiar"));
    expect(screen.getByLabelText("Buscar cliente")).toHaveFocus();
    expect(screen.queryByText("Entrega")).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Hotel Marea|Café Aurora/ })[0]).toHaveTextContent("Hotel Marea");

    fireEvent.click(button(/Café Aurora/));
    expect(button("Hoy")).toHaveFocus();
    fireEvent.click(save());
    expect(onSave).toHaveBeenCalledWith(editable, { client_id: "c1", client_name: "Café Aurora", client_contact: "809-555-0112" });
  });

  it("does not leave without a day an order that had one, nor move it to a day that has passed", () => {
    const { onSave } = setup();
    expect(screen.queryByRole("button", { name: "Por definir" })).not.toBeInTheDocument();
    for (const [value, reason] of [["", "ya tiene fecha"], ["2020-02-01", "ya pasó"]]) {
      fireEvent.change(screen.getByLabelText("Fecha de entrega"), { target: { value } });
      fireEvent.click(save());
      expect(screen.getByRole("alert")).toHaveTextContent(reason);
    }
    expect(onSave).not.toHaveBeenCalled();
  });

  it("shows the invoice only to who may write it", async () => {
    setup();
    expect(screen.queryByLabelText("Factura")).not.toBeInTheDocument();
    const own = { ...editable, invoice_assignment_mode: "seller" };
    const { onSave } = setup({ order: own });
    fireEvent.change(screen.getByLabelText("Factura"), { target: { value: " B-2000 " } });
    fireEvent.click(screen.getAllByRole("button", { name: "Guardar cambios" })[1]);
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(own, { invoice_number: "B-2000" }));
  });

  it("does not let a Semi-Administrador change the client of someone else's order", () => {
    setup({ actor: semiAdmin });
    expect(screen.queryByRole("button", { name: "Cambiar" })).not.toBeInTheDocument();
    expect(screen.getByText("Solo quien creó la orden puede cambiar el cliente.")).toBeInTheDocument();
  });

  it("stays open with the reason when it cannot save, and asks before losing the changes", async () => {
    const { onClose } = setup({ onSave: vi.fn().mockRejectedValue(new Error("La orden cambió mientras la editabas.")) });
    fireEvent.click(button("Mañana"));
    fireEvent.click(save());
    expect(await screen.findByText("La orden cambió mientras la editabas.")).toBeInTheDocument();
    await waitFor(() => expect(button("Cerrar")).toBeEnabled());
    fireEvent.click(button("Cerrar"));
    fireEvent.click(button("Seguir editando"));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(button("Cerrar"));
    fireEvent.click(button("Salir"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("new client of Sales", () => {
  it("offers the order of the client who already has that phone instead of saving them twice", async () => {
    mocks.searchClients.mockResolvedValue([clients[1]]);
    const onCreateOrder = vi.fn();
    render(<ClientWindow userId="seller-1" isSemiAdmin={false} onClose={vi.fn()} onDone={vi.fn()} onCreateOrder={onCreateOrder} />);
    fireEvent.change(screen.getByLabelText("Nombre del cliente o negocio"), { target: { value: "Otra persona" } });
    fireEvent.change(screen.getByLabelText("Teléfono"), { target: { value: "8095550199" } });
    fireEvent.click(await screen.findByRole("button", { name: "Crear su orden" }));
    expect(onCreateOrder).toHaveBeenCalledWith(clients[1]);
    expect(button("Guardar cliente")).toBeDisabled();
  });
});

describe("leaving Agregar cliente", () => {
  const open = () => {
    const onClose = vi.fn();
    render(<ClientWindow userId="seller-1" isSemiAdmin={false} onClose={onClose} onDone={vi.fn()} onCreateOrder={vi.fn()} />);
    return onClose;
  };

  it("closes at once while nothing is typed", () => {
    const onClose = open();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("asks before losing what was typed", () => {
    const onClose = open();
    const name = screen.getByLabelText("Nombre del cliente o negocio");
    fireEvent.change(name, { target: { value: "Panadería Sol" } });
    fireEvent.click(button("Cerrar"));
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("¿Salir sin guardar el cliente?");
    fireEvent.click(button("Seguir editando"));
    expect(name).toHaveValue("Panadería Sol");
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.click(button("Salir"));
    expect(onClose).toHaveBeenCalledOnce();
  });
});

describe("choosing who designs", () => {
  it("lets a Semi-Administrador keep the order", async () => {
    mocks.semiAdmins = [{ id: "semi-1", name: "Carla" }, { id: "semi-2", name: "Ana Ruiz" }];
    const onSend = vi.fn();
    render(<SendToDesignWindow order={order} actor={semiAdmin} onClose={vi.fn()} onSend={onSend} sending={false} />);
    fireEvent.click(await screen.findByRole("button", { name: "Yo" }));
    fireEvent.click(button("Asignármela"));
    expect(onSend).toHaveBeenCalledWith(expect.objectContaining({ id: "semi-1", isMe: true }));
  });

  it("proposes the designer who had it before", async () => {
    const onSend = vi.fn();
    render(<SendToDesignWindow order={{ ...order, designer_id: "d2" }} actor={seller} onClose={vi.fn()} onSend={onSend} sending={false} />);
    expect(screen.getByRole("dialog", { name: "Enviar a Diseño" })).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: "Enviar a Laura" }));
    expect(onSend).toHaveBeenCalledWith(expect.objectContaining({ id: "d2" }));
  });
});

describe("open order of Sales", () => {
  const setup = (props = {}) => {
    const spies = { onClose: vi.fn(), onAction: vi.fn(), onSendToDesigner: vi.fn().mockResolvedValue(true), onReturnToCashier: vi.fn() };
    const view = render(<OrderPanel order={order} actor={seller} {...spies} {...props} />);
    return { ...spies, ...view };
  };
  const currentStep = () => within(screen.getByRole("list", { name: "Seguimiento de la orden" })).getAllByRole("listitem").find((step) => step.getAttribute("aria-current") === "step");

  it("follows the order in seven steps and sends it without leaving the panel", async () => {
    const { onSendToDesigner } = setup();
    expect(within(screen.getByRole("list", { name: "Seguimiento de la orden" })).getAllByRole("listitem")).toHaveLength(7);
    expect(currentStep()).toHaveTextContent("Pendiente");
    expect(screen.getByText("Diseño agrega la descripción, el material y los archivos.")).toBeInTheDocument();

    // The notice that asks for it has the button too, besides the one at the bottom.
    const notice = screen.getByText("Falta enviarla a Diseño").closest(".sp-next");
    expect(screen.getAllByRole("button", { name: "Enviar a Diseño" })).toHaveLength(2);
    fireEvent.click(within(notice).getByRole("button", { name: "Enviar a Diseño" }));
    expect(within(notice).queryByRole("button")).not.toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: "Mónica Pérez" }));
    fireEvent.click(button("Enviar a Mónica"));
    expect(onSendToDesigner).toHaveBeenCalledWith(expect.objectContaining({ id: "d1" }));
    await waitFor(() => expect(screen.queryByText("¿Quién la va a diseñar?")).not.toBeInTheDocument());
  });

  it("says why it came back", () => {
    setup({ order: { ...order, return_reason: "Falta la medida del letrero." } });
    expect(currentStep()).toHaveTextContent("Devuelta");
    expect(screen.getByText("Falta la medida del letrero.")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Enviar otra vez" })).toHaveLength(2);
  });

  it("has no button in a notice that only informs", () => {
    setup({ order: { ...order, status: "in_Design" } });
    const notice = screen.getByText("Diseño la está trabajando").closest(".sp-next");
    expect(within(notice).queryByRole("button")).not.toBeInTheDocument();
  });

  it("answers a return from Caja", () => {
    const handoff = { id: "h1", cashier_name: "Rosa Gil", return_reason: "El monto no coincide." };
    const { onReturnToCashier } = setup({ order: { ...order, status: "in_Quote" }, handoff });
    expect(screen.getByText("Rosa la devolvió")).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "Regresar a Caja" })[0]);
    expect(onReturnToCashier).toHaveBeenCalledWith(handoff);
  });

  it("offers the link, the edit and WhatsApp, and keeps the rest in the menu", () => {
    const { onAction } = setup();
    fireEvent.click(button(/Editar/));
    expect(onAction).toHaveBeenCalledWith(expect.objectContaining({ key: "edit" }), order);
    expect(screen.getByRole("link", { name: /WhatsApp/ })).toHaveAttribute("href", expect.stringContaining("wa.me"));
    fireEvent.click(button(/Más acciones/));
    expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["Cancelar orden"]);
  });

  it("copies the phone and says so in the same place", async () => {
    const writeText = vi.fn().mockResolvedValue();
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    setup();
    fireEvent.click(button("Copiar el teléfono 809-555-0199"));
    expect(await screen.findByText("Copiado")).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith("809-555-0199");
    vi.unstubAllGlobals();
  });

  it("shows the work, then one list with the Voucher, the files and the history", () => {
    setup({ order: {
      ...order,
      description: "Letrero para la entrada",
      preview_image: "https://files.test/voucher.png",
      order_production_files: [{ id: "f1", url: "https://files.test/letrero.pdf", filename: "letrero.pdf", status: "pending" }],
    } });
    const pieces = [screen.getByText("Trabajo"), screen.getByRole("heading", { name: "Voucher" }), button(/^Descargar letrero\.pdf/), button(/^Historial/)];
    pieces.slice(1).forEach((element, index) => {
      expect(pieces[index].compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });
    expect(screen.queryByText("Archivos")).not.toBeInTheDocument();
  });

  it("downloads the files; only a Semi-Administrador sees the references and Gestión", async () => {
    const worked = {
      ...order,
      status: "in_Production",
      designer_id: "d2",
      description: "Letrero para la entrada",
      reference_images: ["https://files.test/referencia.png"],
      order_production_files: [{ id: "f1", url: "https://files.test/letrero.pdf", filename: "letrero.pdf", public_label: "Letrero", status: "pending" }],
    };
    const { unmount } = setup({ order: worked, management: <p>Herramientas</p> });
    expect(await screen.findByText("Laura Núñez")).toBeInTheDocument();
    fireEvent.click(button(/^Descargar Letrero/));
    await waitFor(() => expect(mocks.openOrderAssetUrl).toHaveBeenCalledWith({ url: "https://files.test/letrero.pdf", fileName: "letrero.pdf", download: true }));
    expect(screen.queryByText("Referencia 1")).not.toBeInTheDocument();
    unmount();

    setup({ order: worked, actor: semiAdmin, operationalActions: [], management: <p>Herramientas</p> });
    expect(screen.getByText("Referencia 1")).toBeInTheDocument();
    expect(screen.getByText("Herramientas")).not.toBeVisible();
    fireEvent.click(button(/Gestión/));
    expect(screen.getByText("Herramientas")).toBeVisible();
  });

  it("shows the latest movement first, with the returns of Caja among them", () => {
    mocks.timeline = [{ action: "Orden creada", user_name: "Carla", timestamp: "2026-12-20T12:00:00Z", metadata: {} }];
    setup({ returns: [{ id: "h1", recipient_name: "Carla", cashier_name: "Rosa Gil", returned_at: "2026-12-22T12:00:00Z", return_reason: "Falta el monto" }] });
    const history = button(/Historial/);
    expect(history).toHaveTextContent(/^HistorialDevuelta a Carla · 22 dic/);
    expect(history.querySelector("time")).toHaveAttribute("datetime", "2026-12-22T12:00:00Z");
    fireEvent.click(history);
    const events = within(document.getElementById(history.getAttribute("aria-controls"))).getAllByRole("listitem");
    expect(events.map((event) => event.textContent)).toEqual([expect.stringContaining("Falta el monto"), expect.stringContaining("Orden creada")]);
  });

  it("shows at once the work and the Voucher of the list; the files arrive after", () => {
    const listed = { ...order, description: "Letrero para la entrada", preview_image: "https://files.test/voucher.png", order_production_files: [{ id: "f1", url: "https://files.test/letrero.pdf", filename: "letrero.pdf" }] };
    setup({ order: listed, loading: true });
    expect(screen.getByText("Letrero para la entrada")).toBeInTheDocument();
    expect(screen.getByAltText("Voucher")).toHaveAttribute("src", listed.preview_image);
    expect(screen.queryByRole("button", { name: /^Descargar/ })).not.toBeInTheDocument();
  });

  it("waits for the work before saying that there is none", () => {
    setup({ order: { ...order, description: undefined }, loading: true });
    expect(screen.getByText("Cargando el trabajo…")).toBeInTheDocument();
    expect(screen.queryByText(/Diseño agrega/)).not.toBeInTheDocument();
  });

  it("is attached to the right edge without rounded corners", () => {
    setup();
    expect(screen.getByRole("dialog", { name: "Hotel Marea" }).parentElement).toHaveClass("bw--side");
    const css = readFileSync("src/components/workbench/BoardWindow.css", "utf8");
    expect(css.match(/\.bw--side \.bw-window \{[^}]+\}/)[0]).toContain("border-radius: 0;");
  });
});

describe("CancelOrderWindow", () => {
  const open = (props = {}) => {
    const onCancel = vi.fn();
    const onClose = vi.fn();
    render(<CancelOrderWindow order={order} actor={seller} onClose={onClose} onCancel={onCancel} cancelling={false} {...props} />);
    return { onCancel, onClose, field: screen.getByRole("textbox", { name: "¿Por qué se cancela?" }) };
  };

  it("asks for a reason, fills it with a common one and lets it be edited", () => {
    const { onCancel, field } = open();
    expect(screen.getByRole("dialog", { name: "¿Cancelar esta orden?" })).toHaveTextContent("Hotel MareaOrden #9F3A21B0");
    expect(button("Sí, cancelar")).toBeDisabled();

    fireEvent.click(button("Orden duplicada"));
    expect(button("Orden duplicada")).toHaveAttribute("aria-pressed", "true");
    expect(field).toHaveValue("Orden duplicada");

    fireEvent.change(field, { target: { value: "  Orden duplicada de ayer " } });
    expect(button("Orden duplicada")).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(button("Sí, cancelar"));
    expect(onCancel).toHaveBeenCalledWith("Orden duplicada de ayer");
  });

  it("asks a semi_admin for at least 10 characters", () => {
    const { field } = open({ actor: semiAdmin });
    fireEvent.change(field, { target: { value: "No va" } });
    expect(button("Sí, cancelar")).toBeDisabled();
    expect(field).toHaveAccessibleDescription("Escribe al menos 10 caracteres.");
    fireEvent.click(button("Datos equivocados"));
    expect(button("Sí, cancelar")).toBeEnabled();
  });

  it("keeps the order", () => {
    const { onClose, onCancel } = open();
    fireEvent.click(button("Mantener orden"));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("cannot be closed while it is being cancelled", () => {
    const { onClose } = open({ cancelling: true });
    expect(button("Cancelando…")).toBeDisabled();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
  });
});

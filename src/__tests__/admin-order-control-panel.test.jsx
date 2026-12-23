import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AdminOrderControlPanel from "../components/admin-orders/AdminOrderControlPanel";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("../../supabaseClient", () => ({ supabase: { rpc, from: vi.fn() } }));

const order = {
  id: "order-1",
  status: "in_Quote",
  order_design_type: "EXTERNAL_DESING",
  payment_status: "Pending_Payment",
  seller_id: "seller-1",
  quote_id: null,
  updated_at: "list-version",
};
const profiles = [
  { id: "seller-1", name: "Sofía", role: "seller" },
  { id: "seller-2", name: "Vendedor inactivo", role: "seller", employment_status: false },
  { id: "quote-1", name: "Carlos", role: "quote" },
];
const action = (key, label, module, requirements = {}) => ({ key, label, module, available: true, requires_reason: true, reason_min_length: 10, requirements });
const catalog = {
  expected_updated_at: "server-version",
  operational_status: "active",
  actions: [
    action("assign_seller", "Cambiar vendedor", "responsibles", { target_role: "seller", target_required: false }),
    action("set_quote_assignee", "Responsable de Caja", "responsibles", { target_role: "quote", target_required: false }),
    action("return_to_design", "Regresar a Diseño", "move"),
    action("register_payment", "Registrar pago", "payment", { payment_statuses: ["pagado", "parcial"] }),
    action("block_order", "Bloquear temporalmente", "control"),
  ],
  unavailable_actions: [
    { ...action("cancel_order", "Cancelar orden", "control"), available: false, disabled_reason: "Una orden con pago parcial no se puede cancelar." },
  ],
  internal_actions: [{ key: "edit_order" }],
};
const renderPanel = (props = {}) => {
  const handlers = { onRunAction: vi.fn().mockResolvedValue({}), onRefreshOrder: vi.fn(), onEdit: vi.fn(), onArchive: vi.fn() };
  const view = render(<AdminOrderControlPanel order={order} profiles={profiles} currentUserId="admin-1" {...handlers} {...props} />);
  return { ...handlers, ...view };
};

describe("AdminOrderControlPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    rpc.mockResolvedValue({ data: catalog, error: null });
  });

  it("groups what the database allows in four modules and names the current responsibles", async () => {
    renderPanel();

    const responsibles = await screen.findByRole("region", { name: "Responsables" });
    expect(within(responsibles).getByText("Ahora: Sofía")).toBeInTheDocument();
    expect(within(responsibles).getByText("Sin asignar")).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Mover la orden" })).getByRole("button", { name: /Regresar a Diseño/ })).toBeEnabled();
    expect(within(screen.getByRole("region", { name: "Pago" })).getByRole("button", { name: /Registrar pago/ })).toBeEnabled();
    expect(within(screen.getByRole("region", { name: "Control" })).getByRole("button", { name: /Editar orden/ })).toBeEnabled();
  });

  it("omits empty modules and explains why an action is not possible yet", async () => {
    rpc.mockResolvedValue({ data: { ...catalog, actions: [], internal_actions: [] }, error: null });
    renderPanel();

    const cancel = await screen.findByRole("button", { name: /Cancelar orden/ });
    expect(cancel).toBeDisabled();
    expect(cancel).toHaveTextContent("Una orden con pago parcial no se puede cancelar.");
    expect(screen.queryByRole("region", { name: "Pago" })).not.toBeInTheDocument();
  });

  it("registers a payment with status, invoice and reason on the version the catalogue described", async () => {
    const user = userEvent.setup();
    const { onRunAction } = renderPanel();
    await user.click(await screen.findByRole("button", { name: /Registrar pago/ }));

    const dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getByLabelText(/Detalle/), "Pago recibido por transferencia");
    await user.click(within(dialog).getByRole("button", { name: "Confirmar cambio" }));
    expect(within(dialog).getByText("Selecciona el estado del pago.")).toBeInTheDocument();
    expect(within(dialog).queryByRole("option", { name: /crédito/i })).not.toBeInTheDocument();

    await user.selectOptions(within(dialog).getByLabelText("Estado del pago"), "pagado");
    await user.click(within(dialog).getByRole("button", { name: "Confirmar cambio" }));
    expect(within(dialog).getByText("Escribe el código de facturación.")).toBeInTheDocument();
    expect(onRunAction).not.toHaveBeenCalled();

    await user.type(within(dialog).getByLabelText("Código de facturación"), "F-100");
    await user.click(within(dialog).getByRole("button", { name: "Confirmar cambio" }));
    await waitFor(() => expect(onRunAction).toHaveBeenCalledWith(expect.objectContaining({
      action: "register_payment",
      reasonDetail: "Pago recibido por transferencia",
      expectedUpdatedAt: "server-version",
      payload: expect.objectContaining({ payment_status: "pagado", invoice_number: "F-100" }),
    })));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("offers only active people with the role", async () => {
    const user = userEvent.setup();
    renderPanel();
    await user.click(await screen.findByRole("button", { name: /Cambiar vendedor/ }));

    expect(screen.getByRole("option", { name: "Sofía" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Vendedor inactivo" })).not.toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Carlos" })).not.toBeInTheDocument();
  });

  it("keeps the form and reads the order again when the command is rejected", async () => {
    const user = userEvent.setup();
    const onRunAction = vi.fn().mockRejectedValue(new Error("La orden cambió mientras la editabas."));
    const { onRefreshOrder, rerender } = renderPanel({ onRunAction });
    await user.click(await screen.findByRole("button", { name: /Regresar a Diseño/ }));
    await user.type(screen.getByLabelText(/Detalle/), "Corrección operativa");
    await user.click(screen.getByRole("button", { name: "Confirmar cambio" }));

    expect(await screen.findByText("La orden cambió mientras la editabas.")).toBeInTheDocument();
    expect(onRefreshOrder).toHaveBeenCalledOnce();
    rerender(<AdminOrderControlPanel order={{ ...order, updated_at: "newer" }} profiles={profiles} currentUserId="admin-1" onRunAction={onRunAction} onRefreshOrder={onRefreshOrder} />);
    expect(screen.getByLabelText(/Detalle/)).toHaveValue("Corrección operativa");
    await waitFor(() => expect(rpc.mock.calls.length).toBeGreaterThan(1));
  });

  it("offers archive only on closed orders", async () => {
    const user = userEvent.setup();
    const { onArchive, rerender } = renderPanel();
    await screen.findByRole("region", { name: "Control" });
    expect(screen.queryByRole("button", { name: /Archivar orden/ })).not.toBeInTheDocument();

    const delivered = { ...order, status: "in_Delivered", updated_at: "later" };
    rerender(<AdminOrderControlPanel order={delivered} profiles={profiles} currentUserId="admin-1" onArchive={onArchive} />);
    await user.click(await screen.findByRole("button", { name: /Archivar orden/ }));
    expect(onArchive).toHaveBeenCalledWith(delivered);
  });

  it("lets the admin retry when the actions cannot be loaded", async () => {
    const user = userEvent.setup();
    rpc.mockResolvedValueOnce({ data: null, error: { message: "network" } });
    renderPanel();

    expect(await screen.findByRole("alert")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByRole("region", { name: "Mover la orden" })).toBeInTheDocument();
  });
});

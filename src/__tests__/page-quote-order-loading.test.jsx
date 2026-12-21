import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, configure, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const { orderResponses, tableResponses, queryCalls, rpcResponses, silentRefresh, authUser, authProfile, paymentReceiptMocks } = vi.hoisted(() => ({
  orderResponses: [],
  tableResponses: {},
  queryCalls: [],
  rpcResponses: {},
  silentRefresh: { current: null },
  authUser: { id: "quote-user" },
  authProfile: { id: "quote-user", role: "quote", name: "Caja" },
  paymentReceiptMocks: { validate: vi.fn(), upload: vi.fn() },
}));

const makeBuilder = (table) => {
  const builder = {
    select: vi.fn(() => builder),
    eq: vi.fn(() => builder),
    order: vi.fn(() => builder),
    in: vi.fn(() => builder),
    is: vi.fn(() => builder),
    or: vi.fn(() => builder),
    neq: vi.fn(() => builder),
    gte: vi.fn(() => builder),
    lt: vi.fn(() => builder),
    limit: vi.fn(() => builder),
    single: vi.fn(async () => ({ data: null, error: null })),
    then(resolve, reject) {
      if (table === "orders") {
        queryCalls.push(table);
        const response = orderResponses.shift() ?? Promise.resolve({ data: [], error: null });
        return Promise.resolve(response).then(resolve, reject);
      }
      return Promise.resolve({ data: tableResponses[table] ?? [], error: null }).then(resolve, reject);
    },
  };
  return builder;
};

vi.mock("../../supabaseClient", () => ({
  supabase: {
    from: vi.fn((table) => makeBuilder(table)),
  rpc: vi.fn(async (name) => rpcResponses[name] ?? ({ data: name === "quote_credit_workspace" ? [] : null, error: null })),
    channel: vi.fn(() => ({ on: vi.fn().mockReturnThis(), subscribe: vi.fn().mockReturnThis() })),
    removeChannel: vi.fn(),
  },
}));

vi.mock("../utils/receiptValidation", async (importOriginal) => ({
  ...(await importOriginal()),
  validateReceiptFile: paymentReceiptMocks.validate,
}));

vi.mock("../utils/uploadOrderAsset", async (importOriginal) => ({
  ...(await importOriginal()),
  uploadOrderAsset: paymentReceiptMocks.upload,
}));

vi.mock("react-router-dom", async (importOriginal) => ({
  ...(await importOriginal()),
  useNavigate: () => vi.fn(),
  useSearchParams: () => [new URLSearchParams(), vi.fn()],
}));

vi.mock("../hooks/useAuth", () => ({
  useAuth: () => ({
    user: authUser,
    profile: authProfile,
    signOut: vi.fn(),
  }),
}));

vi.mock("../hooks/useNotifications", () => ({
  default: () => ({
    notifications: [], unreadCount: 0, toasts: [],
    markAsRead: vi.fn(), markAllAsRead: vi.fn(), archive: vi.fn(), deleteNotification: vi.fn(), dismissToast: vi.fn(),
    showActionNotification: vi.fn(),
  }),
}));

vi.mock("../hooks/useOrderEventReviews", () => ({ default: () => ({ pendingByOrder: {} }) }));
vi.mock("../hooks/useOrderReturnHandoffs", () => ({ default: () => ({ acknowledgementByOrder: {}, incomingByOrder: {}, historyByOrder: {} }) }));
vi.mock("../hooks/useNewOrderAssignments", () => ({ default: () => ({ pendingByOrder: {}, acknowledgeOrder: vi.fn() }) }));
vi.mock("../hooks/useOrdersRealtimeSync", () => ({
  default: ({ refreshOrders }) => { silentRefresh.current = refreshOrders; },
}));

vi.mock("../components/Sidebar", () => ({ default: () => null }));
vi.mock("../components/NotificationCenter", () => ({ default: () => <button type="button" aria-label="Notificaciones">Campana</button> }));
vi.mock("../components/designer/DesignerNotificationsModule", () => ({ default: () => null }));
vi.mock("../components/quote/QuoteProfileModule", () => ({ default: () => null }));
vi.mock("../components/orders/OrderReviewCard", () => ({ default: () => null }));
vi.mock("../components/orders/OrderReviewBadge", () => ({ default: () => null }));
vi.mock("../components/orders/NewOrderBadge", () => ({ default: () => null }));
vi.mock("../components/orders/returnToDesignerPresentation", () => ({ getReturnTargetLabel: () => "Diseño" }));
vi.mock("../components/orders/OrderReturnHandoff", () => ({
  OrderReturnHandoffPanel: () => null,
  ReturnedToCashierBadge: () => null,
}));
vi.mock("../components/orders/ReturnToDesignerModal", () => ({ default: () => null }));
vi.mock("../components/ui/ArchiveOrderModal", () => ({ default: () => null }));
vi.mock("../components/ui/SettleCreditModal", () => ({
  default: ({ open, onClose, onConfirm, loading, error }) => open ? <div role="dialog" aria-label="mock-settlement"><button onClick={onClose}>Cerrar liquidación</button><button onClick={onConfirm} disabled={loading}>Confirmar liquidación</button>{error && <p role="alert">{error}</p>}</div> : null,
}));
vi.mock("../components/ui/CreditReminderModals", async (importOriginal) => ({
  ...(await importOriginal()),
  CreditReminderCreateModal: ({ open, onClose }) => open ? <div role="dialog" aria-label="mock-reminder"><button onClick={onClose}>Cerrar recordatorio</button></div> : null,
}));
vi.mock("../components/ui/ClientCombobox", () => ({ ClientFilterSelect: () => null, ClientSelect: () => null }));
vi.mock("../components/ui/FilterSelect", () => ({ FilterSelect: () => null }));
vi.mock("../components/ui/Pagination", () => ({ Pagination: () => null }));
vi.mock("../components/ui/SecureImage", () => ({ SecureImageLink: () => null }));

import PageQuote from "../pages/page-quote";
import { supabase } from "../../supabaseClient";

// Testing Library's default 1000 ms async timeout also covers the time each getByRole query takes
// over the large Caja DOM. On a busy CI worker one query alone can approach that budget, so findBy*/
// waitFor expire although the UI is correct. Every waited-for state here is resolved by mocked,
// immediately-settling promises, so a larger budget only matters when the worker is starved.
configure({ asyncUtilTimeout: 5000 });

const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
};

const order = (id, extra = {}) => ({
  id,
  quote_id: "quote-user",
  created_at: "2026-10-20T10:00:00.000Z",
  status: "in_Quote",
  payment_status: "Pending_Payment",
  order_type: "normal",
  client_name: `Cliente ${id}`,
  description: `Trabajo ${id}`,
  ...extra,
});

const ordersTable = () => {
  return screen.getByRole("heading", { name: "Todas las órdenes" });
};

const openPaidPaymentModal = async (id) => {
  const assignedOrder = order(id, { client_id: "client-1", invoice_number: "FAC-123", invoice_assignment_mode: "cashier" });
  orderResponses.push(Promise.resolve({ data: [assignedOrder], error: null }));
  render(<PageQuote />);
  await screen.findByText(`Cliente ${id}`);
  const paymentTrigger = screen.getByRole("button", { name: "Gestionar pago" });
  await act(async () => {
    fireEvent.click(paymentTrigger);
  });
  const modal = screen.getByRole("heading", { name: "Gestionar pagos" }).closest('[role="dialog"]');
  const paymentStatus = within(modal).getByLabelText("Estado del pago");
  expect(paymentStatus).toBeEnabled();
  fireEvent.change(paymentStatus, { target: { value: "pagado" } });
  expect(paymentStatus).toHaveValue("pagado");
  // One-step Caja payment: no receipt is uploaded, the paid status is saved with the invoice code.
  await waitFor(() => expect(within(modal).getByRole("button", { name: "Guardar cambios" })).toBeEnabled());
  return modal;
};

beforeEach(() => {
  orderResponses.length = 0;
  Object.keys(tableResponses).forEach((name) => delete tableResponses[name]);
  queryCalls.length = 0;
  Object.keys(rpcResponses).forEach((name) => delete rpcResponses[name]);
  silentRefresh.current = null;
  paymentReceiptMocks.validate.mockReset().mockResolvedValue({ isValid: true, previewAvailable: true });
  paymentReceiptMocks.upload.mockReset().mockResolvedValue("supabase://payment-invoice/orders/order/payment.png");
});

afterEach(() => cleanup());

describe("Caja order loading recovery", () => {
  it("reconciles the open order and payment draft without reloading and prevents a stale save", async () => {
    const initial = order("live-payment", { client_id: "client-1", invoice_assignment_mode: "cashier", invoice_number: "", updated_at: "2026-12-20T10:00:00Z" });
    orderResponses.push(Promise.resolve({ data: [initial], error: null }));
    render(<PageQuote />);
    fireEvent.click(await screen.findByRole("button", { name: "Ver orden" }));
    await screen.findByRole("heading", { name: "Orden #LIVE-PAY" });
    fireEvent.click((await screen.findAllByRole("button", { name: /Gestionar pago/ })).pop());
    const modal = await screen.findByRole("dialog", { name: /Gestionar pagos/ });
    const invoice = within(modal).getByLabelText("Código de facturación");
    const status = within(modal).getByLabelText("Estado del pago");
    fireEvent.change(invoice, { target: { value: "BORRADOR" } });
    fireEvent.change(status, { target: { value: "credito" } });
    const save = within(modal).getByRole("button", { name: "Guardar cambios" });
    expect(save).toBeEnabled();
    const pending = deferred();
    orderResponses.push(pending.promise);
    let refresh;
    await act(async () => { refresh = silentRefresh.current({ tables: new Set(["order_production_files"]) }); });
    expect(invoice).toHaveValue("BORRADOR");
    expect(save).toBeEnabled();
    await act(async () => { pending.resolve({ data: [{ ...initial }], error: null }); await refresh; });
    expect(save).toBeEnabled();
    expect(status).toHaveValue("credito");
    const changed = { ...initial, invoice_number: "FAC-REMOTE", payment_status: "credito", updated_at: "2026-12-20T10:01:00Z" };
    orderResponses.push(Promise.resolve({ data: [changed], error: null }));
    await act(async () => { await silentRefresh.current({ tables: new Set(["orders"]) }); });
    expect(modal).toBeInTheDocument();
    expect(invoice).toHaveValue("BORRADOR");
    expect(save).toBeDisabled();
    expect(within(modal).getByText("La orden cambió en otro lugar. Cierra y vuelve a abrirla.")).toBeInTheDocument();
    expect(document.querySelector(".pq-order-detail-header-summary")).toHaveTextContent("Pago a crédito");
    fireEvent.click(save);
    expect(supabase.rpc).not.toHaveBeenCalledWith("quote_assign_invoice_code", expect.anything());
    fireEvent.click(within(modal).getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(modal).not.toBeInTheDocument());
    expect(document.querySelector(".pq-order-detail-header-summary")).toHaveTextContent("FAC-REMOTE");
  });

  it("keeps credit detail and selection stable while realtime reconciles, and recovers from a failed refresh", async () => {
    const client = { id: "realtime-client", name: "Cliente realtime", phone: "555-0103" };
    const creditOrder = order("realtime-credit", { quote_id: "other-cashier", client_id: client.id, payment_status: "credito", invoice_number: "FAC-LIVE" });
    const row = { id: "receivable-live", order_id: creditOrder.id, client_id: client.id, invoice_number: "FAC-LIVE", status: "open", can_settle: true, order_context: creditOrder, client_context: client };
    rpcResponses.quote_credit_workspace = { data: [row], error: null };
    render(<PageQuote />);
    fireEvent.click(screen.getByRole("button", { name: "Créditos" }));
    fireEvent.click(await screen.findByRole("button", { name: `Ver facturas de ${client.name}` }));
    const drawer = await screen.findByRole("dialog", { name: /Cliente realtime/ });
    const checkbox = within(drawer).getByRole("checkbox", { name: "Seleccionar factura FAC-LIVE" });
    fireEvent.click(checkbox);

    const pending = deferred();
    rpcResponses.quote_credit_workspace = pending.promise;
    const orderQueryCount = queryCalls.length;
    let refresh;
    await act(async () => { refresh = silentRefresh.current({ tables: new Set(["accounts_receivable"]) }); });
    expect(queryCalls).toHaveLength(orderQueryCount);
    expect(within(drawer).queryByText("Actualizando cartera…")).not.toBeInTheDocument();
    expect(checkbox).toBeChecked();
    expect(checkbox).toBeEnabled();
    expect(within(drawer).getByRole("button", { name: "Saldar 1 seleccionada" })).toBeEnabled();
    await act(async () => { pending.resolve({ data: null, error: new Error("temporary credit failure") }); await refresh; });
    expect(within(drawer).getByRole("alert")).toBeInTheDocument();
    expect(checkbox).toBeChecked();
    expect(checkbox).toBeDisabled();

    const recovery = deferred();
    rpcResponses.quote_credit_workspace = recovery.promise;
    await act(async () => { refresh = silentRefresh.current({ tables: new Set(["orders"]) }); });
    expect(within(drawer).getByRole("alert")).toBeInTheDocument();
    expect(checkbox).toBeDisabled();
    await act(async () => { recovery.resolve({ data: [{ ...row, order_context: { ...creditOrder, status: "in_Production" } }], error: null }); await refresh; });
    expect(within(drawer).queryByRole("alert")).not.toBeInTheDocument();
    expect(within(drawer).getByText("Producción", { exact: true })).toBeInTheDocument();
    expect(checkbox).toBeChecked();
    expect(checkbox).toBeEnabled();

    rpcResponses.quote_credit_workspace = { data: [{ ...row, status: "resolved", can_settle: false }], error: null };
    await act(async () => { await silentRefresh.current({ tables: new Set(["orders"]) }); });
    expect(within(drawer).queryByRole("checkbox", { name: "Seleccionar factura FAC-LIVE" })).not.toBeInTheDocument();
    expect(within(drawer).getByText("0 seleccionadas")).toBeInTheDocument();
    expect(within(drawer).getByRole("button", { name: "Saldar todas (0)" })).toBeDisabled();
  });

  it("classifies credit clients by tab and lists the oldest debt first (plan 20261221-caja-credit-usability)", async () => {
    const recent = { id: "client-recent", name: "Alfa reciente" };
    const oldest = { id: "client-oldest", name: "Zeta antiguo" };
    const clear = { id: "client-clear", name: "Beta al día" };
    const credit = (id, client, status, issuedAt, extra = {}) => ({
      id: `receivable-${id}`, order_id: id, client_id: client.id, invoice_number: `FAC-${id}`, status,
      can_settle: status === "open", issued_at: issuedAt, client_context: client,
      order_context: order(id, { client_id: client.id, payment_status: status === "open" ? "credito" : "pagado", invoice_number: `FAC-${id}` }),
      ...extra,
    });
    rpcResponses.quote_credit_workspace = { data: [
      credit("recent-1", recent, "open", new Date(Date.now() - 2 * 86400000).toISOString()),
      credit("oldest-1", oldest, "open", new Date(Date.now() - 40 * 86400000).toISOString()),
      credit("oldest-2", oldest, "open", new Date(Date.now() - 3 * 86400000).toISOString(), { can_settle: false, settlement_block_reason: "La orden está cancelada." }),
      credit("clear-1", clear, "resolved", new Date(Date.now() - 10 * 86400000).toISOString()),
    ], error: null };
    render(<PageQuote />);
    fireEvent.click(screen.getByRole("button", { name: "Créditos" }));

    const cards = await screen.findAllByRole("article");
    const names = cards.map(card => card.querySelector(".ps-order-card-client-name")?.textContent);
    expect(names).toEqual(["Zeta antiguo", "Alfa reciente"]);
    // Plan 20261221-caja-credit-visual-parity: same anatomy and grid as the Caja card; age as a badge.
    expect(cards[0].parentElement).toHaveClass("ps-cards-grid");
    expect(cards[0].querySelectorAll(".ps-order-card-field")).toHaveLength(4);
    expect(within(cards[0]).getByText("Hace 40 días")).toHaveClass("acm-badge", "danger");
    expect(within(cards[0]).getByText("2 facturas a crédito")).toBeInTheDocument();
    expect(within(cards[0]).getByText("1 factura no se puede saldar")).toBeInTheDocument();
    expect(within(cards[0]).getByText(/La orden está cancelada\./)).toBeInTheDocument();
    expect(within(cards[0]).getByRole("button", { name: "Marcar 1 facturas elegibles de Zeta antiguo como saldadas" })).toBeInTheDocument();
    expect(within(cards[0]).queryByText(/Llamar|WhatsApp/)).not.toBeInTheDocument();

    const tabs = screen.getByRole("group", { name: "Clientes por estado de crédito" });
    expect(within(tabs).getByRole("button", { name: /Por cobrar\s*2/ })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(within(tabs).getByRole("button", { name: /Al día\s*1/ }));
    const clearCard = (await screen.findByText("Beta al día")).closest("article");
    expect(within(clearCard).queryByRole("button", { name: /saldadas$/ })).not.toBeInTheDocument();
    fireEvent.click(within(clearCard).getByRole("button", { name: "Ver facturas de Beta al día" }));
    const drawer = await screen.findByRole("dialog", { name: /Beta al día/ });
    expect(within(drawer).getByRole("button", { name: /Historial/ })).toHaveAttribute("aria-pressed", "true");
    expect(within(drawer).getByText("FAC-clear-1")).toBeInTheDocument();
  }, 30000);

  it("settles another cashier's archived credit with both confirmed versions", async () => {
    const creditOrder = order("foreign-credit", {
      quote_id: "other-cashier", client_id: "shared-client", invoice_number: "FAC-ARCH",
      payment_status: "credito", status: "delivered", is_archived: true,
      updated_at: "2026-12-02T10:00:00.000Z",
    });
    const client = { id: "shared-client", name: "Cliente compartido", phone: "555-0102" };
    const row = { id: "shared-receivable", order_id: creditOrder.id, client_id: client.id,
      invoice_number: "FAC-ARCH", status: "open", can_settle: true, updated_at: "2026-12-03T10:00:00.000Z",
      order_context: creditOrder, client_context: client };
    rpcResponses.quote_credit_workspace = { data: [row], error: null };
    rpcResponses.settle_credit_orders_checked = { data: { resolved_count: 1, resolved_order_ids: [creditOrder.id] }, error: null };
    render(<PageQuote />);
    fireEvent.click(screen.getByRole("button", { name: "Créditos" }));
    const clientRow = (await screen.findByText(client.name)).closest(".pq-credit-client-card");
    fireEvent.click(within(clientRow).getByText(client.name));
    expect(await screen.findByRole("dialog", { name: /Cliente compartido/ })).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: "Ver orden de la factura FAC-ARCH" }));
    const context = await screen.findByRole("dialog", { name: "Detalle financiero" });
    expect(within(context).getByText("FAC-ARCH")).toBeInTheDocument();
    fireEvent.click(within(context).getByRole("button", { name: "Cerrar modal" }));
    fireEvent.click(screen.getByRole("button", { name: "Marcar factura FAC-ARCH como saldada" }));
    const confirmation = await screen.findByRole("dialog", { name: "mock-settlement" });
    fireEvent.click(within(confirmation).getByRole("button", { name: "Confirmar liquidación" }));
    await waitFor(() => expect(supabase.rpc).toHaveBeenCalledWith("settle_credit_orders_checked", {
      p_order_ids: [creditOrder.id], p_expected_versions: { [creditOrder.id]: {
        receivable_updated_at: row.updated_at, order_updated_at: creditOrder.updated_at,
      } }, p_receipt_url: null, p_notes: null,
    }));
    await waitFor(() => expect(confirmation).not.toBeInTheDocument());
    const drawer = screen.getByRole("dialog", { name: /Cliente compartido/ });
    fireEvent.click(within(drawer).getByRole("button", { name: "Cerrar modal" }));
    await waitFor(() => expect(drawer).not.toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "Vista de tabla" }));
    const tableRow = await screen.findByRole("button", { name: `Abrir cliente ${client.name}` });
    expect(within(tableRow).getByRole("button", { name: `Ver facturas de ${client.name}` })).toBeInTheDocument();
    fireEvent.keyDown(tableRow, { key: "Enter" });
    expect(await screen.findByRole("dialog", { name: /Cliente compartido/ })).toBeInTheDocument();
  }, 30000);

  it("keeps native checkbox, reminder and settlement keyboard actions inside credit invoice rows", async () => {
    const user = userEvent.setup();
    const creditOrder = order("credit-keyboard", {
      client_id: "credit-client",
      invoice_number: "FAC-KEY",
      payment_status: "credito",
      status: "in_Quote",
    });
    orderResponses.push(
      Promise.resolve({ data: [creditOrder], error: null }),
      Promise.resolve({ data: [creditOrder], error: null }),
    );
    tableResponses.clients = [{ id: "credit-client", name: "Cliente crédito", phone: "555-0101" }];
    rpcResponses.quote_credit_workspace = { data: [{
      id: "receivable-1", order_id: creditOrder.id, client_id: "credit-client", invoice_number: "FAC-KEY",
      status: "open", can_settle: true, issued_at: "2026-12-01T10:00:00.000Z",
      order_context: creditOrder, client_context: tableResponses.clients[0],
    }], error: null };
    render(<PageQuote />);

    await user.click(screen.getByRole("button", { name: "Créditos" }));
    await screen.findByText("Cliente crédito");
    const clientRow = screen.getByText("Cliente crédito").closest(".pq-credit-client-card");
    await user.click(within(clientRow).getByRole("button", { name: "Ver facturas de Cliente crédito" }));

    const invoiceCheckbox = await screen.findByRole("checkbox", { name: "Seleccionar factura FAC-KEY" });
    invoiceCheckbox.focus();
    await user.keyboard(" ");
    expect(invoiceCheckbox).toBeChecked();
    expect(screen.queryByRole("heading", { name: "Orden #CREDIT-K" })).not.toBeInTheDocument();

    const invoiceRow = invoiceCheckbox.closest("tr");
    fireEvent.keyDown(invoiceRow, { key: "Enter" });
    expect(await screen.findByRole("heading", { name: "Orden #CREDIT-K" })).toBeInTheDocument();
    fireEvent.click(document.querySelector(".pq-order-detail-close"));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Orden #CREDIT-K" })).not.toBeInTheDocument());
    fireEvent.keyDown(invoiceRow, { key: " " });
    expect(await screen.findByRole("heading", { name: "Orden #CREDIT-K" })).toBeInTheDocument();
    fireEvent.click(document.querySelector(".pq-order-detail-close"));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Orden #CREDIT-K" })).not.toBeInTheDocument());

    const viewOrderButton = screen.getByRole("button", { name: "Ver orden de la factura FAC-KEY" });
    viewOrderButton.focus();
    await user.keyboard("{Enter}");
    expect(await screen.findByRole("heading", { name: "Orden #CREDIT-K" })).toBeInTheDocument();
    fireEvent.click(document.querySelector(".pq-order-detail-close"));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Orden #CREDIT-K" })).not.toBeInTheDocument());

    const reminderButton = screen.getByRole("button", { name: "Crear recordatorio para 1 facturas pendientes" });
    reminderButton.focus();
    await user.keyboard(" ");
    expect(await screen.findByRole("dialog", { name: "mock-reminder" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Orden #CREDIT-K" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cerrar recordatorio" }));

    const settleButton = screen.getByRole("button", { name: "Marcar factura FAC-KEY como saldada" });
    settleButton.focus();
    await user.keyboard(" ");
    expect(await screen.findByRole("dialog", { name: "mock-settlement" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Orden #CREDIT-K" })).not.toBeInTheDocument();
  }, 30000);

  it("clears paid-payment loading when the cashier payment RPC rejects", async () => {
    const modal = await openPaidPaymentModal("paid-rpc-reject");
    rpcResponses.quote_save_cashier_payment = Promise.reject(new Error("payment RPC rejected"));

    fireEvent.click(within(modal).getByRole("button", { name: "Guardar cambios" }));

    expect(await within(modal).findByRole("alert")).toHaveTextContent("payment RPC rejected");
    expect(within(modal).getByRole("button", { name: "Guardar cambios" })).toBeEnabled();
  });

  it("clears paid-payment loading when the cashier payment RPC returns an error", async () => {
    const modal = await openPaidPaymentModal("paid-rpc-error");
    rpcResponses.quote_save_cashier_payment = { data: null, error: { message: "payment RPC failed" } };

    fireEvent.click(within(modal).getByRole("button", { name: "Guardar cambios" }));

    expect(await within(modal).findByRole("alert")).toHaveTextContent("payment RPC failed");
    expect(within(modal).getByRole("button", { name: "Guardar cambios" })).toBeEnabled();
  });

  it("shows skeletons in the five category counters until the initial orders load", async () => {
    const pendingOrders = deferred();
    orderResponses.push(pendingOrders.promise);
    render(<PageQuote />);

    const counters = [...document.querySelectorAll(".pq-order-filter-groups > button strong")];
    expect(counters).toHaveLength(5);
    expect(counters.every((counter) => counter.querySelector(".pq-skeleton-counter"))).toBe(true);
  });

  it("closes the partial-payment submodal on success without conflicting with the updated detail order", async () => {
    const partialOrder = order("partial", {
      client_id: "client-1",
      invoice_number: "FAC-123",
      payment_status: "parcial",
      status: "in_Production",
      production_authorized_at: "2026-10-20T11:00:00.000Z",
      production_authorized_by: "printer-user",
      updated_at: "2026-10-20T12:00:00.000Z",
    });
    const paidOrder = { ...partialOrder, payment_status: "pagado", updated_at: "2026-10-20T12:30:00.000Z" };
    orderResponses.push(Promise.resolve({ data: [partialOrder], error: null }));
    rpcResponses.quote_resolve_production_partial_payment_cashier = { data: paidOrder, error: null };
    render(<PageQuote />);

    await screen.findByText("Cliente partial");
    fireEvent.click(screen.getByText("Cliente partial"));
    // The next-action banner may offer the same action; use the footer trigger.
    const paymentTrigger = (await screen.findAllByRole("button", { name: /Gestionar pago/ })).pop();
    paymentTrigger.focus();
    fireEvent.click(paymentTrigger);
    await screen.findByRole("heading", { name: "Resolver pago" });
    fireEvent.change(screen.getByLabelText("Estado del pago"), { target: { value: "pagado" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));

    await waitFor(() => expect(screen.queryByRole("heading", { name: "Resolver pago" })).not.toBeInTheDocument());
    expect(document.querySelector(".pq-order-detail-header-summary")).toHaveTextContent("Pagado");
    expect(screen.queryByText("La orden cambió en otro lugar. Cierra y vuelve a abrirla.")).not.toBeInTheDocument();
    expect(document.activeElement).toBe(document.querySelector(".pq-order-detail-drawer"));
  });

  it("keeps the partial-payment submodal open when the Caja resolution fails", async () => {
    const partialOrder = order("partial-error", {
      client_id: "client-1",
      invoice_number: "FAC-123",
      payment_status: "parcial",
      status: "in_Production",
      production_authorized_at: "2026-10-20T11:00:00.000Z",
      production_authorized_by: "printer-user",
      updated_at: "2026-10-20T12:00:00.000Z",
    });
    orderResponses.push(Promise.resolve({ data: [partialOrder], error: null }));
    rpcResponses.quote_resolve_production_partial_payment_cashier = { data: null, error: new Error("temporary payment error") };
    render(<PageQuote />);

    await screen.findByText("Cliente partial-error");
    fireEvent.click(screen.getByText("Cliente partial-error"));
    fireEvent.click((await screen.findAllByRole("button", { name: /Gestionar pago/ })).pop());
    await screen.findByRole("heading", { name: "Resolver pago" });
    await waitFor(() => expect(screen.getByRole("button", { name: "Cerrar modal" })).toHaveFocus());
    fireEvent.change(screen.getByLabelText("Estado del pago"), { target: { value: "pagado" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));

    const paymentHeading = await screen.findByRole("heading", { name: "Resolver pago" });
    expect(paymentHeading).toBeInTheDocument();
    expect(screen.getByLabelText("Estado del pago")).toHaveValue("pagado");
    expect(screen.queryByText("La orden cambió en otro lugar. Cierra y vuelve a abrirla.")).not.toBeInTheDocument();
    expect(paymentHeading.closest('[role="dialog"]')).toContainElement(document.activeElement);
  }, 30000);

  it("renders assigned orders after a successful load", async () => {
    orderResponses.push(Promise.resolve({ data: [order("first")], error: null }));
    render(<PageQuote />);

    await waitFor(() => expect(screen.getByText("Cliente first")).toBeTruthy());
    expect(document.querySelector(".pq-workbench-body .ps-cards-grid")).toBeTruthy();
    expect(document.querySelector(".pd-metrics .pd-metric-card")).toBeTruthy();
    expect(document.querySelector(".pq-order-filter-groups")).toBeTruthy();
    expect(document.querySelectorAll(".pd-quick-filter-trigger").length).toBeGreaterThan(1);
    const metricLabels = [...document.querySelectorAll(".pq-metrics-grid .pd-metric-label")].map((label) => label.textContent.trim());
    expect(metricLabels).toEqual(["Órdenes asignadas", "Pendientes de pago", "Crédito pendiente", "Pagadas hoy"]);
    // The four metric cards fill the grid directly (the layout spacer was removed).
    expect(document.querySelector(".pq-metric-grid-spacer")).toBeNull();
    const metrics = [...document.querySelectorAll(".pq-metrics-grid > .pd-metric-card")];
    expect(metrics.map((metric) => metric.querySelector(".pd-metric-label")?.textContent.trim())).toEqual([
      "Órdenes asignadas", "Pendientes de pago", "Crédito pendiente", "Pagadas hoy",
    ]);
    expect(document.querySelector(".ps-order-card-header")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Órdenes recientes" })).toBeNull();
    expect(screen.getByRole("button", { name: "Mis órdenes" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Créditos" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cerrar sesión" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Notificaciones" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Mi Perfil" })).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByText("Cargando órdenes...")).toBeNull();
  });

  it("shows a centered search empty state in card and table views after a filter has no matches", async () => {
    orderResponses.push(Promise.resolve({ data: [order("search-empty")], error: null }));
    render(<PageQuote />);

    await screen.findByText("Cliente search-empty");
    fireEvent.change(screen.getByPlaceholderText("Buscar por cliente, factura, vendedor o descripción..."), {
      target: { value: "sin-coincidencias" },
    });

    let emptyState = await screen.findByText("No hay órdenes que coincidan con los filtros.");
    expect(emptyState.tagName).toBe("STRONG");
    expect(emptyState.closest(".acm-empty-state")).toBeInTheDocument();
    expect(emptyState.closest(".ps-cards-empty")).toBeInTheDocument();
    expect(emptyState.closest(".acm-empty-state").querySelector("svg[aria-hidden='true']")).toBeInTheDocument();

    fireEvent.click(screen.getByTitle("Vista de tabla"));

    emptyState = await screen.findByText("No hay órdenes que coincidan con los filtros.");
    expect(emptyState.tagName).toBe("STRONG");
    expect(emptyState.closest(".acm-empty-state")).toBeInTheDocument();
    expect(emptyState.closest("td.ps-table-empty")).toBeInTheDocument();
    expect(emptyState.closest(".acm-empty-state").querySelector("svg[aria-hidden='true']")).toBeInTheDocument();
  });

  it("shows every assigned order in the default card list and opens Credits from the header", async () => {
    orderResponses.push(Promise.resolve({ data: [order("one"), order("two"), order("three")], error: null }));
    render(<PageQuote />);

    await waitFor(() => expect(screen.getByText("Cliente one")).toBeTruthy());
    expect(screen.getByText("Cliente two")).toBeTruthy();
    expect(screen.getByText("Cliente three")).toBeTruthy();
    expect(document.querySelector(".ps-order-card-fields")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Créditos" }));
    expect(screen.getByRole("button", { name: "Créditos" })).toHaveAttribute("aria-current", "page");
  });

  it.each([
    ["returned Supabase errors", () => Promise.resolve({ data: null, error: new Error("permission denied") })],
    ["rejected Supabase queries", () => Promise.reject(new Error("network unavailable"))],
  ])("ends initial loading and offers retry after %s", async (_label, makeResponse) => {
    orderResponses.push(makeResponse());
    render(<PageQuote />);

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("No se pudieron cargar las órdenes de Caja");
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeTruthy();
    const counters = [...document.querySelectorAll(".pq-order-filter-groups > button strong")];
    expect(counters).toHaveLength(5);
    expect(counters.map((counter) => counter.textContent.trim())).toEqual(["—", "—", "—", "—", "—"]);
    expect(screen.queryByText("Cargando órdenes...")).toBeNull();
    expect(screen.queryByText("No hay órdenes asignadas actualmente.")).toBeNull();
  });

  it("preserves loaded rows after a failed refresh and replaces them on retry", async () => {
    orderResponses.push(Promise.resolve({ data: [order("old")], error: null }));
    render(<PageQuote />);
    await waitFor(() => expect(screen.getByText("Cliente old")).toBeTruthy());
    ordersTable();

    orderResponses.push(Promise.resolve({ data: null, error: new Error("temporary failure") }));
    fireEvent.click(screen.getByRole("button", { name: "Recargar" }));
    await screen.findByRole("alert");
    expect(screen.getByText("Cliente old")).toBeTruthy();
    expect(screen.queryByText("No hay órdenes que coincidan con los filtros.")).toBeNull();

    orderResponses.push(Promise.resolve({ data: [order("new")], error: null }));
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(screen.getByText("Cliente new")).toBeTruthy());
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByText("Cliente old")).toBeNull();
  });

  it("does not let an older response overwrite a newer request", async () => {
    const older = deferred();
    const newer = deferred();
    orderResponses.push(older.promise, newer.promise);
    render(<PageQuote />);
    await waitFor(() => expect(queryCalls.length).toBe(1));
    fireEvent.click(screen.getByRole("button", { name: "Recargar" }));
    await waitFor(() => expect(queryCalls.length).toBe(2));

    newer.resolve({ data: [order("latest")], error: null });
    await waitFor(() => expect(screen.getByText("Cliente latest")).toBeTruthy());
    older.resolve({ data: [order("stale")], error: null });
    await waitFor(() => expect(screen.queryByText("Cliente stale")).toBeNull());
    expect(screen.getByText("Cliente latest")).toBeTruthy();
  });

  it("records silent refresh failures without showing the initial spinner or rejecting", async () => {
    orderResponses.push(Promise.resolve({ data: [order("stable")], error: null }));
    render(<PageQuote />);
    await waitFor(() => expect(screen.getByText("Cliente stable")).toBeTruthy());
    ordersTable();

    orderResponses.push(Promise.reject(new Error("realtime fetch failed")));
    await expect(silentRefresh.current()).resolves.toBeUndefined();
    await screen.findByRole("alert");
    expect(screen.queryByText("Cargando órdenes...")).toBeNull();
    expect(screen.getByText("Cliente stable")).toBeTruthy();
  });
});

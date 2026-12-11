import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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
    rpc: vi.fn(async (name) => rpcResponses[name] ?? ({ data: null, error: null })),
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
  default: ({ open, onClose }) => open ? <div role="dialog" aria-label="mock-settlement"><button onClick={onClose}>Cerrar liquidación</button></div> : null,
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
  await within(modal).findByText("Comprobante de pago");
  const receipt = new File(["receipt"], "receipt.png", { type: "image/png" });
  fireEvent.change(modal.querySelector(".pfm-receipt-section input[type='file']"), { target: { files: [receipt] } });
  await waitFor(() => expect(within(modal).getByRole("button", { name: "Guardar cambios" })).toBeEnabled());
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
    tableResponses.accounts_receivable = [{
      id: "receivable-1", order_id: creditOrder.id, client_id: "credit-client", invoice_number: "FAC-KEY",
      status: "open", original_amount: 100, balance: 100, issued_at: "2026-12-01T10:00:00.000Z",
    }];
    render(<PageQuote />);

    await user.click(screen.getByRole("button", { name: "Créditos" }));
    await screen.findByText("Cliente crédito");
    const clientRow = screen.getByText("Cliente crédito").closest("tr");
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

    const reminderButton = screen.getByRole("button", { name: "Crear recordatorio para la factura FAC-KEY" });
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
  });

  it("clears paid-payment loading when receipt revalidation rejects", async () => {
    await openPaidPaymentModal("paid-validation-reject");
    paymentReceiptMocks.validate.mockRejectedValueOnce(new Error("receipt validation rejected"));

    fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("receipt validation rejected");
    expect(screen.getByRole("button", { name: "Guardar cambios" })).toBeEnabled();
  });

  it("clears paid-payment loading when receipt storage upload rejects", async () => {
    paymentReceiptMocks.upload.mockRejectedValueOnce(new Error("receipt upload rejected"));
    await openPaidPaymentModal("paid-upload-reject");

    fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("receipt upload rejected");
    expect(screen.getByRole("button", { name: "Guardar cambios" })).toBeEnabled();
  });

  it("clears paid-payment loading when guarded payment RPC rejects", async () => {
    await openPaidPaymentModal("paid-rpc-reject");
    rpcResponses.quote_set_order_payment = Promise.reject(new Error("payment RPC rejected"));

    fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("payment RPC rejected");
    expect(screen.getByRole("button", { name: "Guardar cambios" })).toBeEnabled();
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
    const paymentTrigger = await screen.findByRole("button", { name: /Gestionar pago/ });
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
    fireEvent.click(await screen.findByRole("button", { name: /Gestionar pago/ }));
    await screen.findByRole("heading", { name: "Resolver pago" });
    fireEvent.change(screen.getByLabelText("Estado del pago"), { target: { value: "pagado" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));

    const paymentHeading = await screen.findByRole("heading", { name: "Resolver pago" });
    expect(paymentHeading).toBeInTheDocument();
    expect(screen.getByLabelText("Estado del pago")).toHaveValue("pagado");
    expect(screen.queryByText("La orden cambió en otro lugar. Cierra y vuelve a abrirla.")).not.toBeInTheDocument();
    expect(paymentHeading.closest('[role="dialog"]')).toContainElement(document.activeElement);
  });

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
    const metricSpacer = document.querySelector(".pq-metric-grid-spacer");
    expect(metricSpacer).toHaveAttribute("aria-hidden", "true");
    expect(metricSpacer.textContent.trim()).toBe("");
    expect(metricSpacer.querySelectorAll("button, input, select, a")).toHaveLength(0);
    const metrics = [...document.querySelectorAll(".pq-metrics-grid > .pd-metric-card, .pq-metrics-grid > .pq-metric-grid-spacer")];
    expect(metrics.map((metric) => metric.classList.contains("pq-metric-grid-spacer") ? "spacer" : metric.querySelector(".pd-metric-label")?.textContent.trim())).toEqual([
      "Órdenes asignadas", "Pendientes de pago", "spacer", "Crédito pendiente", "Pagadas hoy",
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

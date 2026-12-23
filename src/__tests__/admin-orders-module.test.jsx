import { act, fireEvent, render, renderHook, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AdminOrdersModule from "../components/admin-orders/AdminOrdersModule";
import useAdminOrderFilters, { DEFAULT_ORDER_FILTERS } from "../hooks/useAdminOrderFilters";

const daysAgo = (days) => new Date(Date.now() - days * 86400000).toISOString();
const order = {
  id: "a1b2c3d4-0000-4000-8000-000000000000",
  client_name: "Cliente A",
  status: "in_Design",
  payment_status: "Pending_Payment",
  order_type: "orden 911",
  order_design_type: "INTERNAL_DESING",
  operational_status: "active",
  status_changed_at: daysAgo(9.5),
  seller_id: "v1",
  invoice_number: "F-10",
};
const counts = { in_progress: 8, overdue: 4, stalled: 7, blocked: 1, delivered: 6, all: 15, archived: 0 };

const actions = { onOpen: vi.fn(), onEdit: vi.fn(), onAdvanced: vi.fn(), onCancel: vi.fn(), onArchive: vi.fn() };
const renderOrders = (props = {}) => {
  const handlers = { onFiltersChange: vi.fn(), onFiltersReset: vi.fn(), onPageChange: vi.fn(), onRetry: vi.fn() };
  render(
    <AdminOrdersModule
      orders={[order]} total={1} counts={counts} loading={false} error={null} filters={DEFAULT_ORDER_FILTERS}
      page={1} totalPages={1} profiles={[{ id: "v1", name: "Vendedor 1" }]} clients={[]} userId="admin"
      getUserName={(profile) => profile.name} actions={actions} {...handlers} {...props}
    />,
  );
  return handlers;
};

describe("admin orders module", () => {
  beforeEach(() => vi.clearAllMocks());

  it("shows each tab with its counter and changes the view", () => {
    const { onFiltersChange } = renderOrders();

    expect(screen.getByRole("button", { name: /En curso\s*8/ })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: /Atrasadas\s*4/ }));
    expect(onFiltersChange).toHaveBeenCalledWith({ view: "overdue" });
  });

  it("shows why an order needs attention, and its actions do not open it", () => {
    renderOrders();
    for (const text of ["911", "9 días sin moverse", "Vendedor 1", "F-10"]) expect(screen.getByText(text)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Editar orden" }));
    expect(actions.onEdit).toHaveBeenCalledWith(order);
    expect(actions.onOpen).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText("Cliente A"));
    expect(actions.onOpen).toHaveBeenCalledWith(order);
  });

  it("does not offer to edit a blocked order", () => {
    renderOrders({ orders: [{ ...order, operational_status: "blocked" }] });
    expect(screen.getByText("Bloqueada")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Editar orden" })).not.toBeInTheDocument();
  });

  it("opens an order from a table row by click or keyboard, but not from its buttons", () => {
    renderOrders();
    fireEvent.click(screen.getByRole("button", { name: "Vista de tabla" }));
    const row = screen.getByRole("row", { name: /Ver detalles de la orden a1b2c3d4/ });

    fireEvent.click(within(row).getByRole("button", { name: "Editar orden" }));
    expect(actions.onOpen).not.toHaveBeenCalled();
    fireEvent.click(row);
    fireEvent.keyDown(row, { key: "Enter" });
    expect(actions.onOpen).toHaveBeenCalledTimes(2);
  });

  it("clears the filters without leaving the tab, and offers a retry on failure", () => {
    const { onFiltersReset } = renderOrders({ orders: [], filters: { ...DEFAULT_ORDER_FILTERS, view: "overdue", payment: "receivable" } });
    expect(screen.getByText("No hay órdenes que coincidan con los filtros.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Limpiar filtros" }));
    expect(onFiltersReset).toHaveBeenCalledWith({ view: "overdue" });
  });

  it("offers a retry when the list fails", () => {
    const { onRetry } = renderOrders({ orders: [], error: "Falló" });
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(onRetry).toHaveBeenCalled();
  });
});

describe("admin order filters", () => {
  it("returns to page one on every change and never combines a tab and a status that exclude each other", () => {
    const { result } = renderHook(() => useAdminOrderFilters());

    act(() => result.current.setPage(3));
    expect(result.current.request.page).toBe(3);
    act(() => result.current.changeFilters({ status: "in_Delivered" }));
    expect(result.current.request).toMatchObject({ page: 1, view: "all", status: "in_Delivered" });
    act(() => result.current.changeFilters({ view: "overdue" }));
    expect(result.current.request).toMatchObject({ view: "overdue", status: "all" });
    act(() => result.current.changeFilters({ status: "in_Design", client: "__no_client__" }));
    expect(result.current.request).toMatchObject({ view: "overdue", status: "in_Design", clientId: "", withoutClient: true });
  });
});

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AdminHomeModule from "../components/admin-home/AdminHomeModule";
import useOrdersRealtimeSync from "../hooks/useOrdersRealtimeSync";
import { adminApiFetch } from "../utils/adminApi";

vi.mock("../utils/adminApi", () => ({ adminApiFetch: vi.fn() }));
vi.mock("../hooks/useOrdersRealtimeSync", () => ({ default: vi.fn() }));

const order = { id: "a1b2c3d4-0000-4000-8000-000000000000", client_name: "Cliente A", status: "in_Quote" };
const summary = (extra = {}) => ({
  in_progress: 8, overdue: 4, stalled: 7,
  receivable: { total: 5, unpaid: 3, partial: 1, credit: 1 },
  stages: { Pending: 0, in_Design: 3, in_Quote: 2, in_Production: 2, in_Termination: 1, in_Completed: 1 },
  attention: { total: 9, items: [{ days_overdue: 1, days_stalled: 0, seller_name: "Vendedor 1", order }] },
  period: { key: "month", created: 14, delivered: 6, cancelled: 0, returned: 2 },
  ...extra,
});
const ok = (result) => ({ response: { ok: true }, result });

const renderHome = () => {
  const props = { userId: "admin-1", onOpenOrder: vi.fn(), onShowOrders: vi.fn() };
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><AdminHomeModule {...props} /></QueryClientProvider>);
  return props;
};

describe("AdminHomeModule", () => {
  beforeEach(() => { adminApiFetch.mockReset().mockResolvedValue(ok(summary())); });
  afterEach(() => vi.useRealTimers());

  it("opens the matching list from every card, stage and link", async () => {
    const { onShowOrders, onOpenOrder } = renderHome();

    fireEvent.click(await screen.findByRole("button", { name: /4\s*Atrasadas/ }));
    fireEvent.click(screen.getByRole("button", { name: /5\s*Por cobrar\s*3 sin pago · 1 parcial · 1 a crédito/ }));
    fireEvent.click(screen.getByRole("button", { name: /Terminación\s*1$/ }));
    fireEvent.click(screen.getByRole("button", { name: "Ver todas (9)" }));
    expect(onShowOrders.mock.calls).toEqual([
      [{ view: "overdue" }], [{ view: "all", payment: "receivable" }], [{ view: "all", status: "in_Termination" }], [{ view: "attention" }],
    ]);

    expect(screen.getByText("Atrasada 1 día")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Resolver la orden de Cliente A" }));
    expect(onOpenOrder).toHaveBeenCalledWith(order);
  });

  it("asks for the chosen period", async () => {
    renderHome();
    await screen.findByText("14");
    adminApiFetch.mockResolvedValue(ok(summary({ period: { key: "year", created: 230, delivered: 0, cancelled: 0, returned: 0 } })));

    fireEvent.click(screen.getByRole("button", { name: "Año" }));

    expect(await screen.findByText("230")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Este año" })).toBeInTheDocument();
    expect(adminApiFetch).toHaveBeenLastCalledWith("/api/admin", { action: "home-summary", period: "year" });
  });

  it("refreshes once for a burst of order changes", async () => {
    renderHome();
    await screen.findByText("14");
    adminApiFetch.mockResolvedValue(ok(summary({ in_progress: 9 })));
    vi.useFakeTimers();

    const { refreshOrders } = useOrdersRealtimeSync.mock.calls.at(-1)[0];
    refreshOrders();
    refreshOrders();
    await act(() => vi.advanceTimersByTimeAsync(4100));
    vi.useRealTimers();

    await waitFor(() => expect(screen.getByRole("button", { name: /9\s*En curso/ })).toBeInTheDocument());
    expect(adminApiFetch).toHaveBeenCalledTimes(2);
  });

  it("shows an error with a retry instead of zeros", async () => {
    adminApiFetch.mockResolvedValueOnce({ response: { ok: false, status: 500 }, result: { error: "x" } });
    renderHome();

    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.queryByText("0")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("14")).toBeInTheDocument();
  });

  it("says so when nothing needs attention", async () => {
    adminApiFetch.mockResolvedValue(ok(summary({ attention: { total: 0, items: [] } })));
    renderHome();
    expect(await screen.findByText("Ninguna orden está atrasada ni detenida.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Ver todas/ })).not.toBeInTheDocument();
  });
});

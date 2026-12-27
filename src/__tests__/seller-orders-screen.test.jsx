import { readFileSync } from "node:fs";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { prefetchSecureImage } from "../hooks/useSecureFileUrl";
import SellerOrders from "../components/seller/SellerOrders";
import { SELLER_FILTER_DEFAULTS } from "../utils/sellerOrderFilters";

vi.mock("../hooks/useSecureFileUrl", async (original) => ({ ...await original(), prefetchSecureImage: vi.fn() }));

const order = {
  id: "9f3a21b0-1111-4111-8111-111111111111",
  client_name: "Cliente de prueba",
  client_contact: "809-555-0100",
  seller_id: "seller-1",
  status: "Pending",
  payment_status: "Pending_Payment",
  order_design_type: "INTERNAL_DESING",
  tracking_token: "token",
  created_at: "2026-12-24T12:00:00.000Z",
};
const actor = { actorId: "seller-1", isSemiAdmin: false };
const noActions = () => [];

function setup(props = {}) {
  const spies = Object.fromEntries([
    "onSearchChange", "onFiltersChange", "onClear", "onViewModeChange", "onPageChange", "onRetry", "onCreate", "onAction",
  ].map((name) => [name, vi.fn()]));
  render(
    <SellerOrders
      orders={[order]} invoices={{ byOrder: {}, enabled: false }} total={1} page={1} totalPages={1}
      summary={{ total: 38, complete: true, pending: 4, inDesign: 5, inQuote: 6, returned: 2, unarchived: 32 }}
      loaded loading={false} error={null} search="" appliedSearch="" filters={SELLER_FILTER_DEFAULTS}
      viewMode="cards" clients={[]} reviews={{}} newOrders={{}} actor={actor} getOperationalActions={noActions} busy={false}
      {...spies} {...props}
    />
  );
  return spies;
}
const openMenu = () => fireEvent.click(screen.getByRole("button", { name: "Más acciones de la orden #9F3A21B0" }));

describe.each(["cards", "table"])("orders of Sales in %s", (viewMode) => {
  it("runs each button on its order without opening the detail", () => {
    const { onAction } = setup({ viewMode });
    for (const [name, key] of [
      ["Enviar a Diseño", "send_to_designer"],
      ["Copiar enlace de seguimiento, orden #9F3A21B0", "copy_link"],
      ["Editar, orden #9F3A21B0", "edit"],
      [/^Ver .*#9F3A21B0.*Cliente de prueba|^Ver .*Cliente de prueba.*#9F3A21B0/, "view"],
    ]) {
      onAction.mockClear();
      fireEvent.click(screen.getByRole("button", { name }));
      expect(onAction).toHaveBeenCalledOnce();
      expect(onAction).toHaveBeenCalledWith(expect.objectContaining({ key }), order);
    }
  });

  it("brings the Voucher when the pointer rests on an order, not when it only passes over", () => {
    vi.useFakeTimers();
    try {
      prefetchSecureImage.mockClear();
      setup({ viewMode, orders: [{ ...order, preview_image: "supabase://order-previews/orders/1/preview/v.png" }] });
      const open = screen.getByRole("button", { name: /^Ver .*Cliente de prueba/ });
      fireEvent.pointerOver(open);
      vi.advanceTimersByTime(50);
      fireEvent.pointerOver(document.querySelector(".ob-board"));
      vi.advanceTimersByTime(500);
      expect(prefetchSecureImage).not.toHaveBeenCalled();

      fireEvent.pointerOver(open);
      vi.advanceTimersByTime(500);
      fireEvent.pointerOver(screen.getByRole("button", { name: "Enviar a Diseño" }));
      vi.advanceTimersByTime(500);
      expect(prefetchSecureImage).toHaveBeenCalledOnce();
      expect(prefetchSecureImage).toHaveBeenCalledWith("supabase://order-previews/orders/1/preview/v.png");
    } finally {
      vi.useRealTimers();
    }
  });

  it("starts the menu with the detail and works with the keyboard", () => {
    const { onAction } = setup({ viewMode });
    openMenu();
    const items = screen.getAllByRole("menuitem").map((item) => item.textContent);
    expect(items[0]).toBe("Ver detalle");
    expect(items.at(-1)).toBe("Cancelar orden");
    expect(screen.getByRole("menuitem", { name: "Escribir por WhatsApp" })).toHaveAttribute("href", "https://wa.me/18095550100");
    expect(screen.getByRole("menuitem", { name: "Escribir por WhatsApp" })).toHaveAttribute("rel", "noopener noreferrer");

    expect(screen.getByRole("menuitem", { name: "Ver detalle" })).toHaveFocus();
    fireEvent.keyDown(document.activeElement, { key: "ArrowUp" });
    expect(screen.getByRole("menuitem", { name: "Cancelar orden" })).toHaveFocus();
    fireEvent.click(document.activeElement);
    expect(onAction).toHaveBeenCalledWith(expect.objectContaining({ key: "cancel" }), order);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();

    openMenu();
    fireEvent.keyDown(document.activeElement, { key: "Escape" });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Más acciones de la orden #9F3A21B0" })).toHaveFocus();
  });

  it("opens with a new order only on page 1 without filters", () => {
    const { onCreate } = setup({ viewMode });
    fireEvent.click(screen.getByRole("button", { name: /Crea una nueva orden/ }));
    expect(onCreate).toHaveBeenCalledOnce();
  });

  it.each([{ page: 2, totalPages: 2 }, { appliedSearch: "ana", search: "ana" }, { filters: { ...SELLER_FILTER_DEFAULTS, status: "Pending" } }])(
    "hides the new order with %j", (props) => {
      setup({ viewMode, ...props });
      expect(screen.queryByRole("button", { name: /Crea una nueva orden/ })).not.toBeInTheDocument();
    });

  it("marks a returned order and the changes made by Administración", () => {
    setup({ viewMode, orders: [{ ...order, return_reason: "Falta la medida" }], reviews: { [order.id]: { id: "r1" } } });
    expect(screen.getByText("Devuelta")).toHaveClass("is-returned");
    expect(screen.getByText("Cambió Administración")).toBeInTheDocument();
  });

  it("marks in green the one Administración gave them", () => {
    setup({ viewMode, newOrders: { [order.id]: { assigned_at: "2026-12-24T12:00:00Z" } } });
    expect(screen.getByText(/^Nueva/)).toBeInTheDocument();
  });

  it("announces the loading and shows no old order meanwhile", () => {
    setup({ viewMode, loading: true });
    expect(screen.getByRole("status")).toHaveTextContent("Cargando órdenes...");
    expect(screen.queryByText("Cliente de prueba")).not.toBeInTheDocument();
    expect(document.querySelector('.ob-board [aria-busy="true"]')).toBeInTheDocument();
  });

  it("stops a second click while an operation is running", () => {
    setup({ viewMode, busy: true });
    expect(screen.getByRole("button", { name: "Enviar a Diseño" })).toBeDisabled();
  });
});

describe("counters, filters and messages of Sales", () => {
  it("counts from the server and says nothing when the summary is incomplete", () => {
    setup();
    const counters = screen.getByRole("region", { name: /Resumen/ });
    expect(within(counters).getAllByRole("button").map((button) => button.querySelector("strong").textContent)).toEqual(["4", "5", "6", "2"]);
    expect(screen.getByRole("button", { name: "Archivadas 6" })).toBeInTheDocument();
  });

  it("does not show a partial count as if it were the real one", () => {
    setup({ summary: { total: 5000, complete: false, pending: 4 } });
    const counters = screen.getByRole("region", { name: /Resumen/ });
    expect(counters.querySelector("strong")).toHaveTextContent("—");
  });

  it("filters with a counter and removes the filter with the same one", () => {
    const first = setup();
    fireEvent.click(screen.getByRole("button", { name: /Devueltas.*Requieren/ }));
    expect(first.onFiltersChange).toHaveBeenCalledWith({ ...SELLER_FILTER_DEFAULTS, archive: "returned" });
  });

  it("goes back to every order when the active counter is pressed", () => {
    const { onFiltersChange } = setup({ filters: { ...SELLER_FILTER_DEFAULTS, status: "in_Design" } });
    const counter = screen.getByRole("button", { name: /En manos de Diseño/ });
    expect(counter).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(counter);
    expect(onFiltersChange).toHaveBeenCalledWith(SELLER_FILTER_DEFAULTS);
  });

  it("offers the late deliveries among the filters and removes each one from its chip", () => {
    const { onFiltersChange, onClear } = setup({ filters: { ...SELLER_FILTER_DEFAULTS, payment: "parcial" }, total: 12 });
    const filters = screen.getByRole("button", { name: "Filtros (1)" });
    fireEvent.click(filters);
    fireEvent.click(screen.getByRole("button", { name: "Entrega Todas" }));
    fireEvent.click(screen.getByRole("option", { name: "Atrasadas" }));
    expect(onFiltersChange).toHaveBeenLastCalledWith({ delivery: "overdue" });
    // The button says how many orders are left, closes the panel and gives the focus back.
    fireEvent.click(screen.getByRole("button", { name: "Ver 12 órdenes" }));
    expect(filters).toHaveAttribute("aria-expanded", "false");
    expect(filters).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "Quitar filtro Pago: Parcial" }));
    expect(onFiltersChange).toHaveBeenLastCalledWith({ payment: "all" });
    fireEvent.click(screen.getByRole("button", { name: "Quitar filtros" }));
    expect(onClear).toHaveBeenCalledOnce();
  });

  it("switches between cards and table", () => {
    const { onViewModeChange } = setup();
    const views = screen.getByRole("group", { name: "Forma de ver la lista" });
    expect(within(views).getByRole("button", { name: "Ver en cartas" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(within(views).getByRole("button", { name: "Ver en tabla" }));
    expect(onViewModeChange).toHaveBeenCalledWith("table");
  });

  it("says which orders the page shows, only with more than one page", () => {
    const { onPageChange } = setup({ page: 2, totalPages: 4, total: 38, orders: Array.from({ length: 12 }, (_, index) => ({ ...order, id: `${index}` })) });
    expect(screen.getByText("Mostrando 12 a 23 de 38 órdenes")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Página siguiente" }));
    expect(onPageChange).toHaveBeenCalledWith(3);
  });

  it.each([
    ["an error", { error: "x", orders: [] }, "No pudimos cargar tus órdenes", "Reintentar", "onRetry"],
    ["no orders yet", { orders: [], total: 0 }, "Aquí verás las órdenes que crees", "Crear la primera orden", "onCreate"],
    ["filters without results", { orders: [], filters: { ...SELLER_FILTER_DEFAULTS, date: "today", payment: "pagado" } }, "Ninguna orden cumple estos filtros", "Quitar filtros", "onClear"],
    ["nothing returned", { orders: [], filters: { ...SELLER_FILTER_DEFAULTS, archive: "returned" } }, "No tienes órdenes devueltas", "Ver todas las órdenes", "onClear"],
  ])("explains %s and what to do", (_name, props, title, button, spy) => {
    const spies = setup(props);
    expect(screen.queryByRole("navigation", { name: "Páginas de órdenes" })).not.toBeInTheDocument();
    fireEvent.click(within(screen.getByRole("heading", { name: title }).closest("section")).getByRole("button", { name: button }));
    expect(spies[spy]).toHaveBeenCalledOnce();
  });

  it("lets a search without results be cleared", () => {
    const { onSearchChange } = setup({ orders: [], search: "zzz", appliedSearch: "zzz" });
    expect(screen.getByRole("heading", { name: "No encontramos «zzz»" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Borrar búsqueda" }));
    expect(onSearchChange).toHaveBeenCalledWith("");
  });
});

describe("cards that fit side by side", () => {
  afterEach(() => vi.restoreAllMocks());

  it.each(["cards", "table"])("tells the page how many, and again when the window changes, in %s", (viewMode) => {
    const original = window.getComputedStyle.bind(window);
    let template = "300px 300px 300px 300px";
    vi.spyOn(window, "getComputedStyle").mockImplementation((element, ...rest) => (
      element.classList.contains("ob-cards--ruler") ? { gridTemplateColumns: template } : original(element, ...rest)
    ));
    const onCardColumnsChange = vi.fn();
    setup({ viewMode, onCardColumnsChange });
    expect(onCardColumnsChange.mock.calls).toEqual([[4]]);

    fireEvent(window, new Event("resize"));
    template = "340px 340px 340px 340px 340px 340px 340px";
    fireEvent(window, new Event("resize"));
    expect(onCardColumnsChange.mock.calls).toEqual([[4], [7]]);
  });

  it("answers one when the browser cannot measure, so the list never waits forever", () => {
    const onCardColumnsChange = vi.fn();
    vi.spyOn(window, "getComputedStyle").mockReturnValue({ gridTemplateColumns: "none" });
    setup({ onCardColumnsChange });
    expect(onCardColumnsChange).toHaveBeenCalledWith(1);
  });
});

describe("styles of the order board", () => {
  const css = readFileSync("src/components/workbench/orderboard/OrderBoard.css", "utf8");

  it("keeps to itself and respects people who reduce motion", () => {
    const rules = css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/@[^{;]+[{;]/g, "").match(/[^{}]+(?=\{)/g);
    const foreign = rules.map((rule) => rule.trim()).filter((rule) => !/^((:where\()?\.ob-|from$|to$|\d+%)/.test(rule));
    expect(foreign).toEqual([]);
    expect(css).toContain("prefers-reduced-motion: reduce");
  });
});

describe("the order that Sales has just created", () => {
  it.each(["cards", "table"])("is marked as new in %s, and the others are not", (viewMode) => {
    const other = { ...order, id: "7be0c914-1111-4111-8111-111111111111", client_name: "Otro cliente" };
    setup({ viewMode, orders: [order, other], createdId: order.id });
    expect([...document.querySelectorAll("[data-item-id]:has(.np-new-order-marker)")].map((item) => item.dataset.itemId)).toEqual([order.id]);
  });
});

describe("a list that receives an order", () => {
  const other = { ...order, id: "7be0c914-1111-4111-8111-111111111111", client_name: "Otro cliente" };
  const screenOf = (orders, inDesign, page = 1) => (
    <SellerOrders
      orders={orders} invoices={{ byOrder: {}, enabled: false }} total={40} page={page} totalPages={2}
      summary={{ total: 38, complete: true, pending: 4, inDesign, inQuote: 6, returned: 2, unarchived: 32 }}
      loaded loading={false} error={null} search="" appliedSearch="" filters={SELLER_FILTER_DEFAULTS}
      viewMode="cards" clients={[]} reviews={{}} newOrders={{}} actor={actor} getOperationalActions={noActions} busy={false}
    />
  );
  const slide = vi.fn();
  afterEach(() => { delete Element.prototype.animate; slide.mockClear(); });

  it("makes room for it, and raises only the counter that went up", () => {
    Element.prototype.animate = slide;
    const { rerender } = render(screenOf([other], 5));
    expect(document.querySelector(".is-up")).toBeNull();
    rerender(screenOf([order, other], 6));
    expect(slide.mock.contexts.map((item) => item.dataset.itemId)).toEqual([other.id]);
    expect([...document.querySelectorAll("strong .is-up")].map((number) => number.textContent)).toEqual(["6"]);
  });

  it("does not move anything when the page changes or an order leaves", () => {
    Element.prototype.animate = slide;
    const { rerender } = render(screenOf([order, other], 5));
    rerender(screenOf([other], 4));
    rerender(screenOf([order, other], 4, 2));
    expect(slide).not.toHaveBeenCalled();
    expect(document.querySelector(".is-up")).toBeNull();
  });
});

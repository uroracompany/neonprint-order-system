import { useState } from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../hooks/useSecureFileUrl", async (original) => ({ ...await original(), prefetchSecureImage: vi.fn() }));

import DesignerOrders from "../components/designer/DesignerOrders";
import { prefetchSecureImage } from "../hooks/useSecureFileUrl";
import { ME, makeDesignerOrder } from "../test-utils/designer-orders";

const ready = makeDesignerOrder({ id: "aaaaaaaa-1" });
const incomplete = makeDesignerOrder({ id: "bbbbbbbb-1", client_id: "c2", client_name: "Hotel Marea", preview_image: null });
const returned = makeDesignerOrder({ id: "cccccccc-1", client_name: "Óptica Sol", return_reason: "La medida no coincide", returned_to_designer_at: "2026-12-24" });
const button = (name) => screen.getByRole("button", { name });
const shown = () => screen.queryAllByRole("button", { name: /^Ver .*(Aurora|Marea|Sol)/ }).length;

// The page keeps what is written in the search.
function Screen(props) {
  const [search, setSearch] = useState("");
  return <DesignerOrders search={search} onSearchChange={setSearch} isSearching={false} {...props} />;
}

function setup(props = {}) {
  const spies = { onRetry: vi.fn(), onCreate: vi.fn(), onAction: vi.fn() };
  render(
    <Screen orders={[ready, incomplete, returned]} invoices={{ byOrder: {}, enabled: false }} userId={ME} loading={false} error={null} reviews={{}} newOrders={{}} edited={{}} busy={false} {...spies} {...props} />
  );
  return spies;
}
beforeEach(() => localStorage.clear());

describe("orders of Diseño", () => {
  it("says what each one lacks and runs its next step", () => {
    localStorage.setItem(`neonprint:list-view:designer-orders:${ME}`, "cards");
    const { onAction } = setup();
    expect(screen.getByText("Falta su factura")).toBeInTheDocument();
    expect(screen.getByText("Falta el voucher")).toBeInTheDocument();
    expect(screen.getByText("La medida no coincide")).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "Crear factura" })[0]);
    expect(onAction).toHaveBeenLastCalledWith(expect.objectContaining({ key: "invoice" }), expect.anything());
    fireEvent.click(button("Completar orden"));
    expect(onAction).toHaveBeenLastCalledWith(expect.objectContaining({ key: "view" }), incomplete);
    fireEvent.click(button("Abrir los archivos, orden #AAAAAAAA"));
    expect(onAction).toHaveBeenLastCalledWith(expect.objectContaining({ key: "files" }), ready);
    fireEvent.click(button("Más acciones de la orden #AAAAAAAA"));
    fireEvent.click(screen.getByRole("menuitem", { name: "Ver detalle" }));
    expect(onAction).toHaveBeenLastCalledWith(expect.objectContaining({ key: "view" }), ready);
  });

  it("filters with a counter, and shows all of them again when it is pressed twice", () => {
    setup();
    const counter = button(/Devueltas.*Requieren/);
    fireEvent.click(counter);
    expect(shown()).toBe(1);
    expect(counter).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(counter);
    expect(shown()).toBe(3);
  });

  it("tells a counter with nothing apart from a search without results", async () => {
    setup();
    fireEvent.click(button(/Pagadas.*Les falta/));
    expect(screen.getByText("Ninguna orden pagada te espera")).toBeInTheDocument();
    fireEvent.click(button(/Pagadas.*Les falta/));
    await act(async () => { fireEvent.change(screen.getByPlaceholderText(/Buscar cliente/), { target: { value: "nadie" } }); });
    expect(shown()).toBe(0);
    expect(screen.getByText(/«nadie»/)).toBeInTheDocument();
    fireEvent.click(button(/Borrar (la )?búsqueda/));
    expect(shown()).toBe(3);
  });

  it("invites to start when there are no orders, and to try again when they could not be read", () => {
    const { onCreate } = setup({ orders: [] });
    expect(screen.getByText("Aquí verás tus órdenes de Diseño")).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: /nueva orden|crear/i })[0]);
    expect(onCreate).toHaveBeenCalled();
  });

  it("offers to try again when the orders could not be read", () => {
    const { onRetry } = setup({ orders: [], error: new Error("Failed to fetch") });
    fireEvent.click(button("Reintentar"));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("marks the new orders and the ones that someone changed", () => {
    setup({ newOrders: { [ready.id]: true }, edited: { [incomplete.id]: 1 } });
    expect(screen.getByText("Editada")).toBeInTheDocument();
    expect(document.querySelectorAll(".np-new-order-marker")).toHaveLength(1);
  });

  it("remembers the view that was chosen", () => {
    setup();
    const views = () => within(screen.getByRole("group", { name: "Forma de ver la lista" }));
    const table = () => views().getByRole("button", { name: /tabla/i });
    fireEvent.click(table());
    cleanup();
    setup();
    expect(table()).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("columnheader", { name: "Archivos" })).toBeInTheDocument();
  });

  it("brings the voucher when the pointer rests on an order", () => {
    vi.useFakeTimers();
    try {
      setup();
      fireEvent.pointerOver(button(/^Ver .*Aurora/));
      vi.advanceTimersByTime(500);
      expect(prefetchSecureImage).toHaveBeenCalledWith(ready.preview_image);
    } finally {
      vi.useRealTimers();
    }
  });
});

import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import DesignerOrderTypeFilter, { DesignerQuickFilter } from "../components/orders/DesignerOrderTypeFilter";

describe("DesignerOrderTypeFilter", () => {
  it("opens a compact picker with Normal and 911 options", async () => {
    const user = userEvent.setup();
    render(<DesignerOrderTypeFilter value="all" onChange={vi.fn()} />);

    const trigger = screen.getByRole("button", { name: /tipo de orden/i });
    await user.click(trigger);

    const dialog = screen.getByRole("dialog", { name: "Tipo de orden" });
    expect(within(dialog).getByRole("button", { name: "Normal" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "911" })).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: "Todos los tipos" })).not.toBeInTheDocument();
  });

  it.each([
    ["Normal", "normal"],
    ["911", "911"],
  ])("selecting %s applies its filter and closes the picker", async (label, value) => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<DesignerOrderTypeFilter value="all" onChange={onChange} />);

    await user.click(screen.getByRole("button", { name: /tipo de orden/i }));
    await user.click(screen.getByRole("dialog", { name: "Tipo de orden" }).querySelector(`button[data-filter-value="${value}"]`));

    expect(onChange).toHaveBeenCalledWith(value);
    expect(screen.queryByRole("dialog", { name: "Tipo de orden" })).not.toBeInTheDocument();
  });

  it("allows clearing the selected type", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<DesignerOrderTypeFilter value="911" onChange={onChange} />);

    await user.click(screen.getByRole("button", { name: /911/i }));
    await user.click(screen.getByRole("button", { name: "Quitar filtro" }));

    expect(onChange).toHaveBeenCalledWith("all");
    expect(screen.queryByRole("dialog", { name: "Tipo de orden" })).not.toBeInTheDocument();
  });

  it("closes on Escape and when clicking outside", async () => {
    const user = userEvent.setup();
    render(<DesignerOrderTypeFilter value="all" onChange={vi.fn()} />);
    const trigger = screen.getByRole("button", { name: /tipo de orden/i });

    await user.click(trigger);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Tipo de orden" })).not.toBeInTheDocument();

    await user.click(trigger);
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("dialog", { name: "Tipo de orden" })).not.toBeInTheDocument();
  });
});

describe("DesignerQuickFilter", () => {
  const stateOptions = [
    { value: "all", label: "Todos los estados", triggerLabel: "Todos" },
    { value: "in_Design", label: "En Diseño", triggerLabel: "Diseño" },
    { value: "in_Quote", label: "Caja" },
    { value: "in_Production", label: "Producción" },
    { value: "in_Completed", label: "Completada" },
  ];

  it("shows existing status options and applies selection", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <DesignerQuickFilter
        prefix="Estado"
        heading="Estado de la orden"
        options={stateOptions}
        value="all"
        onChange={onChange}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Estado de la orden: Todos" }));
    const dialog = screen.getByRole("dialog", { name: "Estado de la orden" });
    await user.click(within(dialog).getByRole("button", { name: "Caja" }));

    expect(onChange).toHaveBeenCalledWith("in_Quote");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("renders client options in an internally scrollable panel and can reset to all", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const options = [
      { value: "all", label: "Todos los clientes", triggerLabel: "Todos" },
      { value: "client-1", label: "Cliente Uno" },
      { value: "client-2", label: "Cliente Dos" },
    ];
    const { container } = render(
      <DesignerQuickFilter
        prefix="Cliente"
        heading="Filtrar por cliente"
        options={options}
        value="client-1"
        onChange={onChange}
        scrollable
      />,
    );

    await user.click(screen.getByRole("button", { name: "Filtrar por cliente: Cliente Uno" }));
    const dialog = screen.getByRole("dialog", { name: "Filtrar por cliente" });
    expect(dialog.querySelector(".pd-quick-filter-options")).toHaveClass("is-scrollable");
    await user.click(within(dialog).getByRole("button", { name: "Todos los clientes" }));

    expect(onChange).toHaveBeenCalledWith("all");
    expect(container.querySelector(".pd-quick-filter-options.is-scrollable")).toBeNull();
  });
});

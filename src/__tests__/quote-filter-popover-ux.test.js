import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import DesignerOrderTypeFilter, { DesignerQuickFilter } from "../components/orders/DesignerOrderTypeFilter";

describe("viewportBounded quick-filter placement", () => {
  const initialViewport = { width: window.innerWidth, height: window.innerHeight };

  afterEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(window, "innerWidth", { configurable: true, value: initialViewport.width });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: initialViewport.height });
  });

  const setupMeasuredFilter = async ({ triggerRect, panelSize = { width: 248, height: 180 } }) => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 320 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 600 });
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function getRect() {
      if (this.classList.contains("pd-quick-filter-trigger")) return triggerRect;
      if (this.classList.contains("pd-quick-filter-popover")) return { ...panelSize, left: 0, top: 0, right: panelSize.width, bottom: panelSize.height, x: 0, y: 0, toJSON: () => ({}) };
      return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) };
    });

    const user = userEvent.setup();
    render(createElement(DesignerQuickFilter, {
      prefix: "Cliente",
      heading: "Filtrar por cliente",
      options: [{ value: "all", label: "Todos los clientes" }],
      value: "all",
      onChange: vi.fn(),
      viewportBounded: true,
    }));
    await user.click(screen.getByRole("button", { name: /filtrar por cliente/i }));
    return screen.getByRole("dialog", { name: "Filtrar por cliente" });
  };

  it("clamps a left-edge popover into the viewport and positions it below when space allows", async () => {
    const panel = await setupMeasuredFilter({
      triggerRect: { left: 2, top: 80, right: 152, bottom: 118, width: 150, height: 38, x: 2, y: 80, toJSON: () => ({}) },
    });

    expect(panel.style.position).toBe("fixed");
    expect(panel.style.left).toBe("16px");
    expect(panel.style.top).toBe("125px");
    expect(panel.dataset.placement).toBe("below");
  });

  it("clamps a right-edge popover and places it above when there is not enough room below", async () => {
    const panel = await setupMeasuredFilter({
      triggerRect: { left: 200, top: 462, right: 310, bottom: 500, width: 110, height: 38, x: 200, y: 462, toJSON: () => ({}) },
      panelSize: { width: 248, height: 220 },
    });

    expect(panel.style.left).toBe("56px");
    expect(panel.style.top).toBe("235px");
    expect(panel.dataset.placement).toBe("above");
  });

  it("recalculates its horizontal clamp after a captured scroll event", async () => {
    let triggerRect = { left: 10, top: 80, right: 160, bottom: 118, width: 150, height: 38, x: 10, y: 80, toJSON: () => ({}) };
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 320 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 600 });
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function getRect() {
      if (this.classList.contains("pd-quick-filter-trigger")) return triggerRect;
      if (this.classList.contains("pd-quick-filter-popover")) return { width: 248, height: 180, left: 0, top: 0, right: 248, bottom: 180, x: 0, y: 0, toJSON: () => ({}) };
      return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) };
    });
    const user = userEvent.setup();
    render(createElement(DesignerOrderTypeFilter, { value: "all", onChange: vi.fn(), viewportBounded: true }));
    await user.click(screen.getByRole("button", { name: /tipo de orden/i }));
    const panel = screen.getByRole("dialog", { name: "Tipo de orden" });
    expect(panel.style.left).toBe("16px");

    triggerRect = { ...triggerRect, left: 200, right: 310 };
    fireEvent.scroll(document);

    expect(panel.style.left).toBe("56px");

    Object.defineProperty(window, "innerWidth", { configurable: true, value: 500 });
    fireEvent(window, new Event("resize"));

    expect(panel.style.left).toBe("200px");
  });

  it("preserves the Designer default placement unless opted in", async () => {
    const user = userEvent.setup();
    render(createElement(DesignerOrderTypeFilter, { value: "all", onChange: vi.fn() }));
    await user.click(screen.getByRole("button", { name: /tipo de orden/i }));
    const panel = screen.getByRole("dialog", { name: "Tipo de orden" });
    expect(panel.className).not.toContain("is-viewport-bounded");
    expect(panel.style.position).toBe("");
  });
});

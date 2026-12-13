import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import DesignerOrderTypeFilter, { DesignerQuickFilter } from "../components/orders/DesignerOrderTypeFilter";

const quoteCss = readFileSync(resolve("src/css-components/page-quote.css"), "utf8");
const quotePage = readFileSync(resolve("src/pages/page-quote.jsx"), "utf8");
const designerPage = readFileSync(resolve("src/pages/page-designer.jsx"), "utf8");
const filterComponent = readFileSync(resolve("src/components/orders/DesignerOrderTypeFilter.jsx"), "utf8");

const getBlock = (source, selector) => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`${escaped}\\s*\\{([^}]*)\\}`).exec(source)?.[1] || "";
};

describe("Caja quick-filter popover UX", () => {
  it("stacks order-type choices and removes inherited tab dividers inside filter popovers", () => {
    const typeOptions = getBlock(quoteCss, '.pq-root .pq-order-filter-groups .pd-quick-filter-options[aria-label="Tipo de orden"]');
    const typeOptionFocus = getBlock(quoteCss, '.pq-root .pq-order-filter-groups .pd-quick-filter-options[aria-label="Tipo de orden"] button.pd-quick-filter-option:focus-visible');
    const optionDivider = getBlock(quoteCss, ".pq-root .pq-order-filter-groups .pd-quick-filter-popover button.pd-quick-filter-option::after");

    expect(typeOptions).toContain("grid-template-columns: minmax(0, 1fr);");
    expect(typeOptionFocus).toContain("outline: none;");
    expect(typeOptionFocus).toContain("box-shadow: inset 0 0 0 2px #38bdf8;");
    expect(optionDivider).toContain("content: none;");
    expect(optionDivider).toContain("display: none;");
  });

  it("wraps long option labels instead of clipping them", () => {
    const option = getBlock(quoteCss, ".pq-root .pq-order-filter-groups.pp-workbench-tabs .pd-quick-filter-popover button.pd-quick-filter-option");

    expect(option).toContain("white-space: normal;");
    expect(option).toContain("overflow-wrap: anywhere;");
    expect(option).toContain("overflow: visible;");
    expect(option).toContain("text-overflow: clip;");
  });

  it("uses correctly accented Spanish labels for the last 3 and 7 days", () => {
    expect(quotePage).toContain('{ value: "3days", label: "Últimos 3 días" }');
    expect(quotePage).toContain('{ value: "7days", label: "Últimos 7 días" }');
    expect(quotePage).not.toContain("�ltimos");
    expect(quotePage).not.toContain("d�as");
  });

  it("opts all seven Caja quick filters into viewport-safe placement while Designer stays at the default", () => {
    const quoteFilters = quotePage.slice(quotePage.indexOf("<DesignerOrderTypeFilter", quotePage.indexOf("pq-order-filter-groups")));
    expect(quoteFilters.match(/viewportBounded/g)).toHaveLength(7);
    expect(designerPage).not.toContain("viewportBounded");
    expect(filterComponent).toContain("viewportBounded = false");
  });
});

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

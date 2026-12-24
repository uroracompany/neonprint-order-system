import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Icons } from "../utils/icons";
import OrderWorkbenchCard, { WorkbenchCardActions, WorkbenchCardField, WorkbenchCreateTile } from "../components/workbench/OrderWorkbenchCard";
import WorkbenchCard from "../components/workbench/WorkbenchCard";
import WorkbenchSectionNav from "../components/workbench/WorkbenchSectionNav";
import WorkbenchTopbar from "../components/workbench/WorkbenchTopbar";
import BoardHeader from "../components/workbench/orderboard/BoardHeader";
import WorkbenchFilters from "../components/workbench/WorkbenchFilters";
import { WorkbenchMetricCard, WorkbenchOrderCardsSkeleton, WorkbenchOrdersLoadError } from "../components/workbench/WorkbenchPrimitives";
import { WorkbenchDetailTabs, WorkbenchNextActionBanner, WorkbenchTabPanel } from "../components/workbench/WorkbenchDetailParts";
import { useState } from "react";

// Stage 1A of plan 20261216-seller-semiadmin-admin-modules: the Designer's workbench pieces become shared components
// so Sales can use the same look. These tests render them the way a module composes them.

afterEach(cleanup);

const order = { id: "934802ad-9359-4418-b51a-146bad8c7e52", client_name: "Cliente Demo Uno", status: "in_Design" };

describe("OrderWorkbenchCard", () => {
  it("shows client, status and the upper-case order code, with the module's badges, fields and actions", () => {
    const onOpen = vi.fn();
    const onView = vi.fn();
    const onArchive = vi.fn();
    render(
      <OrderWorkbenchCard
        order={order}
        onOpen={onOpen}
        orderType="911"
        badges={<span>Devuelta</span>}
        fields={<WorkbenchCardField icon={Icons.Package} label="Tipo"><span>911</span></WorkbenchCardField>}
        actions={(
          <WorkbenchCardActions onView={onView} viewButtonProps={{ "data-designer-order-open": order.id }}>
            <button type="button" aria-label="Archivar orden" onClick={(event) => { event.stopPropagation(); onArchive(); }} />
          </WorkbenchCardActions>
        )}
      />,
    );

    expect(screen.getByText("Cliente Demo Uno")).toHaveAttribute("title", "Cliente Demo Uno");
    expect(screen.getByText("Orden #934802AD")).toBeInTheDocument();
    expect(screen.getByText("Devuelta")).toBeInTheDocument();
    expect(screen.getByText("Tipo")).toHaveClass("ps-order-card-field-label");
    expect(document.querySelector(".ps-order-card")).toHaveAttribute("data-order-type", "911");
    expect(document.querySelectorAll(".ps-order-card-icon")).toHaveLength(3);
    expect(document.querySelectorAll(".ps-order-card-status-item .ps-order-card-icon")).toHaveLength(0);

    const view = screen.getByRole("button", { name: "Ver orden" });
    expect(view).toHaveAttribute("data-designer-order-open", order.id);
    fireEvent.click(view);
    expect(onView).toHaveBeenCalledTimes(1);
    expect(onOpen).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Archivar orden" }));
    expect(onArchive).toHaveBeenCalledTimes(1);
    expect(onOpen).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText("Cliente Demo Uno"));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("falls back to 'Sin cliente' when the order has no client name", () => {
    render(<OrderWorkbenchCard order={{ id: order.id, status: "pending" }} />);
    expect(screen.getByText("Sin cliente")).toBeInTheDocument();
  });

  it("offers the create tile", () => {
    const onCreate = vi.fn();
    render(<WorkbenchCreateTile onCreate={onCreate} />);
    fireEvent.click(screen.getByRole("button", { name: /Crear orden/ }));
    expect(onCreate).toHaveBeenCalledTimes(1);
  });
});

// ADR 0008 stage 4: the base card every section fills (Caja orders and the Créditos client card).
describe("WorkbenchCard", () => {
  it("renders the Caja form: article, heading fields, notices and a section main action", () => {
    const onClick = vi.fn();
    const onSettle = vi.fn();
    render(
      <WorkbenchCard className="pq-credit-client-card" onClick={onClick} title="Zeta" status={<span>Por cobrar</span>} idLabel="2 facturas a crédito"
        badges={<span>Hace 40 días</span>}
        fields={<WorkbenchCardField section="pq" icon={Icons.Receipt} label="Por cobrar"><span>2 facturas</span></WorkbenchCardField>}
        notices={<div className="pq-credit-card-notices">1 factura no se puede saldar</div>}
        actionsClassName="pq-credit-card-footer"
        actions={<WorkbenchCardActions section="pq" buttonsClassName="pq-credit-card-icons" primary={<button type="button" onClick={onSettle}>Saldar (1)</button>}><button type="button">Recordatorio</button></WorkbenchCardActions>}
      />,
    );
    const card = screen.getByRole("article");
    expect(card).toHaveClass("ps-order-card", "pq-credit-client-card");
    expect(card).not.toHaveAttribute("data-order-type");
    expect(card.querySelector(".ps-order-card-client-name")).toHaveTextContent("Zeta");
    expect(card.querySelector(".ps-order-card-id")).toHaveTextContent("2 facturas a crédito");
    expect(card.querySelector(".ps-order-card-field-heading .ps-order-card-icon")).not.toBeNull();
    expect(card.querySelector(".ps-order-card-fields + .pq-credit-card-notices + .ps-order-card-actions.pq-credit-card-footer")).not.toBeNull();
    expect(screen.queryByRole("button", { name: "Ver orden" })).not.toBeInTheDocument();
    expect(card.querySelector(".ps-order-card-action-buttons.pq-credit-card-icons")).toHaveTextContent("Recordatorio");
    fireEvent.click(screen.getByRole("button", { name: "Saldar (1)" }));
    expect(onSettle).toHaveBeenCalledTimes(1);
  });

  it("keeps the Caja view label as plain text and Diseño's wrapped, both stopping the card click", () => {
    const onOpen = vi.fn();
    const onView = vi.fn();
    const { rerender } = render(<OrderWorkbenchCard as="article" order={{ id: "abcdef123456", client_name: "Ana", status: "en_caja" }} onOpen={onOpen}
      actions={<WorkbenchCardActions section="pq" onView={onView} />} />);
    const view = screen.getByRole("button", { name: "Ver orden" });
    expect(screen.getByRole("article")).toHaveAttribute("data-order-type", "normal");
    expect(view.querySelector(".ps-order-card-view-label")).toBeNull();
    fireEvent.click(view);
    expect(onView).toHaveBeenCalledTimes(1);
    expect(onOpen).not.toHaveBeenCalled();
    rerender(<OrderWorkbenchCard order={{ id: "abcdef123456", client_name: "Ana", status: "en_caja" }} onOpen={onOpen}
      actions={<WorkbenchCardActions onView={onView} />} />);
    expect(screen.queryByRole("article")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ver orden" }).querySelector(".ps-order-card-view-label")).toHaveTextContent("Ver orden");
  });
});

describe("WorkbenchSectionNav", () => {
  it("marks the active section and reports the chosen one", () => {
    const onSectionChange = vi.fn();
    const sections = [{ id: "home", label: "Inicio" }, { id: "orders", label: "Órdenes" }];
    render(<WorkbenchSectionNav sections={sections} activeSection="home" onSectionChange={onSectionChange} label="Secciones de administración" />);
    expect(screen.getByRole("navigation", { name: "Secciones de administración" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Inicio" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("button", { name: "Órdenes" })).not.toHaveAttribute("aria-current");
    fireEvent.click(screen.getByRole("button", { name: "Órdenes" }));
    expect(onSectionChange).toHaveBeenCalledWith("orders");
  });
});

describe("WorkbenchTopbar", () => {
  it("renders the title, date, module buttons and the standard actions", () => {
    const onNewOrder = vi.fn();
    const onRefresh = vi.fn();
    const onLogout = vi.fn();
    render(
      <WorkbenchTopbar title="Diseño — Ana" dateLabel="miércoles, 16 de diciembre de 2026" onNewOrder={onNewOrder} onRefresh={onRefresh} onLogout={onLogout} notifications={<button type="button">Campana</button>}>
        <button type="button">Mi perfil</button>
      </WorkbenchTopbar>,
    );
    expect(screen.getByText("Diseño — Ana")).toHaveClass("pd-page-title");
    expect(screen.getByText("miércoles, 16 de diciembre de 2026")).toHaveClass("pd-page-date");
    fireEvent.click(screen.getByRole("button", { name: "Nueva orden" }));
    fireEvent.click(screen.getByRole("button", { name: "Recargar" }));
    fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));
    expect([onNewOrder, onRefresh, onLogout].every((fn) => fn.mock.calls.length === 1)).toBe(true);
    expect(screen.getByRole("button", { name: "Mi perfil" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Campana" })).toBeInTheDocument();
  });

  it("omits the actions a module does not provide", () => {
    render(<WorkbenchTopbar title="Solo lectura" dateLabel="hoy" />);
    expect(screen.queryByRole("button", { name: "Nueva orden" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Recargar" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cerrar sesión" })).not.toBeInTheDocument();
  });
});

describe("BoardHeader", () => {
  it("shows who works in the section and runs each button", () => {
    const run = { create: vi.fn(), client: vi.fn(), refresh: vi.fn(), logout: vi.fn() };
    render(
      <BoardHeader
        title="Ventas"
        person="Ana"
        dateLabel="jueves, 24 de diciembre"
        actions={[
          { label: "Nueva orden", icon: "plus", primary: true, onClick: run.create },
          { label: "Agregar cliente", icon: "user", onClick: run.client },
        ]}
        onRefresh={run.refresh}
        onLogout={run.logout}
        notifications={<button type="button">Campana</button>}
      />,
    );
    expect(screen.getByRole("heading", { level: 1, name: "Ventas" })).toBeInTheDocument();
    expect(screen.getByRole("banner")).toHaveTextContent("Ana · jueves, 24 de diciembre");
    for (const name of ["Nueva orden", "Agregar cliente", "Recargar", "Cerrar sesión"]) {
      fireEvent.click(screen.getByRole("button", { name }));
    }
    expect(Object.values(run).every((fn) => fn.mock.calls.length === 1)).toBe(true);
    expect(screen.getByRole("button", { name: "Campana" })).toBeInTheDocument();
  });

  it("leaves out the tools a section does not have", () => {
    render(<BoardHeader title="Solo lectura" person="Ana" dateLabel="hoy" />);
    expect(screen.queryAllByRole("button")).toEqual([]);
  });
});

describe("Workbench primitives", () => {
  it("renders a metric card, the card skeletons and the load error with retry", () => {
    const onRetry = vi.fn();
    render(
      <>
        <WorkbenchMetricCard label="Órdenes activas" value={8} sub="Asignadas a tu bandeja" accentIdx={1} />
        <WorkbenchOrderCardsSkeleton count={3} />
        <WorkbenchOrdersLoadError onRetry={onRetry} />
      </>,
    );
    expect(screen.getByText("Órdenes activas")).toHaveClass("pd-metric-label");
    expect(document.querySelectorAll(".pd-order-card-skeleton")).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

function TabsHarness({ initial = "information" }) {
  const [active, setActive] = useState(initial);
  return (
    <>
      <WorkbenchDetailTabs tabs={[["information", "Información"], ["files", "Archivos (2)"], ["history", "Historial"]]} activeTab={active} onChange={setActive} idPrefix="t" />
      <WorkbenchTabPanel tab="information" activeTab={active} idPrefix="t"><p>Datos</p></WorkbenchTabPanel>
      <WorkbenchTabPanel tab="files" activeTab={active} idPrefix="t" keepMounted><p>Subida en curso</p></WorkbenchTabPanel>
      <WorkbenchTabPanel tab="history" activeTab={active} idPrefix="t"><p>Historial de la orden</p></WorkbenchTabPanel>
    </>
  );
}

describe("Workbench detail parts", () => {
  it("moves between tabs with the arrow keys and links each tab to its panel", () => {
    render(<TabsHarness />);
    const info = screen.getByRole("tab", { name: "Información" });
    expect(info).toHaveAttribute("aria-selected", "true");
    expect(document.getElementById(info.getAttribute("aria-controls"))).toHaveTextContent("Datos");

    fireEvent.keyDown(info, { key: "ArrowRight" });
    expect(screen.getByRole("tab", { name: "Archivos (2)" })).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(screen.getByRole("tab", { name: "Archivos (2)" }), { key: "End" });
    expect(screen.getByRole("tab", { name: "Historial" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Historial de la orden")).toBeVisible();
    fireEvent.keyDown(screen.getByRole("tab", { name: "Historial" }), { key: "ArrowRight" });
    expect(info).toHaveAttribute("aria-selected", "true");
  });

  it("renders inactive panels empty, except one kept mounted (an upload must survive a tab change)", () => {
    render(<TabsHarness />);
    expect(screen.queryByText("Historial de la orden")).not.toBeInTheDocument();
    expect(screen.getByText("Subida en curso")).toBeInTheDocument();
    expect(screen.getByText("Subida en curso").closest("[role='tabpanel']")).toHaveAttribute("hidden");
  });

  it("shows the next action with its tone, and the button only when there is something to run", () => {
    const onRun = vi.fn();
    const action = { id: "returned", tone: "warning", title: "Caja devolvió la orden", detail: "Motivo: falta el logo", cta: { label: "Enviar a caja" } };
    const { rerender } = render(<WorkbenchNextActionBanner action={action} onRun={onRun} ctaLabel="Regresar a Caja" />);
    const banner = screen.getByRole("status", { name: "Siguiente acción de la orden" });
    expect(banner).toHaveAttribute("data-next-action", "returned");
    expect(banner).toHaveClass("is-warning");
    fireEvent.click(screen.getByRole("button", { name: "Regresar a Caja" }));
    expect(onRun).toHaveBeenCalledTimes(1);

    rerender(<WorkbenchNextActionBanner action={{ ...action, tone: "danger" }} />);
    expect(screen.getByRole("alert", { name: "Siguiente acción de la orden" })).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();

    rerender(<WorkbenchNextActionBanner action={null} />);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("WorkbenchFilters", () => {
  const categories = [
    { id: "all", label: "Todas", icon: Icons.Clipboard, count: 12 },
    { id: "returned", label: "Devueltas", icon: Icons.ArrowLeft, count: 1 },
  ];

  it("searches, counts results, switches category and renders the module's own filters after the categories", () => {
    const onSearchChange = vi.fn();
    const onCategoryChange = vi.fn();
    const onClear = vi.fn();
    render(
      <WorkbenchFilters search="Demo" onSearchChange={onSearchChange} resultCount={1} showClear onClear={onClear}
        categories={categories} activeCategory="all" onCategoryChange={onCategoryChange}>
        <button type="button">Estado: Todos</button>
      </WorkbenchFilters>,
    );
    expect(screen.getByText(/1 resultado$/)).toBeInTheDocument();
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "Uno" } });
    expect(onSearchChange).toHaveBeenLastCalledWith("Uno");
    fireEvent.click(screen.getByRole("button", { name: "Limpiar búsqueda" }));
    expect(onSearchChange).toHaveBeenLastCalledWith("");
    fireEvent.click(screen.getByRole("button", { name: "Limpiar filtros" }));
    expect(onClear).toHaveBeenCalledTimes(1);

    const all = screen.getByRole("button", { name: /Todas/ });
    expect(all).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: /Devueltas/ }));
    expect(onCategoryChange).toHaveBeenCalledWith("returned");

    const group = screen.getByRole("group", { name: "Categorías de órdenes" });
    const buttons = [...group.querySelectorAll("button")].map((button) => button.textContent);
    expect(buttons.at(-1)).toBe("Estado: Todos");
  });

  it("shows skeleton counters while loading and a dash after a failed load", () => {
    const { rerender } = render(<WorkbenchFilters search="" onSearchChange={() => {}} resultCount={0} categories={categories} activeCategory="all" onCategoryChange={() => {}} countsPending />);
    expect(document.querySelectorAll(".pd-skeleton-counter")).toHaveLength(2);
    expect(screen.getByText(/0 resultados$/)).toBeInTheDocument();
    rerender(<WorkbenchFilters search="" onSearchChange={() => {}} resultCount={0} categories={categories} activeCategory="all" onCategoryChange={() => {}} countsFailed />);
    expect(screen.getAllByText("—")).toHaveLength(2);
    expect(screen.queryByRole("button", { name: "Limpiar filtros" })).not.toBeInTheDocument();
  });

  // ADR 0008 stage 3: one filter bar that adapts to each section.
  it("lays out Diseño/Ventas with a toolbar row and a separate category row", () => {
    render(<WorkbenchFilters search="" onSearchChange={() => {}} resultCount={2} categories={categories} activeCategory="all" onCategoryChange={() => {}} />);
    const bar = document.querySelector(".pp-filters");
    const toolbar = bar.querySelector(":scope > .pd-filter-toolbar-row");
    expect(toolbar.querySelector(".pp-filter-search")).not.toBeNull();
    expect(toolbar.querySelector(".pp-filters-count svg")).toHaveAttribute("aria-hidden", "true");
    expect(bar.querySelector(":scope > .pd-filter-switch-row > .pp-workbench-tabs")).not.toBeNull();
    expect(bar.querySelector(".pd-filter-switch-row .pp-filters-count")).toBeNull();
  });

  it("adapts to Caja: section classes, its own counter text, and a compact bar without counter", () => {
    const { rerender } = render(
      <WorkbenchFilters section="pq" className="pq-designer-filters pq-credit-filters" search="" onSearchChange={() => {}}
        searchLabel="Buscar créditos" searchInputClassName="pq-credit-search-input" countIcon={false} countLive countContent="3 clientes"
        categoriesClassName="pq-order-filter-groups" categoriesLabel="Clientes por estado de crédito" categories={categories}
        activeCategory="all" onCategoryChange={() => {}} countsPending />,
    );
    const bar = document.querySelector(".pp-filters");
    expect(bar).toHaveClass("pq-designer-filters", "pq-credit-filters");
    expect(bar.querySelector(":scope > .pd-search-row .pp-filters-count")).toHaveTextContent("3 clientes");
    expect(bar.querySelector(".pp-filters-count")).toHaveAttribute("aria-live", "polite");
    expect(bar.querySelector(".pp-filters-count svg")).toBeNull();
    expect(screen.getByRole("searchbox", { name: "Buscar créditos" })).toHaveClass("pq-credit-search-input");
    expect(bar.querySelector(".pd-filter-switch-row")).toBeNull();
    expect(screen.getByRole("group", { name: "Clientes por estado de crédito" })).toHaveClass("pq-order-filter-groups", "pp-workbench-tabs");
    expect(document.querySelectorAll(".pq-skeleton-counter")).toHaveLength(2);

    rerender(
      <WorkbenchFilters section="pq" compact className="pq-credit-detail-filters" search="FAC" onSearchChange={() => {}}
        searchLabel="Buscar factura u orden" categories={categories} activeCategory="all" onCategoryChange={() => {}} />,
    );
    const compact = document.querySelector(".pp-filters");
    expect(compact.querySelector(":scope > .pp-filter-search")).not.toBeNull();
    expect(compact.querySelector(".pp-filters-count")).toBeNull();
    expect(compact.querySelector(".pd-search-row")).toBeNull();
    expect(screen.getByRole("button", { name: "Limpiar búsqueda" })).toBeInTheDocument();
  });
});

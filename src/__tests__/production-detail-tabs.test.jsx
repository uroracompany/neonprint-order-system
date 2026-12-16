import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OrderDetailModal } from "../pages/page-production.jsx";
import { ORDER_STATUS, PRODUCTION_FILE_STATUS } from "../utils/constants";

const rpcMock = vi.hoisted(() => ({ handler: null }));

vi.mock("../../supabaseClient", () => ({
  supabase: {
    rpc: vi.fn((name, args) => Promise.resolve(rpcMock.handler?.(name, args) ?? { data: [], error: null })),
    // Chainable query builder: eq/is/in/order all keep chaining and the chain resolves to an empty result.
    from: vi.fn(() => {
      const chain = {};
      ["select", "eq", "is", "in", "order"].forEach((method) => { chain[method] = vi.fn(() => chain); });
      chain.then = (resolve, reject) => Promise.resolve({ data: [], error: null }).then(resolve, reject);
      return chain;
    }),
  },
}));

vi.mock("../hooks/useOrderParticipation", () => ({
  useOrderParticipation: () => ({ timeline: [], loading: false, error: null }),
}));

vi.mock("../components/ui/SecureImage", () => ({
  SecureImageGallery: () => null,
}));

const order = {
  id: "12345678-1234-1234-1234-123456789abc",
  created_at: "2026-06-11T10:00:00.000Z",
  updated_at: "2026-06-11T10:00:00.000Z",
  status: ORDER_STATUS.IN_PRODUCTION,
  payment_status: "pagado",
  client_name: "Cliente Demo",
  description: "Orden demo",
  order_type: "normal",
  preview_image: "https://example.com/voucher.png",
  order_production_files: [{
    id: "file-1",
    url: "https://example.com/file-1.pdf",
    filename: "file-1.pdf",
    production_area_code: "ploteo",
    status: PRODUCTION_FILE_STATUS.IN_PRODUCTION,
  }],
};

const renderModal = (props = {}) => render(
  <OrderDetailModal onClose={() => {}} order={order} producerRole="ploteo_producer" {...props} />,
);

describe("detalle de Producción con pestañas", () => {
  afterEach(() => { rpcMock.handler = null; });

  it("muestra las pestañas Información, Archivos e Historial de la orden", () => {
    renderModal();

    const tabs = screen.getAllByRole("tab").map((tab) => tab.textContent);
    expect(tabs).toEqual(["Información", "Archivos (1)", "Historial de la orden"]);
    expect(screen.getByRole("tab", { name: "Información" })).toHaveAttribute("aria-selected", "true");
  });

  it("abre en Información con el voucher, Estado y Detalles del Trabajo arriba y el resto debajo", () => {
    renderModal();

    const panel = screen.getByRole("tabpanel", { name: "Información" });
    const top = panel.querySelector(".pp-info-top");
    const voucher = screen.getByRole("region", { name: "Voucher de la orden" });
    const side = top.querySelector(".pp-info-top__side");

    expect(top).toContainElement(voucher);
    // Right of the voucher: only Detalles del Trabajo (Estado moved to the header, Sistema removed).
    expect(Array.from(side.children).map((node) => node.className)).toEqual([
      expect.stringContaining("pp-work-details-card"),
    ]);
    // Then Progreso del equipo (full width); the client data now lives inside Detalles del Trabajo.
    const order = [
      voucher,
      side.querySelector(".pp-work-details-card"),
      panel.querySelector(".pp-team-progress-card"),
    ];
    order.forEach((node, index) => {
      expect(node).toBeInTheDocument();
      if (index > 0) expect(order[index - 1].compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });
    expect(panel.querySelector(".pp-team-progress-card").closest(".pp-info-top")).toBeNull();
    expect(panel.querySelector(".pp-client-info-card")).toBeNull();
    expect(screen.queryByText("Información del Cliente")).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Archivos de la orden" })).not.toBeInTheDocument();
  });

  it("muestra el estado en el header y no repite estado, ID, material ni información del sistema", () => {
    renderModal({ order: { ...order, price: 1500, material: "Vinil" } });
    const panel = screen.getByRole("tabpanel", { name: "Información" });

    expect(document.querySelector(".pp-production-detail-title-row")).toHaveTextContent(/Orden #12345678/);
    expect(document.querySelector(".pp-production-detail-title-row .pp-badge, .pp-production-detail-title-row [class*='badge']")).toBeInTheDocument();
    expect(panel.querySelector(".pp-modal-status-card")).toBeNull();
    expect(panel.querySelector(".pp-system-info-card")).toBeNull();
    expect(screen.queryByText("Información del Sistema")).not.toBeInTheDocument();
    expect(screen.queryByText("ID Orden")).not.toBeInTheDocument();
    expect(screen.queryByText("Material")).not.toBeInTheDocument();
    expect(screen.getAllByText("Fecha de Creación")).toHaveLength(1);
    expect(screen.queryByText("Creada")).not.toBeInTheDocument();
    expect(panel.querySelector(".pp-work-details-card")).toHaveTextContent("RD$ 1,500");
  });

  it("agrupa cliente, vendedor, tipo y fecha en Detalles del Trabajo en una rejilla de dos columnas", () => {
    renderModal();
    const details = screen.getByRole("tabpanel", { name: "Información" }).querySelector(".pp-work-details-card");
    const grid = details.querySelector(".pp-details-grid");

    expect(grid).toBeInTheDocument();
    // The fixture has no seller_id, so the origin row reads "Creada por" (F2-04).
    ["Cliente", "Creada por", "Tipo de Orden", "Fecha de Creación"].forEach((label) => {
      expect(grid).toHaveTextContent(label);
    });
    expect(details).toHaveTextContent("Cliente Demo");
    expect(details).toHaveTextContent("Normal");
    expect(readFileSync(resolve("src/css-components/page-production.css"), "utf8"))
      .toMatch(/\.pp-details-grid\s*\{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/s);
  });

  it("abre el visor centrado al hacer clic en el voucher", () => {
    renderModal();

    fireEvent.load(screen.getByAltText("Voucher de la orden"));
    fireEvent.click(screen.getByRole("button", { name: "Ver voucher en grande" }));

    expect(document.querySelector(".designer-asset-review-drawer.is-centered")).toBeInTheDocument();
  });

  it("no repite el voucher dentro de la pestaña Archivos", () => {
    renderModal();
    fireEvent.click(screen.getByRole("tab", { name: /^Archivos/ }));

    expect(screen.getByRole("tab", { name: /^Archivos/ })).toHaveAttribute("aria-selected", "true");
    const files = screen.getByRole("region", { name: "Archivos de la orden" });
    expect(files).toBeInTheDocument();
    expect(files).toHaveTextContent("1 archivo");
    expect(screen.queryByText("Archivos Adjuntos")).not.toBeInTheDocument();
    expect(screen.queryByText("Diseño del cliente")).not.toBeInTheDocument();
    expect(files.closest(".pp-files-section")).toBeNull();
    expect(screen.queryByRole("img", { name: "Voucher de la orden" })).not.toBeInTheDocument();
  });

  it("muestra el historial de traspasos en la pestaña Historial de la orden", () => {
    renderModal();
    fireEvent.click(screen.getByRole("tab", { name: "Historial de la orden" }));

    expect(screen.getByRole("tabpanel", { name: "Historial de la orden" })).toHaveTextContent("Historial de traspasos");
  });

  it("navega entre pestañas con las flechas del teclado", () => {
    renderModal();
    const info = screen.getByRole("tab", { name: "Información" });

    info.focus();
    fireEvent.keyDown(info, { key: "ArrowRight" });

    expect(screen.getByRole("tab", { name: /^Archivos/ })).toHaveAttribute("aria-selected", "true");
  });

  it("abre directamente en Archivos cuando se entra desde el atajo de archivos", () => {
    renderModal({ focusFilesOnOpen: true, onFilesNavigationConsumed: vi.fn() });

    expect(screen.getByRole("tab", { name: /^Archivos/ })).toHaveAttribute("aria-selected", "true");
  });

  describe("botón Traspasar archivo", () => {
    const openFiles = () => fireEvent.click(screen.getByRole("tab", { name: /^Archivos/ }));
    const transferButton = () => screen.getByRole("button", { name: "Traspasar archivo" });

    it("se habilita cuando hay un compañero del mismo departamento", async () => {
      rpcMock.handler = (name) => (name === "get_production_file_transfer_candidates" ? { data: [{ id: "u2", name: "Compañero" }], error: null } : null);
      renderModal();
      openFiles();

      await waitFor(() => expect(transferButton()).toBeEnabled());
    });

    it("queda visible pero deshabilitado, con explicación, si es el único operador del área", async () => {
      rpcMock.handler = (name) => (name === "get_production_file_transfer_candidates" ? { data: [], error: null } : null);
      renderModal();
      openFiles();

      await waitFor(() => expect(transferButton()).toBeDisabled());
      expect(transferButton()).toHaveAttribute("title", "Eres el único operador de tu área.");
    });

    it("queda deshabilitado si el servidor rechaza la consulta de compañeros", async () => {
      rpcMock.handler = (name) => (name === "get_production_file_transfer_candidates" ? { data: null, error: { message: "sin archivos" } } : null);
      renderModal();
      openFiles();

      await waitFor(() => expect(transferButton()).toBeDisabled());
    });

    it("queda deshabilitado si ya no hay archivos propios pendientes", () => {
      rpcMock.handler = null;
      const completed = { ...order, order_production_files: [{ ...order.order_production_files[0], assigned_to: "me", status: PRODUCTION_FILE_STATUS.COMPLETED }] };
      renderModal({ order: completed });
      openFiles();

      expect(transferButton()).toBeDisabled();
      expect(transferButton()).toHaveAttribute("title", "No tienes archivos pendientes para traspasar.");
    });
  });

  describe("progreso del equipo", () => {
    it("muestra una fila por operador con barra segmentada y contador accesibles", async () => {
      rpcMock.handler = (name) => (name === "get_production_order_team" ? {
        data: [{
          production_area_code: "ploteo", production_area_label: "Ploteo", assigned_to: "u1", assigned_name: "Ana Pérez",
          total_files: 3, pending_count: 1, in_production_count: 1, in_termination_count: 0, completed_count: 1, summary_status: "in_production",
        }],
        error: null,
      } : null);
      renderModal();

      const bar = await screen.findByRole("img", { name: "Ana Pérez: 1 completados, 1 en producción, 1 pendientes" });
      const row = bar.closest(".pp-team-row");
      expect(row).toHaveTextContent("Ana Pérez");
      expect(row).toHaveTextContent("Tu área");
      expect(row).toHaveTextContent("1/3");
      expect(screen.getByText("0/1 completaron")).toBeInTheDocument();
    });
  });

  describe("archivos de otros operadores y áreas", () => {
    const overviewRows = (status = "in_production") => [
      { id: "file-1", production_area_code: "ploteo", production_area_label: "Ploteo", public_label: "Mío", filename: "file-1.pdf", status: "in_production", assigned_to: "me", assigned_name: "Yo", is_mine: true },
      { id: "file-9", production_area_code: "digital", production_area_label: "Digital", public_label: "Banner del cliente", filename: "banner.pdf", status, assigned_to: "u9", assigned_name: "Ana Pérez", is_mine: false },
    ];
    const useOverview = (rows) => {
      rpcMock.handler = (name) => (name === "get_production_order_files_overview" ? { data: rows, error: null } : null);
    };

    it("lista los archivos de otras áreas como filas deshabilitadas con su estado y responsable", async () => {
      useOverview(overviewRows("in_termination"));
      renderModal();
      fireEvent.click(screen.getByRole("tab", { name: /^Archivos/ }));

      const group = await screen.findByRole("group", { name: "Archivos de otros operadores o áreas" });
      const row = group.querySelector(".pp-file-row");
      expect(row).toHaveClass("is-readonly");
      expect(row).toHaveAttribute("aria-disabled", "true");
      expect(row).toHaveTextContent("Banner del cliente");
      expect(row).toHaveTextContent("Digital · Asignado a Ana Pérez");
      expect(row).toHaveTextContent("Estado actual: En terminacion");
      row.querySelectorAll(".pp-file-row__segment").forEach((segment) => expect(segment).toBeDisabled());
      expect(row.querySelector("a")).toBeNull();
      expect(row.querySelector(".pp-file-row__download.is-disabled")).toHaveAttribute("aria-label", expect.stringContaining("otra área"));
    });

    it("cuenta todos los archivos de la orden y no duplica los propios", async () => {
      useOverview(overviewRows());
      renderModal();

      expect(await screen.findByRole("tab", { name: "Archivos (2)" })).toBeInTheDocument();
      fireEvent.click(screen.getByRole("tab", { name: "Archivos (2)" }));
      expect(screen.getByRole("region", { name: "Archivos de la orden" })).toHaveTextContent("2 archivos");
      expect(screen.getAllByText("file-1.pdf")).toHaveLength(1);
    });

    it("actualiza el estado de un archivo ajeno cuando llega un cambio en tiempo real", async () => {
      useOverview(overviewRows("in_production"));
      const view = renderModal();
      fireEvent.click(await screen.findByRole("tab", { name: "Archivos (2)" }));
      expect(await screen.findByText("Estado actual: En produccion", { selector: ".pp-file-row.is-readonly span" })).toBeInTheDocument();

      useOverview(overviewRows("completed"));
      view.rerender(<OrderDetailModal onClose={() => {}} order={order} producerRole="ploteo_producer" teamRefreshKey={1} />);

      expect(await screen.findByText("Estado actual: Completado", { selector: ".pp-file-row.is-readonly span" })).toBeInTheDocument();
    });

    it("sigue mostrando los archivos propios y avisa si no se pudo cargar el resto", async () => {
      rpcMock.handler = (name) => (name === "get_production_order_files_overview" ? { data: null, error: { message: "denied" } } : null);
      renderModal();
      fireEvent.click(screen.getByRole("tab", { name: /^Archivos/ }));

      expect(await screen.findByText("No se pudo cargar el resto de los archivos de la orden.")).toBeInTheDocument();
      expect(screen.getAllByRole("button", { name: "En terminación" }).length).toBeGreaterThan(0);
    });
  });

  describe("banner de siguiente acción", () => {
    const banner = () => document.querySelector("[data-next-action]");

    it("va justo debajo de la barra de pestañas, encima del contenido, y se ve en todas", () => {
      renderModal();
      const tablist = screen.getByRole("tablist");

      expect(tablist.nextElementSibling).toBe(banner());
      expect(banner()).toHaveAttribute("data-next-action", "own-pending");
      expect(banner()).toHaveAttribute("role", "status");
      expect(banner()).toHaveTextContent("Tienes 1 archivo por trabajar");
      expect(banner().compareDocumentPosition(screen.getByRole("tabpanel", { name: "Información" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

      fireEvent.click(screen.getByRole("tab", { name: /^Archivos/ }));
      expect(banner()).toBeVisible();
      fireEvent.click(screen.getByRole("tab", { name: "Historial de la orden" }));
      expect(banner()).toBeVisible();
      expect(document.querySelectorAll("[data-next-action]")).toHaveLength(1);
    });

    it("el botón Ver mis archivos abre la pestaña Archivos", () => {
      renderModal();
      fireEvent.click(screen.getByRole("button", { name: "Ver mis archivos" }));

      expect(screen.getByRole("tab", { name: /^Archivos/ })).toHaveAttribute("aria-selected", "true");
      expect(screen.getByRole("region", { name: "Archivos de la orden" })).toBeVisible();
    });

    it("separa el banner del contenido y oculta el botón cuando ya estás en Archivos", () => {
      renderModal();
      expect(readFileSync(resolve("src/css-components/page-production.css"), "utf8")).toMatch(/\.pp-next-action \{\s*margin: 0 0 18px;/);

      fireEvent.click(screen.getByRole("tab", { name: /^Archivos/ }));
      expect(banner()).toHaveTextContent("Tienes 1 archivo por trabajar");
      expect(screen.queryByRole("button", { name: "Ver mis archivos" })).not.toBeInTheDocument();
    });

    it("una orden bloqueada muestra alerta sin botón", () => {
      renderModal({ order: { ...order, operational_status: "blocked" } });

      expect(banner()).toHaveAttribute("role", "alert");
      expect(banner()).toHaveTextContent("Orden bloqueada");
      expect(screen.queryByRole("button", { name: "Ver mis archivos" })).not.toBeInTheDocument();
    });

    it("con mi trabajo terminado espera al equipo y cuando todos terminan muestra Producción terminada", async () => {
      const done = { ...order, order_production_files: [{ ...order.order_production_files[0], assigned_to: "me", status: PRODUCTION_FILE_STATUS.COMPLETED }] };
      const team = (rows) => { rpcMock.handler = (name) => (name === "get_production_order_team" ? { data: rows, error: null } : null); };
      team([
        { assigned_to: "me", assigned_name: "Yo", production_area_code: "ploteo", total_files: 1, completed_count: 1, summary_status: "completed" },
        { assigned_to: "u2", assigned_name: "Ana Pérez", production_area_code: "digital", total_files: 1, pending_count: 1, summary_status: "pending" },
      ]);
      const view = renderModal({ order: done, currentUserId: "me" });

      await waitFor(() => expect(banner()).toHaveAttribute("data-next-action", "waiting-others"));
      expect(banner()).toHaveTextContent("Falta que terminen Ana Pérez");

      team([
        { assigned_to: "me", assigned_name: "Yo", production_area_code: "ploteo", total_files: 1, completed_count: 1, summary_status: "completed" },
        { assigned_to: "u2", assigned_name: "Ana Pérez", production_area_code: "digital", total_files: 1, completed_count: 1, summary_status: "completed" },
      ]);
      view.rerender(<OrderDetailModal onClose={() => {}} order={done} producerRole="ploteo_producer" currentUserId="me" teamRefreshKey={1} />);

      await waitFor(() => expect(banner()).toHaveAttribute("data-next-action", "all-complete"));
      expect(banner()).toHaveTextContent("Producción terminada");
    });

    it("una orden entregada no muestra banner", () => {
      renderModal({ order: { ...order, status: ORDER_STATUS.IN_DELIVERED } });
      expect(banner()).toBeNull();
    });
  });

  it("el CSS del banner lleva el prefijo de la pantalla y se apila en móvil", () => {
    const css = readFileSync(resolve("src/css-components/page-production.css"), "utf8");
    expect(css).toMatch(/\.pp-next-action\.is-danger/);
    expect(css).toMatch(/@media \(max-width: 640px\) \{\s*\.pp-next-action \{ flex-direction: column;/);
    expect(css).not.toMatch(/^\.next-action/m);
  });

  it("al abrir desde el botón de archivos de la tarjeta se queda en Archivos aunque la petición se consuma", () => {
    const view = renderModal({ focusFilesOnOpen: true });
    expect(screen.getByRole("tab", { name: /^Archivos/ })).toHaveAttribute("aria-selected", "true");

    // The page clears the request right after opening (onFilesNavigationConsumed).
    view.rerender(<OrderDetailModal onClose={() => {}} order={order} producerRole="ploteo_producer" focusFilesOnOpen={false} />);
    expect(screen.getByRole("tab", { name: /^Archivos/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("region", { name: "Archivos de la orden" })).toBeVisible();
  });

  it("una orden abierta sin pedir archivos empieza en Información", () => {
    renderModal();
    expect(screen.getByRole("tab", { name: "Información" })).toHaveAttribute("aria-selected", "true");
  });

  it("tanto la tarjeta como la fila de la tabla tienen un botón que abre la orden en Archivos", () => {
    const source = readFileSync(resolve("src/pages/page-production.jsx"), "utf8").replace(/\r\n/g, "\n");
    const buttons = source.match(/<button[^>]*?className="table-action-btn files"[\s\S]*?<\/button>/g) || [];

    expect(buttons).toHaveLength(2);
    buttons.forEach((button) => {
      expect(button).toContain("event.stopPropagation(); handleViewOrder(order, { focusFiles: true })");
      expect(button).toContain('title="Abrir archivos de la orden"');
      expect(button).toContain("aria-label={`Abrir archivos de");
    });
    // The table button sits inside the row actions, next to the view button.
    const tableActions = source.slice(source.indexOf('<div className="table-actions">'));
    expect(tableActions.indexOf('className="table-action-btn files"')).toBeGreaterThan(tableActions.indexOf('className="table-action-btn view"'));
    expect(readFileSync(resolve("src/css-components/page-production.css"), "utf8")).toMatch(/\.pp-table \.table-action-btn\.files \{/);
  });

  it("los botones de estado del archivo usan un color por estado: naranja, azul y verde", () => {
    const css = readFileSync(resolve("src/components/production/ProductionFileRow.css"), "utf8").replace(/\r\n/g, "\n");
    const rule = (status) => css.match(new RegExp(`\\.pp-file-row__segment--${status}\\[aria-pressed="true"\\] \\{([^}]*)\\}`))?.[1] || "";

    // Same palette as the order status badges (constants.js STATUS_COLORS): Producción orange, Terminación blue, Completada green.
    expect(rule("in_production")).toMatch(/background: #fff7ed;.*color: #9a3412/);
    expect(rule("in_termination")).toMatch(/background: #e0f2fe;.*color: #0369a1/);
    expect(rule("completed")).toMatch(/background: #dcfce7;.*color: #14532d/);
  });

  it("el punto de Estado actual y la barra del equipo usan los mismos colores por estado", () => {
    const rowCss = readFileSync(resolve("src/components/production/ProductionFileRow.css"), "utf8").replace(/\r\n/g, "\n");
    const pageCss = readFileSync(resolve("src/css-components/page-production.css"), "utf8").replace(/\r\n/g, "\n");
    const dot = (status) => rowCss.match(new RegExp(`\\.pp-file-status-marker\\.pp-file-status--${status} \\{ background: (#[0-9a-f]{6});`))?.[1];
    const bar = (status) => pageCss.match(new RegExp(`\\.pp-team-bar__seg--${status} \\{ background: (#[0-9a-f]{6});`))?.[1];

    expect(dot("in_production")).toBe("#f97316");
    expect(dot("in_termination")).toBe("#0284c7");
    expect(dot("completed")).toBe("#22c55e");
    ["in_production", "in_termination", "completed"].forEach((status) => expect(bar(status)).toBe(dot(status)));
  });
});

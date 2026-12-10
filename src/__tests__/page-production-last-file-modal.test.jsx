import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { OrderDetailModal } from "../pages/page-production.jsx";
import { ORDER_STATUS, PRODUCTION_FILE_STATUS } from "../utils/constants";
import { supabase } from "../../supabaseClient";

vi.mock("../../supabaseClient", () => {
  const mockSelect = vi.fn(() => {
    let requestedRole = "";
    const query = {
      eq: vi.fn((column, value) => {
        if (column === "role") requestedRole = value;
        return query;
      }),
      or: vi.fn(() => query),
      is: vi.fn(() => query),
      single: vi.fn(async () => ({
        data: requestedRole === "delivery"
          ? { id: "delivery-user-1", name: "Carlos Delivery", role: "delivery" }
          : null,
        error: null,
      })),
      then: (resolve, reject) => Promise.resolve({
        data: requestedRole === "delivery"
          ? [{ id: "delivery-user-1", name: "Carlos Delivery", role: "delivery" }]
          : [],
        error: null,
      }).then(resolve, reject),
    };
    return query;
  });
  const mockUpdateEq = vi.fn(() => Promise.resolve({ error: null }));
  const mockUpdate = vi.fn(() => ({ eq: mockUpdateEq }));

  return {
    supabase: {
      rpc: vi.fn(),
      from: vi.fn((table) => {
        if (table === "orders") return { update: mockUpdate };
        if (table === "profiles") return { select: mockSelect };
        return { select: vi.fn(() => ({ eq: vi.fn(() => ({ then: (resolve) => resolve({ data: [], error: null }) })) })) };
      }),
    },
  };
});

const baseOrder = {
  id: "12345678-1234-1234-1234-123456789abc",
  created_at: "2026-06-11T10:00:00.000Z",
  updated_at: "2026-06-11T10:00:00.000Z",
  status: ORDER_STATUS.IN_TERMINATION,
  payment_status: "pagado",
  client_name: "Cliente Demo",
  description: "Orden demo",
  material: "Vinilo",
  order_type: "normal",
  order_design_type: "INTERNAL_DESING",
};

const productionPageSource = readFileSync(resolve("src/pages/page-production.jsx"), "utf8");
const productionStyles = readFileSync(resolve("src/css-components/page-production.css"), "utf8");
const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;

const stubFilesFocusAnimation = () => {
  const frame = { callbacks: [] };
  const scrollIntoView = vi.fn();
  vi.stubGlobal("requestAnimationFrame", vi.fn((callback) => {
    const id = 40 + frame.callbacks.length + 1;
    frame.callbacks.push({ id, callback });
    return id;
  }));
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
    configurable: true,
    value: scrollIntoView,
  });
  return { frame, scrollIntoView };
};

const makeFile = (id, area, status = PRODUCTION_FILE_STATUS.IN_TERMINATION) => ({
  id,
  url: `https://example.com/${id}.pdf`,
  filename: `${id}.pdf`,
  production_area_code: area,
  status,
});

const renderProductionModal = (order, props = {}) => render(
  <OrderDetailModal
    onClose={props.onClose || (() => {})}
    order={order}
    producerRole="ploteo_producer"
    onUpdateStatus={() => {}}
    onFileStatusCommitted={props.onFileStatusCommitted}
    reworkHandoffsReady={props.reworkHandoffsReady ?? false}
    focusFilesOnOpen={props.focusFilesOnOpen}
    onFilesNavigationConsumed={props.onFilesNavigationConsumed}
  />
);

describe("Production last pending file confirmation", () => {
  beforeEach(() => {
    supabase.rpc.mockReset();
    supabase.rpc.mockResolvedValue({ data: [], error: null });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    if (originalScrollIntoView) {
      Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: originalScrollIntoView });
    } else {
      delete HTMLElement.prototype.scrollIntoView;
    }
    vi.clearAllMocks();
  });

  it("focuses and scrolls the populated files region once, then consumes its navigation intent", async () => {
    const { frame, scrollIntoView } = stubFilesFocusAnimation();
    const onFilesNavigationConsumed = vi.fn();

    renderProductionModal({
      ...baseOrder,
      order_production_files: [makeFile("file-focus", "ploteo")],
    }, { focusFilesOnOpen: true, onFilesNavigationConsumed });

    const target = await screen.findByRole("region", { name: "Archivos Adjuntos" });
    await waitFor(() => expect(window.requestAnimationFrame).toHaveBeenCalledTimes(2));
    act(() => frame.callbacks.at(-1)?.callback(0));

    expect(target).toHaveAttribute("tabindex", "-1");
    expect(target).toHaveFocus();
    expect(scrollIntoView).toHaveBeenCalledWith({ block: "start", behavior: "smooth" });
    expect(onFilesNavigationConsumed).toHaveBeenCalledWith(baseOrder.id);
  });

  it("provides the same focused destination when the files section is empty", async () => {
    const { frame, scrollIntoView } = stubFilesFocusAnimation();
    const onFilesNavigationConsumed = vi.fn();

    renderProductionModal({ ...baseOrder, order_production_files: [] }, {
      focusFilesOnOpen: true,
      onFilesNavigationConsumed,
    });

    const target = await screen.findByRole("region", { name: "Archivos Adjuntos" });
    expect(screen.getByText("No hay archivos disponibles para tu area en esta orden.")).toBeInTheDocument();
    await waitFor(() => expect(window.requestAnimationFrame).toHaveBeenCalledTimes(2));
    act(() => frame.callbacks.at(-1)?.callback(0));

    expect(target).toHaveFocus();
    expect(scrollIntoView).toHaveBeenCalledWith({ block: "start", behavior: "smooth" });
    expect(onFilesNavigationConsumed).toHaveBeenCalledWith(baseOrder.id);
  });

  it("does not jump to files on an ordinary order open", async () => {
    const { scrollIntoView } = stubFilesFocusAnimation();

    renderProductionModal({
      ...baseOrder,
      order_production_files: [makeFile("file-normal-open", "ploteo")],
    });

    const target = await screen.findByRole("region", { name: "Archivos Adjuntos" });

    expect(window.requestAnimationFrame).toHaveBeenCalledTimes(1);
    expect(target).not.toHaveFocus();
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it("exposes a paperclip shortcut that opens a card order with files-focus intent", () => {
    const actionStart = productionPageSource.indexOf('<div className="pp-order-card-action-buttons">');
    const actionEnd = productionPageSource.indexOf("\n                            </div>", actionStart);
    const actions = productionPageSource.slice(actionStart, actionEnd);

    expect(actionStart).toBeGreaterThanOrEqual(0);
    expect(actionEnd).toBeGreaterThan(actionStart);
    expect(actions).toContain('type="button"');
    expect(actions).toContain("<Icons.Paperclip />");
    expect(actions).toContain("event.stopPropagation()");
    expect(actions).toContain("handleViewOrder(order, { focusFiles: true })");
    expect(productionPageSource).toContain("focusFilesOnOpen={focusFilesOrderId === selectedOrder?.id}");
    expect(productionPageSource).toContain("onFilesNavigationConsumed");
  });

  it("uses a reserved accessible skeleton for the Production voucher and scopes Poppins to its drawer", () => {
    expect(productionPageSource).toContain("loadingFallback={(");
    expect(productionPageSource).toContain('className="pp-production-voucher-skeleton" role="status" aria-busy="true"');
    expect(productionStyles).toMatch(/\.ps-modal\.production-order-detail-drawer\s*\{[^}]*font-family:\s*'Poppins',\s*sans-serif/s);
    expect(productionStyles).toMatch(/\.production-order-detail-drawer\s+button,[\s\S]*?font-family:\s*inherit/s);
    expect(productionStyles).toMatch(/@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*?\.pp-production-voucher-skeleton::before[\s\S]*?animation:\s*none/s);
  });

  it("stacks the Production voucher and files grid at narrow widths", () => {
    expect(productionPageSource).toContain('className={`pp-production-voucher-files-grid${order.preview_image && areaFiles.length > 0 ? " pp-production-voucher-files-grid--split" : ""}`}');
    expect(productionPageSource).not.toContain('gridTemplateColumns: order.preview_image && areaFiles.length > 0');
    expect(productionStyles).toMatch(/\.pp-production-voucher-files-grid\s*\{[^}]*grid-template-columns:\s*1fr/s);
    expect(productionStyles).toMatch(/\.pp-production-voucher-files-grid--split\s*\{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/s);
    expect(productionStyles).toMatch(/@media\s*\(max-width:\s*768px\)[\s\S]*?\.pp-production-voucher-files-grid--split\s*\{[^}]*grid-template-columns:\s*1fr/s);
  });

  it("cancels pending files focus when the detail modal unmounts", async () => {
    stubFilesFocusAnimation();
    const { unmount } = renderProductionModal({ ...baseOrder, order_production_files: [] }, { focusFilesOnOpen: true });
    await waitFor(() => expect(window.requestAnimationFrame).toHaveBeenCalledTimes(2));

    unmount();

    expect(window.cancelAnimationFrame).toHaveBeenCalledWith(42);
  });

  it("does not show the modal when another order file is still pending", async () => {
    supabase.rpc.mockImplementation(async (fnName) => {
      if (fnName === "will_complete_production_order") {
        return { data: false, error: null };
      }
      if (fnName === "update_production_file_status") {
        return { data: { id: "file-ploteo" }, error: null };
      }
      return { data: null, error: null };
    });

    renderProductionModal({
      ...baseOrder,
      order_production_files: [
        makeFile("file-ploteo", "ploteo"),
      ],
    });

    fireEvent.click(screen.getByTitle("Marcar completado"));

    await waitFor(() => {
      expect(supabase.rpc).toHaveBeenCalledWith("will_complete_production_order", { p_file_id: "file-ploteo" });
      expect(supabase.rpc).toHaveBeenCalledWith("update_production_file_status", {
        p_file_id: "file-ploteo",
        p_next_status: PRODUCTION_FILE_STATUS.COMPLETED,
        p_delivery_id: null,
      });
    });

    expect(screen.queryByText(/Finalizar orden/i)).not.toBeInTheDocument();
  });

  it("opens delivery assignment modal after confirming last file, then completes on assign", async () => {
    const onClose = vi.fn();
    const onFileStatusCommitted = vi.fn();
    supabase.rpc.mockImplementation(async (fnName) => {
      if (fnName === "will_complete_production_order") {
        return { data: true, error: null };
      }
      if (fnName === "update_production_file_status") {
        return { data: { ...makeFile("file-1", "ploteo", PRODUCTION_FILE_STATUS.COMPLETED), order_id: baseOrder.id }, error: null };
      }
      return { data: null, error: null };
    });

    renderProductionModal({
      ...baseOrder,
      order_production_files: [
        makeFile("file-1", "ploteo"),
      ],
    }, { reworkHandoffsReady: true, onClose, onFileStatusCommitted });

    fireEvent.click(screen.getByTitle("Marcar completado"));

    await waitFor(() => {
      expect(screen.getByText(/Finalizar orden/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText("Confirmar y completar orden"));

    await waitFor(() => {
      const select = screen.getByRole("combobox");
      expect(select).toBeInTheDocument();
    });

    fireEvent.change(screen.getByRole("combobox"), { target: { value: "delivery-user-1" } });
    fireEvent.click(screen.getByText("Asignar Orden"));

    await waitFor(() => {
      expect(supabase.rpc).toHaveBeenCalledWith("update_production_file_status", {
        p_file_id: "file-1",
        p_next_status: PRODUCTION_FILE_STATUS.COMPLETED,
        p_delivery_id: "delivery-user-1",
      });
    });
    expect(onFileStatusCommitted).toHaveBeenCalledWith(
      expect.objectContaining({ id: "file-1", status: PRODUCTION_FILE_STATUS.COMPLETED, order_id: baseOrder.id }),
      { reconcileOrder: true },
    );
    expect(document.querySelector(".production-order-detail-drawer")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("rolls back a failed final-file write after Delivery assignment and keeps retry context open", async () => {
    supabase.rpc.mockImplementation(async (fnName) => {
      if (fnName === "will_complete_production_order") return { data: true, error: null };
      if (fnName === "update_production_file_status") return { data: null, error: new Error("write failed") };
      return { data: null, error: null };
    });
    const onClose = vi.fn();

    renderProductionModal({
      ...baseOrder,
      order_production_files: [makeFile("file-1", "ploteo")],
    }, { reworkHandoffsReady: true, onClose });

    fireEvent.click(screen.getByRole("button", { name: "Marcar completado" }));
    await screen.findByText(/Finalizar orden/i);
    fireEvent.click(screen.getByText("Confirmar y completar orden"));
    await screen.findByRole("combobox");
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "delivery-user-1" } });
    fireEvent.click(screen.getByText("Asignar Orden"));

    expect(await screen.findByText("No se pudo actualizar el estado del archivo. Intenta nuevamente.")).toBeInTheDocument();
    expect(screen.getByText("Estado actual: En terminacion")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Marcar completado" })).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("keeps delivery assignment blocked when handoff readiness is not verified", async () => {
    supabase.rpc.mockImplementation(async (fnName) => {
      if (fnName === "will_complete_production_order") return { data: true, error: null };
      return { data: null, error: null };
    });

    renderProductionModal({
      ...baseOrder,
      order_production_files: [makeFile("file-unverified", "ploteo")],
    });

    fireEvent.click(screen.getByTitle("Marcar completado"));
    await waitFor(() => expect(screen.getByText(/Finalizar orden/i)).toBeInTheDocument());
    fireEvent.click(screen.getByText("Confirmar y completar orden"));

    expect(await screen.findByText("No se pudo verificar la devolución de esta orden. Actualiza e intenta nuevamente.")).toBeInTheDocument();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    expect(supabase.rpc).not.toHaveBeenCalledWith("update_production_file_status", expect.anything());
  });

  it("cancels final-file confirmation without writing or leaving the file locked", async () => {
    supabase.rpc.mockImplementation(async (fnName) => {
      if (fnName === "will_complete_production_order") return { data: true, error: null };
      return { data: null, error: null };
    });

    renderProductionModal({
      ...baseOrder,
      order_production_files: [makeFile("file-1", "ploteo")],
    }, { reworkHandoffsReady: true });

    fireEvent.click(screen.getByRole("button", { name: "Marcar completado" }));
    await screen.findByText(/Finalizar orden/i);
    fireEvent.click(screen.getByText("Cancelar"));

    expect(screen.queryByText(/Finalizar orden/i)).not.toBeInTheDocument();
    expect(supabase.rpc).not.toHaveBeenCalledWith("update_production_file_status", expect.anything());
    expect(screen.getByRole("button", { name: "Marcar completado" })).toBeEnabled();
  });

  it("only shows confirmation modal for the last pending file among several", async () => {
    const willCompleteResponses = [false, true];
    supabase.rpc.mockImplementation(async (fnName) => {
      if (fnName === "will_complete_production_order") {
        return { data: willCompleteResponses.shift(), error: null };
      }
      if (fnName === "update_production_file_status") {
        return { data: {}, error: null };
      }
      return { data: null, error: null };
    });

    const { rerender } = renderProductionModal({
      ...baseOrder,
      order_production_files: [
        makeFile("file-1", "digital", PRODUCTION_FILE_STATUS.COMPLETED),
        makeFile("file-2", "dtf", PRODUCTION_FILE_STATUS.COMPLETED),
        makeFile("file-3", "digital", PRODUCTION_FILE_STATUS.COMPLETED),
        makeFile("file-4", "ploteo"),
        makeFile("file-5", "ploteo"),
      ],
    }, { reworkHandoffsReady: true });

    fireEvent.click(screen.getAllByTitle("Marcar completado")[0]);

    await waitFor(() => {
      expect(screen.queryByText(/Finalizar orden/i)).not.toBeInTheDocument();
      expect(supabase.rpc).toHaveBeenCalledWith("update_production_file_status", {
        p_file_id: "file-4",
        p_next_status: PRODUCTION_FILE_STATUS.COMPLETED,
        p_delivery_id: null,
      });
    });

    rerender(
      <OrderDetailModal
        onClose={() => {}}
        order={{
          ...baseOrder,
          order_production_files: [
            makeFile("file-1", "digital", PRODUCTION_FILE_STATUS.COMPLETED),
            makeFile("file-2", "dtf", PRODUCTION_FILE_STATUS.COMPLETED),
            makeFile("file-3", "digital", PRODUCTION_FILE_STATUS.COMPLETED),
            makeFile("file-4", "ploteo", PRODUCTION_FILE_STATUS.COMPLETED),
            makeFile("file-5", "ploteo"),
          ],
        }}
        producerRole="ploteo_producer"
        onUpdateStatus={() => {}}
        reworkHandoffsReady={true}
      />
    );

    fireEvent.click(screen.getByTitle("Marcar completado"));

    await waitFor(() => {
      expect(screen.getByText(/Finalizar orden/i)).toBeInTheDocument();
    });
    expect(
      supabase.rpc.mock.calls.filter(([fnName]) => fnName === "will_complete_production_order")
    ).toHaveLength(2);
    expect(
      supabase.rpc.mock.calls.filter(([fnName]) => fnName === "update_production_file_status")
    ).toHaveLength(1);

    fireEvent.click(screen.getByText("Confirmar y completar orden"));

    await waitFor(() => {
      expect(screen.getByRole("combobox")).toBeInTheDocument();
    });

    fireEvent.change(screen.getByRole("combobox"), { target: { value: "delivery-user-1" } });
    fireEvent.click(screen.getByText("Asignar Orden"));

    await waitFor(() => {
      expect(supabase.rpc).toHaveBeenCalledWith("update_production_file_status", {
        p_file_id: "file-5",
        p_next_status: PRODUCTION_FILE_STATUS.COMPLETED,
        p_delivery_id: "delivery-user-1",
      });
    });
  });
});

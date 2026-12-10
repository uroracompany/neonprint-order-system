import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OrderDetailModal } from "../pages/page-production.jsx";
import { ORDER_STATUS, PRODUCTION_FILE_STATUS } from "../utils/constants";
import { supabase } from "../../supabaseClient";

vi.mock("../../supabaseClient", () => ({
  supabase: {
    rpc: vi.fn(),
  },
}));

const baseOrder = {
  id: "12345678-1234-1234-1234-123456789abc",
  created_at: "2026-06-11T10:00:00.000Z",
  updated_at: "2026-06-11T10:00:00.000Z",
  status: ORDER_STATUS.IN_PRODUCTION,
  payment_status: "pagado",
  client_name: "Cliente Demo",
  description: "Orden demo",
  order_type: "normal",
};

const makeFile = (id, status = PRODUCTION_FILE_STATUS.IN_PRODUCTION) => ({
  id,
  url: `https://example.com/${id}.pdf`,
  filename: `${id}.pdf`,
  production_area_code: "ploteo",
  status,
});

const renderProductionModal = (order, props = {}) => render(
  <OrderDetailModal
    onClose={() => {}}
    order={order}
    producerRole="ploteo_producer"
    onFileStatusCommitted={props.onFileStatusCommitted}
  />
);

function ProductionModalHarness({ initialOrder, onClose = () => {}, onRefresh = () => {} }) {
  const [order, setOrder] = useState(initialOrder);
  return (
    <OrderDetailModal
      onClose={onClose}
      order={order}
      producerRole="ploteo_producer"
      onFileStatusCommitted={(fileRow, { reconcileOrder }) => {
        setOrder((current) => ({
          ...current,
          order_production_files: current.order_production_files.map((file) => (
            file.id === fileRow.id ? { ...file, ...fileRow } : file
          )),
        }));
        if (reconcileOrder) onRefresh();
      }}
    />
  );
}

const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
};

describe("production file state transitions", () => {
  beforeEach(() => {
    supabase.rpc.mockReset();
    supabase.rpc.mockImplementation(async (fnName, args) => {
      if (fnName === "will_complete_production_order") return { data: false, error: null };
      return {
        data: { ...makeFile(args.p_file_id, args.p_next_status), order_id: baseOrder.id, updated_at: "2026-11-02T10:00:00.000Z" },
        error: null,
      };
    });
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.useRealTimers();
  });

  it("prefers the trimmed configured public label to the filename", () => {
    const file = { ...makeFile("file-1"), filename: "source.pdf", public_label: "  Front panel  " };
    renderProductionModal({ ...baseOrder, order_production_files: [file] });

    const name = screen.getByText("Front panel");
    expect(name).toHaveAttribute("title", "Front panel");
    expect(screen.queryByText("source.pdf")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Descargar file-1.pdf" })).toHaveAttribute("href", "https://example.com/file-1.pdf");
  });

  it.each([undefined, "", "   "])("uses the fallback instead of filename when public_label is %s", (publicLabel) => {
    const file = { ...makeFile("file-1"), filename: "source.pdf", public_label: publicLabel };
    renderProductionModal({ ...baseOrder, order_production_files: [file] });

    const name = screen.getByText("Sin referencia");
    expect(name).not.toHaveAttribute("title");
    expect(screen.queryByText("source.pdf")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Descargar file-1.pdf" })).toHaveAttribute("href", "https://example.com/file-1.pdf");
  });

  it("uses Sin referencia when both the configured label and filename are blank", () => {
    const file = { ...makeFile("file-1"), filename: "   ", public_label: "  " };
    renderProductionModal({ ...baseOrder, order_production_files: [file] });

    expect(screen.getByText("Sin referencia")).toBeInTheDocument();
  });

  it.each([
    [PRODUCTION_FILE_STATUS.PENDING, "Pendiente", "pending"],
    [PRODUCTION_FILE_STATUS.IN_PRODUCTION, "En produccion", "in_production"],
    [PRODUCTION_FILE_STATUS.IN_TERMINATION, "En terminacion", "in_termination"],
    [PRODUCTION_FILE_STATUS.COMPLETED, "Completado", "completed"],
  ])("shows the current status and %s tone", (status, label, tone) => {
    renderProductionModal({
      ...baseOrder,
      order_production_files: [makeFile("file-1", status)],
    });

    expect(screen.getByText(`Estado actual: ${label}`)).toBeInTheDocument();
    expect(document.querySelector(`.pp-file-status--${tone}`)).toBeInTheDocument();
  });

  it("uses Pendiente as the fallback for an unrecognized file status", () => {
    renderProductionModal({
      ...baseOrder,
      order_production_files: [makeFile("file-1", "unknown_status")],
    });

    expect(screen.getByText("Estado actual: Pendiente")).toBeInTheDocument();
    expect(document.querySelector(".pp-file-status--pending")).toBeInTheDocument();
  });

  it("shows the labeled termination action for files in production", () => {
    renderProductionModal({
      ...baseOrder,
      order_production_files: [makeFile("file-1", PRODUCTION_FILE_STATUS.IN_PRODUCTION)],
    });

    const terminationButton = screen.getByRole("button", { name: "Marcar en terminación" });
    expect(terminationButton).toHaveAttribute("title", "Marcar en terminación");
    expect(terminationButton).toHaveTextContent("Marcar en terminación");
    expect(screen.queryByTitle("Marcar completado")).not.toBeInTheDocument();
    expect(screen.queryByTitle("Volver a producción")).not.toBeInTheDocument();
  });

  it("shows Volver a produccion and Completado buttons for files in termination", () => {
    renderProductionModal({
      ...baseOrder,
      order_production_files: [makeFile("file-1", PRODUCTION_FILE_STATUS.IN_TERMINATION)],
    });

    expect(screen.getByTitle("Volver a producción")).toBeInTheDocument();
    const completeButton = screen.getByRole("button", { name: "Marcar completado" });
    expect(completeButton).toHaveAttribute("title", "Marcar completado");
    expect(completeButton).toHaveTextContent("Marcar completado");
    expect(screen.queryByTitle("Marcar en terminación")).not.toBeInTheDocument();
  });

  it("shows no action buttons for completed files", () => {
    renderProductionModal({
      ...baseOrder,
      order_production_files: [makeFile("file-1", PRODUCTION_FILE_STATUS.COMPLETED)],
    });

    expect(screen.queryByTitle("Marcar en terminación")).not.toBeInTheDocument();
    expect(screen.queryByTitle("Marcar completado")).not.toBeInTheDocument();
    expect(screen.queryByTitle("Volver a producción")).not.toBeInTheDocument();
  });

  it("calls update_production_file_status with in_production when clicking Volver a produccion", async () => {
    renderProductionModal({
      ...baseOrder,
      order_production_files: [makeFile("file-1", PRODUCTION_FILE_STATUS.IN_TERMINATION)],
    });

    fireEvent.click(screen.getByTitle("Volver a producción"));

    await waitFor(() => {
      expect(supabase.rpc).toHaveBeenCalledWith("update_production_file_status", {
        p_file_id: "file-1",
        p_next_status: PRODUCTION_FILE_STATUS.IN_PRODUCTION,
        p_delivery_id: null,
      });
    });
  });

  it("calls update_production_file_status with completed when clicking Completado", async () => {
    renderProductionModal({
      ...baseOrder,
      order_production_files: [makeFile("file-1", PRODUCTION_FILE_STATUS.IN_TERMINATION)],
    });

    fireEvent.click(screen.getByRole("button", { name: "Marcar completado" }));

    await waitFor(() => {
      expect(supabase.rpc).toHaveBeenCalledWith("update_production_file_status", {
        p_file_id: "file-1",
        p_next_status: PRODUCTION_FILE_STATUS.COMPLETED,
        p_delivery_id: null,
      });
    });
  });

  it("calls update_production_file_status with in_termination when clicking Terminacion", async () => {
    renderProductionModal({
      ...baseOrder,
      order_production_files: [makeFile("file-1", PRODUCTION_FILE_STATUS.IN_PRODUCTION)],
    });

    fireEvent.click(screen.getByTitle("Marcar en terminación"));

    await waitFor(() => {
      expect(supabase.rpc).toHaveBeenCalledWith("update_production_file_status", {
        p_file_id: "file-1",
        p_next_status: PRODUCTION_FILE_STATUS.IN_TERMINATION,
        p_delivery_id: null,
      });
    });
  });

  it("shows label text alongside icons in action buttons", () => {
    renderProductionModal({
      ...baseOrder,
      order_production_files: [
        makeFile("file-1", PRODUCTION_FILE_STATUS.IN_PRODUCTION),
        makeFile("file-2", PRODUCTION_FILE_STATUS.IN_TERMINATION),
      ],
    });

    expect(screen.getByText("Marcar en terminación")).toBeInTheDocument();
    expect(screen.getByText("Volver a producción")).toBeInTheDocument();
    expect(screen.getByText("Marcar completado")).toBeInTheDocument();
  });

  it("updates one file optimistically and keeps the modal and scroll position after commit", async () => {
    const request = deferred();
    const onClose = vi.fn();
    const onRefresh = vi.fn();
    supabase.rpc.mockImplementation((fnName) => (
      fnName === "will_complete_production_order"
        ? Promise.resolve({ data: false, error: null })
        : request.promise
    ));

    render(<ProductionModalHarness
      initialOrder={{ ...baseOrder, order_production_files: [makeFile("file-1"), makeFile("file-2")] }}
      onClose={onClose}
      onRefresh={onRefresh}
    />);
    const modal = document.querySelector(".pp-production-order-detail-content");
    modal.scrollTop = 96;

    fireEvent.click(document.querySelectorAll(".fc-file-item")[0].querySelector("button[aria-label='Marcar en terminación']"));

    expect(screen.getAllByText("Estado actual: En terminacion")).toHaveLength(1);
    expect(screen.getByText("Estado actual: En produccion")).toBeInTheDocument();
    expect(modal.scrollTop).toBe(96);

    await act(async () => {
      request.resolve({
        data: { ...makeFile("file-1", PRODUCTION_FILE_STATUS.IN_TERMINATION), order_id: baseOrder.id },
        error: null,
      });
      await request.promise;
    });

    expect(screen.getAllByText("Estado actual: En terminacion")).toHaveLength(1);
    expect(screen.getByText("Estado actual: En produccion")).toBeInTheDocument();
    expect(document.querySelector(".production-order-detail-drawer")).toBeInTheDocument();
    expect(document.querySelector(".pp-production-order-detail-content").scrollTop).toBe(96);
    expect(onClose).not.toHaveBeenCalled();
    expect(onRefresh).not.toHaveBeenCalled();
  });

  it("rolls back the optimistic file status on RPC failure and permits retry", async () => {
    const request = deferred();
    supabase.rpc.mockImplementation((fnName) => {
      if (fnName === "update_production_file_status") return request.promise;
      if (fnName === "will_complete_production_order") return Promise.resolve({ data: false, error: null });
      return Promise.resolve({ data: null, error: null });
    });

    renderProductionModal({ ...baseOrder, order_production_files: [makeFile("file-1")] });
    fireEvent.click(screen.getByRole("button", { name: "Marcar en terminación" }));
    expect(screen.getByText("Estado actual: En terminacion")).toBeInTheDocument();

    await act(async () => {
      request.resolve({ data: null, error: new Error("failed") });
      await request.promise;
    });
    expect(await screen.findByText("No se pudo actualizar el estado del archivo. Intenta nuevamente.")).toBeInTheDocument();
    expect(screen.getByText("Estado actual: En produccion")).toBeInTheDocument();
    supabase.rpc.mockImplementation(async (fnName, args) => {
      if (fnName === "will_complete_production_order") return { data: false, error: null };
      if (fnName === "update_production_file_status") {
        return { data: { ...makeFile(args.p_file_id, args.p_next_status), order_id: baseOrder.id }, error: null };
      }
      return { data: null, error: null };
    });
    fireEvent.click(screen.getByRole("button", { name: "Marcar en terminación" }));
    await waitFor(() => expect(supabase.rpc.mock.calls.filter(([name]) => name === "update_production_file_status")).toHaveLength(2));
  });

  it("rolls back when the RPC response does not include the committed file row", async () => {
    supabase.rpc.mockImplementation(async (fnName) => {
      if (fnName === "update_production_file_status") return { data: null, error: null };
      if (fnName === "will_complete_production_order") return { data: false, error: null };
      return { data: null, error: null };
    });
    renderProductionModal({ ...baseOrder, order_production_files: [makeFile("file-1")] });

    fireEvent.click(screen.getByRole("button", { name: "Marcar en terminación" }));
    expect(await screen.findByText("No se pudo actualizar el estado del archivo. Intenta nuevamente.")).toBeInTheDocument();
    expect(screen.getByText("Estado actual: En produccion")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Marcar en terminación" })).toBeEnabled();
  });

  it("synchronously ignores duplicate clicks for a file with an in-flight RPC", async () => {
    const request = deferred();
    supabase.rpc.mockImplementation((fnName) => (
      fnName === "will_complete_production_order"
        ? Promise.resolve({ data: false, error: null })
        : request.promise
    ));
    renderProductionModal({ ...baseOrder, order_production_files: [makeFile("file-1")] });
    const button = screen.getByRole("button", { name: "Marcar en terminación" });

    act(() => {
      button.click();
      button.click();
    });
    await waitFor(() => expect(supabase.rpc.mock.calls.filter(([name]) => name === "update_production_file_status")).toHaveLength(1));
    expect(supabase.rpc).toHaveBeenCalledWith("update_production_file_status", {
      p_file_id: "file-1",
      p_next_status: PRODUCTION_FILE_STATUS.IN_TERMINATION,
      p_delivery_id: null,
    });

    await act(async () => {
      request.resolve({ data: { ...makeFile("file-1", PRODUCTION_FILE_STATUS.IN_TERMINATION), order_id: baseOrder.id }, error: null });
      await request.promise;
    });
  });

  it("hides the success notice after 1.5 seconds without closing the modal", async () => {
    vi.useFakeTimers();
    supabase.rpc.mockImplementation(async (fnName, args) => {
      if (fnName === "will_complete_production_order") return { data: false, error: null };
      if (fnName === "update_production_file_status") {
        return { data: { ...makeFile(args.p_file_id, args.p_next_status), order_id: baseOrder.id }, error: null };
      }
      return { data: null, error: null };
    });
    renderProductionModal({ ...baseOrder, order_production_files: [makeFile("file-1")] });

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Marcar en terminación" }));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.getByText("Estado actualizado correctamente")).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500);
    });

    expect(screen.queryByText("Estado actualizado correctamente")).not.toBeInTheDocument();
    expect(document.querySelector(".production-order-detail-drawer")).toBeInTheDocument();
  });

  it("processes four files in sequence without closing or refreshing the order list", async () => {
    const onClose = vi.fn();
    const onRefresh = vi.fn();
    supabase.rpc.mockImplementation(async (_fnName, args) => ({
      data: { ...makeFile(args.p_file_id, args.p_next_status), order_id: baseOrder.id },
      error: null,
    }));
    render(<ProductionModalHarness
      initialOrder={{ ...baseOrder, order_production_files: [1, 2, 3, 4].map((n) => makeFile(`file-${n}`)) }}
      onClose={onClose}
      onRefresh={onRefresh}
    />);

    for (let index = 0; index < 4; index += 1) {
      const card = document.querySelectorAll(".fc-file-item")[index];
      fireEvent.click(card.querySelector("button[aria-label='Marcar en terminación']"));
      await waitFor(() => {
        expect(card).toHaveTextContent("Estado actual: En terminacion");
        expect(card.querySelector("button[aria-label='Marcar completado']")).toBeEnabled();
      });
    }

    expect(supabase.rpc.mock.calls.filter(([name]) => name === "update_production_file_status")).toHaveLength(4);
    expect(document.querySelector(".production-order-detail-drawer")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(onRefresh).not.toHaveBeenCalled();
  });
});

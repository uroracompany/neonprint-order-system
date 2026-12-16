import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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

// Files live in the "Archivos" tab of the detail modal; open it like a user would.
const renderProductionModal = (order, props = {}) => {
  const view = render(
    <OrderDetailModal
      onClose={() => {}}
      order={order}
      producerRole="ploteo_producer"
      onFileStatusCommitted={props.onFileStatusCommitted}
    />
  );
  fireEvent.click(screen.getByRole("tab", { name: /^Archivos/ }));
  return view;
};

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

  it("shows the trimmed reference name as the title instead of the file name", () => {
    const file = { ...makeFile("file-1"), filename: "source.pdf", public_label: "  Front panel  " };
    renderProductionModal({ ...baseOrder, order_production_files: [file] });

    expect(screen.getByText("Front panel")).toBeInTheDocument();
    expect(screen.queryByText("source.pdf")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Descargar Front panel" })).toHaveAttribute("href", "https://example.com/file-1.pdf");
  });

  it.each([undefined, "", "   "])("falls back to the file name when public_label is %s", (publicLabel) => {
    const file = { ...makeFile("file-1"), filename: "source.pdf", public_label: publicLabel };
    renderProductionModal({ ...baseOrder, order_production_files: [file] });

    expect(screen.getByText("source.pdf")).toBeInTheDocument();
    expect(screen.queryByText("Sin referencia")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Descargar source.pdf" })).toHaveAttribute("href", "https://example.com/file-1.pdf");
  });

  it("uses Sin referencia when both the configured label and filename are blank", () => {
    const file = { ...makeFile("file-1"), filename: "   ", public_label: "  ", url: "https://example.com/" };
    renderProductionModal({ ...baseOrder, order_production_files: [file] });

    expect(screen.getByText("Sin referencia")).toBeInTheDocument();
  });

  it("does not render the reference, area or responsible fields", () => {
    renderProductionModal({ ...baseOrder, order_production_files: [{ ...makeFile("file-1"), public_label: "Front" }] });

    expect(screen.queryByLabelText(/Nombre de referencia/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Área de producción/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Responsable/i)).not.toBeInTheDocument();
  });

  it("shows the file size when order_files provides size_bytes", () => {
    const file = { ...makeFile("file-1"), url: "r2://b/k/file-1.pdf", public_label: "Front" };
    renderProductionModal({
      ...baseOrder,
      order_files: [{ id: "of-1", provider: "r2", bucket: "b", object_key: "k/file-1.pdf", status: "uploaded", original_filename: "front.pdf", size_bytes: 2621440 }],
      order_production_files: [file],
    });

    expect(screen.getByText("2.5 MB")).toBeInTheDocument();
  });

  it.each([
    [PRODUCTION_FILE_STATUS.PENDING, "Pendiente", "pending"],
    [PRODUCTION_FILE_STATUS.IN_PRODUCTION, "En producción", "in_production"],
    [PRODUCTION_FILE_STATUS.IN_TERMINATION, "En terminación", "in_termination"],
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

    const terminationButton = screen.getByRole("button", { name: "En terminación" });
    expect(terminationButton).toHaveAttribute("title", "Marcar en terminación");
    expect(screen.getByRole("button", { name: "En producción" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Completado" })).toBeDisabled();
    expect(screen.queryByTitle("Marcar completado")).not.toBeInTheDocument();
    expect(screen.queryByTitle("Volver a producción")).not.toBeInTheDocument();
  });

  it("shows Volver a produccion and Completado buttons for files in termination", () => {
    renderProductionModal({
      ...baseOrder,
      order_production_files: [makeFile("file-1", PRODUCTION_FILE_STATUS.IN_TERMINATION)],
    });

    expect(screen.getByTitle("Volver a producción")).toBeInTheDocument();
    const completeButton = screen.getByRole("button", { name: "Completado" });
    expect(completeButton).toHaveAttribute("title", "Marcar completado");
    expect(completeButton).toBeEnabled();
    expect(screen.queryByTitle("Marcar en terminación")).not.toBeInTheDocument();
  });

  it("lets a completed file go back to termination while the order is still in Production", async () => {
    renderProductionModal({
      ...baseOrder,
      order_production_files: [
        makeFile("file-1", PRODUCTION_FILE_STATUS.COMPLETED),
        makeFile("file-2", PRODUCTION_FILE_STATUS.IN_PRODUCTION),
      ],
    });
    const row = screen.getAllByRole("group", { name: /Estado de/ })[0];
    const inRow = (name) => within(row).getByRole("button", { name });

    expect(inRow("Completado")).toHaveAttribute("aria-pressed", "true");
    expect(inRow("En terminación")).toBeEnabled();
    expect(inRow("En terminación")).toHaveAttribute("title", "Marcar en terminación");
    expect(inRow("En producción")).toBeDisabled();
    expect(screen.queryByText(/no se puede revertir/)).not.toBeInTheDocument();

    fireEvent.click(inRow("En terminación"));

    await waitFor(() => {
      expect(supabase.rpc).toHaveBeenCalledWith("update_production_file_status", {
        p_file_id: "file-1",
        p_next_status: PRODUCTION_FILE_STATUS.IN_TERMINATION,
        p_delivery_id: null,
      });
    });
  });

  it("locks completed files once the order was sent to Delivery", () => {
    renderProductionModal({
      ...baseOrder,
      status: ORDER_STATUS.IN_COMPLETED,
      order_production_files: [makeFile("file-1", PRODUCTION_FILE_STATUS.COMPLETED)],
    });

    ["En producción", "En terminación", "Completado"].forEach((name) => {
      expect(screen.getByRole("button", { name })).toBeDisabled();
    });
    expect(screen.getByRole("button", { name: "Completado" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("Completado · enviada a Entrega, no se puede revertir")).toBeInTheDocument();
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

    fireEvent.click(screen.getByRole("button", { name: "Completado" }));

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

  it("shows the status label in each segment of the control", () => {
    renderProductionModal({
      ...baseOrder,
      order_production_files: [
        makeFile("file-1", PRODUCTION_FILE_STATUS.IN_PRODUCTION),
        makeFile("file-2", PRODUCTION_FILE_STATUS.IN_TERMINATION),
      ],
    });

    expect(screen.getByTitle("Marcar en terminación")).toHaveTextContent("En terminación");
    expect(screen.getByTitle("Volver a producción")).toHaveTextContent("En producción");
    expect(screen.getByTitle("Marcar completado")).toHaveTextContent("Completado");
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

    fireEvent.click(document.querySelectorAll(".pp-file-row")[0].querySelector("button[title='Marcar en terminación']"));

    expect(screen.getAllByText("Estado actual: En terminación")).toHaveLength(1);
    expect(screen.getByText("Estado actual: En producción")).toBeInTheDocument();
    expect(modal.scrollTop).toBe(96);

    await act(async () => {
      request.resolve({
        data: { ...makeFile("file-1", PRODUCTION_FILE_STATUS.IN_TERMINATION), order_id: baseOrder.id },
        error: null,
      });
      await request.promise;
    });

    expect(screen.getAllByText("Estado actual: En terminación")).toHaveLength(1);
    expect(screen.getByText("Estado actual: En producción")).toBeInTheDocument();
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
    fireEvent.click(screen.getByRole("button", { name: "En terminación" }));
    expect(screen.getByText("Estado actual: En terminación")).toBeInTheDocument();

    await act(async () => {
      request.resolve({ data: null, error: new Error("failed") });
      await request.promise;
    });
    expect(await screen.findByText("No se pudo actualizar el estado del archivo. Intenta nuevamente.")).toBeInTheDocument();
    expect(screen.getByText("Estado actual: En producción")).toBeInTheDocument();
    supabase.rpc.mockImplementation(async (fnName, args) => {
      if (fnName === "will_complete_production_order") return { data: false, error: null };
      if (fnName === "update_production_file_status") {
        return { data: { ...makeFile(args.p_file_id, args.p_next_status), order_id: baseOrder.id }, error: null };
      }
      return { data: null, error: null };
    });
    fireEvent.click(screen.getByRole("button", { name: "En terminación" }));
    await waitFor(() => expect(supabase.rpc.mock.calls.filter(([name]) => name === "update_production_file_status")).toHaveLength(2));
  });

  it("rolls back when the RPC response does not include the committed file row", async () => {
    supabase.rpc.mockImplementation(async (fnName) => {
      if (fnName === "update_production_file_status") return { data: null, error: null };
      if (fnName === "will_complete_production_order") return { data: false, error: null };
      return { data: null, error: null };
    });
    renderProductionModal({ ...baseOrder, order_production_files: [makeFile("file-1")] });

    fireEvent.click(screen.getByRole("button", { name: "En terminación" }));
    expect(await screen.findByText("No se pudo actualizar el estado del archivo. Intenta nuevamente.")).toBeInTheDocument();
    expect(screen.getByText("Estado actual: En producción")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "En terminación" })).toBeEnabled();
  });

  it("synchronously ignores duplicate clicks for a file with an in-flight RPC", async () => {
    const request = deferred();
    supabase.rpc.mockImplementation((fnName) => (
      fnName === "will_complete_production_order"
        ? Promise.resolve({ data: false, error: null })
        : request.promise
    ));
    renderProductionModal({ ...baseOrder, order_production_files: [makeFile("file-1")] });
    const button = screen.getByRole("button", { name: "En terminación" });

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
      fireEvent.click(screen.getByRole("button", { name: "En terminación" }));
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
      const card = document.querySelectorAll(".pp-file-row")[index];
      fireEvent.click(card.querySelector("button[title='Marcar en terminación']"));
      await waitFor(() => {
        expect(card).toHaveTextContent("Estado actual: En terminación");
        expect(card.querySelector("button[title='Marcar completado']")).toBeEnabled();
      });
    }

    expect(supabase.rpc.mock.calls.filter(([name]) => name === "update_production_file_status")).toHaveLength(4);
    expect(document.querySelector(".production-order-detail-drawer")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(onRefresh).not.toHaveBeenCalled();
  });
});

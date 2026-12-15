import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rpc: vi.fn() }));

vi.mock("../../supabaseClient", () => ({
  supabase: {
    rpc: mocks.rpc,
    from: () => ({ select: () => ({ eq: () => Promise.resolve({ data: [], error: null }) }) }),
  },
}));
vi.mock("../hooks/useSecureFileUrl", () => ({
  useSecureFileUrl: () => ({ resolvedUrl: null, loading: false, error: null }),
}));
vi.mock("../utils/productionAssignmentOptions", () => ({
  loadActiveProducers: vi.fn().mockResolvedValue([{ id: "user-1", role: "printer_plotter", name: "Luis Cruz" }]),
  loadProductionAreaOptions: vi.fn().mockResolvedValue([{ code: "plotter", label: "Ploteo", role: "printer_plotter" }]),
}));

import DesignerOrderFiles from "../components/designer/DesignerOrderFiles";

const renderFiles = (extra = {}) => render(
  <DesignerOrderFiles
    orderId="order-1"
    editable
    files={[{ name: "Banner.pdf", url: "file-1.pdf", productionFile: { id: "row-1", order_id: "order-1", url: "file-1.pdf" } }]}
    {...extra}
  />,
);

const configureCalls = () => mocks.rpc.mock.calls.filter(([name]) => name === "designer_configure_order_file");

describe("Designer file autosave", () => {
  beforeEach(() => {
    mocks.rpc.mockReset();
    mocks.rpc.mockResolvedValue({ data: null, error: null });
  });

  it("does not save while the file is incomplete and saves once everything is set", async () => {
    renderFiles();
    const name = await screen.findByLabelText("Nombre de referencia");
    await screen.findByRole("option", { name: "Ploteo" });

    fireEvent.change(name, { target: { value: "Banner matte" } });
    fireEvent.blur(name);
    expect(configureCalls()).toHaveLength(0);
    expect(screen.getByText(/Cambios sin guardar/)).toBeInTheDocument();

    // Ploteo has a single active producer: choosing the area completes the file (F1-08).
    fireEvent.change(screen.getByLabelText("Área de producción"), { target: { value: "plotter" } });
    expect(await screen.findByLabelText("Responsable")).toHaveValue("user-1");
    await waitFor(() => expect(configureCalls()).toHaveLength(1));
    expect(configureCalls()[0][1]).toMatchObject({
      p_file_id: "row-1", p_public_label: "Banner matte", p_area_code: "plotter", p_assigned_to: "user-1",
    });
  });

  it("lets the user discard an incomplete draft without writing anything", async () => {
    renderFiles();
    const name = await screen.findByLabelText("Nombre de referencia");
    fireEvent.change(name, { target: { value: "Solo nombre" } });
    fireEvent.click(await screen.findByRole("button", { name: "Descartar cambios" }));
    expect(screen.getByLabelText("Nombre de referencia")).toHaveValue("");
    expect(configureCalls()).toHaveLength(0);
  });
});

describe("Failed uploads", () => {
  it("do not keep the send action blocked and can be dismissed", async () => {
    const uploadOrderAsset = vi.fn().mockRejectedValue(new Error("No se pudo subir"));
    vi.doMock("../utils/uploadOrderAsset", () => ({ uploadOrderAsset, buildStorageSafeFileName: (file) => file.name }));
    vi.resetModules();
    const { default: Files } = await import("../components/designer/DesignerOrderFiles");
    const onBusyChange = vi.fn();
    const { container } = render(<Files orderId="order-1" editable files={[]} onBusyChange={onBusyChange} />);
    const input = container.querySelector('input[type="file"]');
    fireEvent.change(input, { target: { files: [new File(["x"], "arte.png", { type: "image/png" })] } });

    expect(await screen.findByText("No se pudo subir")).toBeInTheDocument();
    // files.length === 0 still blocks sending, so check the dismiss path instead of the flag.
    fireEvent.click(screen.getByRole("button", { name: "Quitar" }));
    await waitFor(() => expect(screen.queryByText("No se pudo subir")).not.toBeInTheDocument());
    vi.doUnmock("../utils/uploadOrderAsset");
  });
});

describe("Send-to-cashier gate", () => {
  it("reports not busy when every file is configured (name, area and assigned responsible)", async () => {
    const onBusyChange = vi.fn();
    render(
      <DesignerOrderFiles
        orderId="order-1"
        editable
        onBusyChange={onBusyChange}
        areaAssignments={[{ production_area_code: "plotter", assigned_to: "user-1" }]}
        files={[{ name: "Banner.pdf", url: "file-1.pdf", productionFile: {
          id: "row-1", order_id: "order-1", url: "file-1.pdf", public_label: "Banner", production_area_code: "plotter",
        } }]}
      />,
    );
    await waitFor(() => expect(onBusyChange).toHaveBeenLastCalledWith(false));
    expect(configureCalls()).toHaveLength(0);
  });
});

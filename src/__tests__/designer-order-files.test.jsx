import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import DesignerOrderFiles from "../components/designer/DesignerOrderFiles";
import { loadActiveProducers } from "../utils/productionAssignmentOptions";
import { PRODUCTION_AREAS } from "../utils/constants";

const { rpc, uploadOrderAsset } = vi.hoisted(() => ({ rpc: vi.fn(), uploadOrderAsset: vi.fn() }));
vi.mock("../../supabaseClient", () => ({ supabase: { rpc } }));
vi.mock("../hooks/useSecureFileUrl", () => ({ useSecureFileUrl: () => ({ resolvedUrl: null }) }));
vi.mock("../utils/productionAssignmentOptions", () => ({
  loadActiveProducers: vi.fn(),
  loadProductionAreaOptions: vi.fn(async () => PRODUCTION_AREAS),
}));
vi.mock("../utils/uploadOrderAsset", async (importOriginal) => ({
  ...await importOriginal(),
  uploadOrderAsset,
}));

const existing = {
  name: "anterior.pdf",
  url: "r2://order-docs/anterior.pdf",
  productionFile: { id: "original", production_area_code: "ploteo" },
};
const replacement = new File(["pdf"], "nuevo.pdf", { type: "application/pdf" });

describe("Designer order file autosave", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    uploadOrderAsset.mockResolvedValue({ fileId: "uploaded-file" });
    rpc.mockResolvedValue({ error: null });
    loadActiveProducers.mockResolvedValue([{ id: "producer-digital", name: "Ana" }]);
  });

  it("attaches a dropped or selected file immediately using the completed upload ID", async () => {
    const refresh = vi.fn();
    const view = render(<DesignerOrderFiles orderId="order" files={[]} editable refresh={refresh} />);
    fireEvent.change(view.container.querySelector('input[type="file"]'), { target: { files: [replacement] } });
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("designer_mutate_order_file", expect.objectContaining({
      p_action: "add",
      p_order_file_id: "uploaded-file",
    })));
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
  });

  it("keeps the original visible and retries a failed replacement without uploading twice", async () => {
    rpc.mockResolvedValueOnce({ error: new Error("connection") });
    const view = render(<DesignerOrderFiles orderId="order" files={[existing]}
      areaAssignments={[{ production_area_code: "ploteo", assigned_to: "owner" }]} editable onReview={() => {}} />);
    fireEvent.change(view.container.querySelectorAll('input[type="file"]')[1], { target: { files: [replacement] } });
    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo guardar el cambio");
    expect(screen.getByText("anterior.pdf")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(rpc).toHaveBeenCalledTimes(2));
    expect(uploadOrderAsset).toHaveBeenCalledOnce();
    expect(rpc).toHaveBeenLastCalledWith("designer_mutate_order_file", expect.objectContaining({
      p_action: "replace",
      p_file_id: "original",
      p_expected_url: existing.url,
      p_order_file_id: "uploaded-file",
    }));
  });

  it("saves an area's change and removal without transferring another file", async () => {
    render(<DesignerOrderFiles orderId="order" files={[existing]}
      areaAssignments={[{ production_area_code: "digital", assigned_to: "existing-producer" }]} editable onReview={() => {}} />);
    fireEvent.change(screen.getByRole("combobox", { name: "Área de producción de anterior.pdf" }), {
      target: { value: "digital" },
    });
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("designer_mutate_order_file", expect.objectContaining({
      p_action: "area", p_area_code: "digital", p_expected_url: existing.url, p_assigned_to: null,
    })));
    const remove = screen.getByRole("button", { name: "Eliminar anterior.pdf" });
    await waitFor(() => expect(remove).toBeEnabled());
    fireEvent.click(remove);
    await waitFor(() => expect(rpc).toHaveBeenLastCalledWith("designer_mutate_order_file", expect.objectContaining({
      p_action: "remove", p_file_id: "original",
    })));
    expect(uploadOrderAsset).not.toHaveBeenCalled();
  });

  it("requires a producer in the same step before committing an unassigned area", async () => {
    render(<DesignerOrderFiles orderId="order" files={[existing]} editable />);
    fireEvent.change(screen.getByRole("combobox", { name: "Área de producción de anterior.pdf" }), {
      target: { value: "digital" },
    });
    expect(await screen.findByRole("option", { name: "Ana" })).toBeInTheDocument();
    expect(loadActiveProducers).toHaveBeenCalledWith(["digital_producer"]);
    expect(rpc).not.toHaveBeenCalled();
    fireEvent.change(screen.getByRole("combobox", { name: "Responsable de Digital" }), {
      target: { value: "producer-digital" },
    });
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("designer_mutate_order_file", expect.objectContaining({
      p_action: "area", p_area_code: "digital", p_assigned_to: "producer-digital",
    })));
  });

  it("offers a new producer if the existing assignment became unavailable", async () => {
    rpc.mockResolvedValueOnce({ error: { message: "PRODUCTION_ASSIGNEE_REQUIRED" } });
    render(<DesignerOrderFiles orderId="order" files={[existing]} editable
      areaAssignments={[{ production_area_code: "digital", assigned_to: "inactive" }]} />);
    fireEvent.change(screen.getByRole("combobox", { name: "Área de producción de anterior.pdf" }), {
      target: { value: "digital" },
    });
    expect(await screen.findByRole("option", { name: "Ana" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar asignación" }));
    expect(screen.queryByRole("combobox", { name: "Responsable de Digital" })).not.toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Área de producción de anterior.pdf" })).toHaveValue("ploteo");
    expect(rpc).toHaveBeenCalledTimes(1);
  });
});

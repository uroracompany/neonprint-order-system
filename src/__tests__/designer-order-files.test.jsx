import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import DesignerOrderFiles from "../components/designer/DesignerOrderFiles";
import { loadActiveProducers } from "../utils/productionAssignmentOptions";
import { PRODUCTION_AREAS } from "../utils/constants";

const { rpc, uploadOrderAsset } = vi.hoisted(() => ({ rpc: vi.fn(), uploadOrderAsset: vi.fn() }));
vi.mock("../../supabaseClient", () => {
  // Chainable query: select().eq().eq().single() resolves the freshly registered production-file row.
  const query = {
    select: () => query,
    eq: () => query,
    single: () => Promise.resolve({ data: { id: "new-row", url: "r2://order-docs/nuevo.pdf" }, error: null }),
    then: (resolve, reject) => Promise.resolve({ data: [], error: null }).then(resolve, reject),
  };
  return { supabase: { rpc, from: () => query } };
});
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
  productionFile: { id: "original", public_label: "Banner", production_area_code: "ploteo" },
};
const replacement = new File(["pdf"], "nuevo.pdf", { type: "application/pdf" });
const producers = [
  { id: "producer-digital", name: "Ana", role: "digital_producer" },
  { id: "existing-producer", name: "Luis", role: "digital_producer" },
];
const configureCalls = () => rpc.mock.calls.filter(([name]) => name === "designer_configure_order_file");

describe("Designer order file autosave", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    uploadOrderAsset.mockResolvedValue({ fileId: "uploaded-file" });
    rpc.mockResolvedValue({ error: null });
    loadActiveProducers.mockResolvedValue(producers);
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

  it("keeps the original visible when a replacement cannot be saved", async () => {
    rpc.mockResolvedValueOnce({ error: new Error("connection") });
    render(<DesignerOrderFiles orderId="order" files={[existing]}
      areaAssignments={[{ production_area_code: "ploteo", assigned_to: "owner" }]} editable onReview={() => {}} />);
    fireEvent.change(screen.getByLabelText("Reemplazar anterior.pdf"), { target: { files: [replacement] } });
    expect(await screen.findByRole("alert")).toHaveTextContent("connection");
    expect(screen.getByRole("button", { name: "Ver anterior.pdf" })).toBeInTheDocument();
    expect(uploadOrderAsset).toHaveBeenCalledOnce();
  });

  it("saves an area change once the responsible is set, and removal without transferring another file", async () => {
    render(<DesignerOrderFiles orderId="order" files={[existing]}
      areaAssignments={[{ production_area_code: "digital", assigned_to: "existing-producer" }]} editable onReview={() => {}} />);
    await screen.findByRole("option", { name: "Ana" }).catch(() => null);
    fireEvent.change(screen.getByLabelText("Área de producción"), { target: { value: "digital" } });
    await waitFor(() => expect(configureCalls()).toHaveLength(1));
    expect(configureCalls()[0][1]).toMatchObject({
      p_area_code: "digital", p_expected_url: existing.url, p_assigned_to: "existing-producer", p_public_label: "Banner",
    });
    const remove = screen.getByRole("button", { name: "Eliminar anterior.pdf" });
    await waitFor(() => expect(remove).toBeEnabled());
    fireEvent.click(remove);
    await waitFor(() => expect(rpc).toHaveBeenLastCalledWith("designer_mutate_order_file", expect.objectContaining({
      p_action: "remove", p_file_id: "original",
    })));
    expect(uploadOrderAsset).not.toHaveBeenCalled();
  });

  it("requires a responsible in the same step before committing an unassigned area", async () => {
    render(<DesignerOrderFiles orderId="order" files={[existing]} editable />);
    fireEvent.change(await screen.findByLabelText("Área de producción"), { target: { value: "digital" } });
    expect(await screen.findByRole("option", { name: "Ana" })).toBeInTheDocument();
    expect(loadActiveProducers).toHaveBeenCalledWith(expect.arrayContaining(["digital_producer"]));
    expect(configureCalls()).toHaveLength(0);
    fireEvent.change(screen.getByLabelText("Responsable"), { target: { value: "producer-digital" } });
    await waitFor(() => expect(configureCalls()).toHaveLength(1));
    expect(configureCalls()[0][1]).toMatchObject({ p_area_code: "digital", p_assigned_to: "producer-digital" });
  });

  it("asks for a new responsible if the existing assignment became unavailable", async () => {
    render(<DesignerOrderFiles orderId="order" files={[existing]} editable
      areaAssignments={[{ production_area_code: "digital", assigned_to: "inactive" }]} />);
    fireEvent.change(await screen.findByLabelText("Área de producción"), { target: { value: "digital" } });
    expect(await screen.findByRole("option", { name: "Ana" })).toBeInTheDocument();
    // The stale assignee is not offered, so nothing is saved until a valid responsible is picked.
    expect(screen.getByLabelText("Responsable")).toHaveValue("");
    expect(configureCalls()).toHaveLength(0);
  });
});

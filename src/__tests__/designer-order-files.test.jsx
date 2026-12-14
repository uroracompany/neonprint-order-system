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

  it("shows a check when idle and a spinner with \"Guardando…\" while an upload is running", async () => {
    let finishUpload;
    uploadOrderAsset.mockImplementation(() => new Promise((resolve) => { finishUpload = () => resolve({ fileId: "uploaded-file" }); }));
    const view = render(<DesignerOrderFiles orderId="order" files={[]} editable refresh={vi.fn()} />);
    const indicator = () => view.container.querySelector(".designer-order-files__save-state");

    expect(indicator()).toHaveTextContent("Guardado automático");
    expect(indicator().querySelector("svg")).toBeInTheDocument();
    expect(indicator()).not.toHaveClass("is-saving");

    fireEvent.change(view.container.querySelector('input[type="file"]'), { target: { files: [replacement] } });

    await waitFor(() => expect(indicator()).toHaveClass("is-saving"));
    expect(indicator()).toHaveTextContent("Guardando…");
    expect(indicator().querySelector(".designer-order-files__save-spinner")).toBeInTheDocument();

    finishUpload();
    await waitFor(() => expect(indicator()).not.toHaveClass("is-saving"));
    expect(indicator()).toHaveTextContent("Guardado automático");
  });

  it("opens the file preview centred (like the voucher), not as the side panel", () => {
    const onReview = vi.fn();
    render(<DesignerOrderFiles orderId="order" files={[existing]} editable onReview={onReview} />);

    fireEvent.click(screen.getByRole("button", { name: "Ver anterior.pdf" }));

    expect(onReview).toHaveBeenCalledWith({ url: existing.url, name: existing.name, centered: true });
  });

  describe("dropping a file anywhere in the Files tab", () => {
    // `types` is what the browser exposes while dragging a real file.
    const fileDrag = () => ({ dataTransfer: { types: ["Files"], files: [replacement] } });
    const addCalls = () => rpc.mock.calls.filter(([name, args]) => name === "designer_mutate_order_file" && args.p_action === "add");

    it("adds a file dropped on an existing file row", async () => {
      const refresh = vi.fn();
      const view = render(<DesignerOrderFiles orderId="order" files={[existing]} editable refresh={refresh} />);

      fireEvent.drop(view.container.querySelector(".designer-file-row"), fileDrag());

      await waitFor(() => expect(addCalls()).toHaveLength(1));
      expect(addCalls()[0][1]).toEqual(expect.objectContaining({ p_order_file_id: "uploaded-file" }));
      expect(uploadOrderAsset).toHaveBeenCalledTimes(1);
    });

    it("adds a file dropped on the blank area of the tab (the section itself)", async () => {
      render(<DesignerOrderFiles orderId="order" files={[existing]} editable refresh={vi.fn()} />);

      fireEvent.drop(screen.getByLabelText("Archivos de producción"), fileDrag());

      await waitFor(() => expect(addCalls()).toHaveLength(1));
    });

    it("adds a file dropped on the empty-state zone exactly once", async () => {
      const view = render(<DesignerOrderFiles orderId="order" files={[]} editable refresh={vi.fn()} />);

      fireEvent.drop(view.container.querySelector(".designer-file-empty-drop"), fileDrag());

      await waitFor(() => expect(addCalls()).toHaveLength(1));
      expect(uploadOrderAsset).toHaveBeenCalledTimes(1);
    });

    it("highlights the whole tab while a real file is dragged over it and clears it on leave", () => {
      const view = render(<DesignerOrderFiles orderId="order" files={[existing]} editable refresh={vi.fn()} />);
      const section = screen.getByLabelText("Archivos de producción");
      const row = view.container.querySelector(".designer-file-row");

      fireEvent.dragOver(row, fileDrag());
      expect(section).toHaveClass("is-drop-target");

      fireEvent.dragLeave(row, { relatedTarget: null });
      expect(section).not.toHaveClass("is-drop-target");
    });

    it("does not accept a drop on a tab that is not editable", () => {
      const view = render(<DesignerOrderFiles orderId="order" files={[existing]} refresh={vi.fn()} />);
      const row = view.container.querySelector(".designer-file-row");

      expect(fireEvent.dragOver(row, fileDrag())).toBe(true);
      fireEvent.drop(row, fileDrag());

      expect(uploadOrderAsset).not.toHaveBeenCalled();
      expect(screen.getByLabelText("Archivos de producción")).not.toHaveClass("is-drop-target");
    });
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

  it("removes a file that was uploaded but never attached (no production row) by its storage record", async () => {
    const refresh = vi.fn();
    const unattached = { name: "huerfano.pdf", url: "r2://bucket/orders/o/design/huerfano.pdf", orderFile: { id: "of-orphan" } };
    render(<DesignerOrderFiles orderId="order" files={[unattached]} editable refresh={refresh} />);
    fireEvent.click(screen.getByRole("button", { name: "Eliminar huerfano.pdf" }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("designer_remove_unattached_order_file", { p_order_id: "order", p_order_file_id: "of-orphan" }));
    expect(rpc).not.toHaveBeenCalledWith("designer_mutate_order_file", expect.anything());
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("shows a readable message instead of a raw database error when removal fails", async () => {
    rpc.mockImplementation(async (name) => {
      if (name === "designer_remove_unattached_order_file") throw new Error('Could not find the function public.designer_remove_unattached_order_file in the schema cache');
      return { error: null };
    });
    render(<DesignerOrderFiles orderId="order" files={[{ name: "huerfano.pdf", url: "r2://b/o/h.pdf", orderFile: { id: "of-orphan" } }]} editable refresh={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Eliminar huerfano.pdf" }));
    const alert = await screen.findByRole("alert");
    expect(alert).not.toHaveTextContent(/schema cache|public\./);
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

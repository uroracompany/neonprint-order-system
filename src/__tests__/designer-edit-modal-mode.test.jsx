import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import DesignerEditOrderModal from "../components/orders/DesignerEditOrderModal";

const { from, rpc, uploadOrderAsset, resolveOrderAssetUrl } = vi.hoisted(() => ({
  from: vi.fn(),
  rpc: vi.fn(),
  uploadOrderAsset: vi.fn(),
  resolveOrderAssetUrl: vi.fn(),
}));
vi.mock("../../supabaseClient", () => ({ supabase: { from, rpc } }));
vi.mock("../utils/uploadOrderAsset", () => ({ uploadOrderAsset }));
vi.mock("../utils/fileAccess", () => ({ resolveOrderAssetUrl }));

const client = { id: "client-42", name: "Neon Client", phone: "8295551234" };
const alternateClient = { id: "client-99", name: "Cliente alternativo", phone: "8095559988" };
const internalOrder = {
  id: "a1b2c3d4-0000-0000-0000-000000000001",
  client_id: client.id,
  client_name: client.name,
  client_contact: client.phone,
  order_type: "normal",
  description: "Vinil para fachada",
  delivery_date: "2026-12-10",
  material: "Vinil",
  termination_type: "Corte",
  order_design_type: "INTERNAL_DESING",
  status: "in_Design",
  created_by: "designer-1",
  designer_id: "designer-1",
  updated_at: "2026-12-05T12:00:00Z",
  order_file_url: '["r2://order-docs/keep.pdf"]',
  preview_image: "r2://order-previews/keep.png",
  reference_images: ["r2://order-docs/ref.jpg"],
  order_production_files: [{
    id: "asset-1",
    url: "r2://order-docs/keep.pdf",
    filename: "keep.pdf",
    public_label: "Arte existente",
    production_area_code: "print",
    material_names: ["Vinil"],
    termination_name: "Corte",
    design_asset_role: "internal_deliverable",
  }],
};
const externalOrder = {
  ...internalOrder,
  order_design_type: "EXTERNAL_DESING",
  order_production_files: [{
    id: "asset-external",
    url: "r2://order-docs/source.ai",
    filename: "source.ai",
    public_label: "Arte de fachada",
    production_area_code: "print",
    material_names: ["Vinil"],
    termination_name: "Corte",
    design_asset_role: "client_source",
  }],
};

const renderEditor = (order = internalOrder, onClose = vi.fn(), onSaved = vi.fn()) => render(
  <DesignerEditOrderModal
    open
    order={order}
    clients={[client]}
    onClose={onClose}
    onSaved={onSaved}
  />,
);

describe("DesignerEditOrderModal por modalidad", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    from.mockImplementation(() => ({
      select: () => ({ eq: () => ({ eq: () => ({ limit: () => Promise.resolve({ data: [], error: null }) }) }) }),
    }));
    rpc.mockResolvedValue({ data: internalOrder, error: null });
    uploadOrderAsset.mockReset();
    resolveOrderAssetUrl.mockResolvedValue("https://cdn.test/voucher.png");
  });

  it("reuses the New Order shell and only shows editable order data", async () => {
    renderEditor();

    const dialog = await screen.findByRole("dialog", { name: /Editar orden #A1B2C3D4/i });
    expect(dialog).toHaveClass("ps-modal", "wide", "ps-create-order-modal", "ps-modal-form-visual", "pd-create-order-modal");
    expect(dialog.querySelector(".ps-modal-header")).toHaveClass("ps-modal-header");
    expect(dialog.querySelector(".ps-modal-header")).toHaveClass("is-sticky");
    expect(dialog.querySelector(".ps-modal-stripe")).toBeNull();
    const footer = dialog.querySelector(".ps-modal-footer");
    expect(footer).toBeInTheDocument();
    expect(footer).toContainElement(within(dialog).getByRole("button", { name: "Cancelar" }));
    expect(footer).toContainElement(within(dialog).getByRole("button", { name: "Guardar cambios" }));
    expect(footer.querySelector(".pd-create-order-readiness")).toHaveTextContent("Todos los campos están listos para guardar.");
    expect(within(dialog).getByRole("button", { name: "Guardar cambios" })).toHaveAttribute("form", "designer-full-order-edit-form");
    expect(dialog.querySelector(".ps-modal-body .ps-form-actions")).not.toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Cliente registrado" })).toBeInTheDocument();

    expect(within(dialog).queryByLabelText(/Nombre del cliente/)).not.toBeInTheDocument();
    expect(within(dialog).queryByLabelText(/Telefono \/ Contacto/)).not.toBeInTheDocument();
    expect(within(dialog).queryByLabelText(/Número de Facturación/)).not.toBeInTheDocument();
    expect(within(dialog).getByLabelText(/Descripción del trabajo/)).toHaveValue(internalOrder.description);
    expect(within(dialog).getByLabelText("Normal")).toBeChecked();
    expect(within(dialog).queryByLabelText(/Diseño Interno/)).not.toBeInTheDocument();
    expect(within(dialog).queryByLabelText(/Diseño Externo/)).not.toBeInTheDocument();
    expect(within(dialog).getByRole("checkbox", { name: "Por definir" })).not.toBeChecked();
    expect(within(dialog).getByLabelText(/Fecha de entrega/)).toHaveValue(internalOrder.delivery_date);
    expect(within(dialog).queryByText("(opcional)")).not.toBeInTheDocument();
    expect(dialog.querySelector("[data-testid='designer-order-create-layout']")).toBeInTheDocument();
    expect(within(dialog).getByRole("complementary", { name: /Voucher de la orden/ })).toBeInTheDocument();
    expect(within(dialog).queryByLabelText("Material")).not.toBeInTheDocument();
    expect(within(dialog).queryByLabelText("Terminación")).not.toBeInTheDocument();

    expect(within(dialog).queryByText("Archivos activos")).not.toBeInTheDocument();
    expect(within(dialog).queryByLabelText("Agregar archivos de diseño")).not.toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Cambiar voucher" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Eliminar Voucher" })).toBeInTheDocument();
    expect(within(dialog).queryByLabelText("Agregar imágenes de referencia")).not.toBeInTheDocument();
  });

  it("submits general fields only for an internal order so existing assets remain untouched", async () => {
    const user = userEvent.setup();
    renderEditor();
    await screen.findByRole("dialog");
    await user.clear(screen.getByLabelText(/Descripción del trabajo/));
    await user.type(screen.getByLabelText(/Descripción del trabajo/), "Descripción corregida");
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));

    await waitFor(() => expect(rpc).toHaveBeenCalledWith("designer_update_full_order", expect.objectContaining({
      p_changes: {
        client_id: client.id,
        order_type: "normal",
        description: "Descripción corregida",
        delivery_date: "2026-12-10",
        order_design_type: "INTERNAL_DESING",
      },
      p_active_file_specs: [],
      p_new_production_files: [],
    })));
    const payload = rpc.mock.calls[0][1].p_changes;
    expect(payload).not.toHaveProperty("order_file_url");
    expect(payload).not.toHaveProperty("preview_image");
    expect(payload).not.toHaveProperty("reference_images");
  });

  it("updates the order relation without showing autocompleted client snapshots", async () => {
    const user = userEvent.setup();
    render(
      <DesignerEditOrderModal
        open
        order={internalOrder}
        clients={[client, alternateClient]}
        onClose={vi.fn()}
      />,
    );

    await user.click(await screen.findByRole("button", { name: "Cliente registrado" }));
    await user.click(await screen.findByRole("option", { name: /Cliente alternativo/ }));

    expect(screen.queryByLabelText(/Nombre del cliente/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Telefono \/ Contacto/)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("designer_update_full_order", expect.objectContaining({
      p_changes: expect.objectContaining({ client_id: alternateClient.id }),
    })));
  });

  it("preserves the external mode and existing assets on save without showing asset controls", async () => {
    const user = userEvent.setup();
    renderEditor(externalOrder);

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).queryByLabelText(/Diseño Interno/)).not.toBeInTheDocument();
    expect(within(dialog).queryByLabelText(/Diseño Externo/)).not.toBeInTheDocument();
    expect(within(dialog).queryByLabelText("Agregar archivos de diseño")).not.toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Cambiar voucher" })).toBeInTheDocument();
    expect(within(dialog).queryByLabelText("Agregar imágenes de referencia")).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Guardar cambios" }));

    await waitFor(() => expect(rpc).toHaveBeenCalledWith("designer_update_full_order", expect.objectContaining({
      p_changes: expect.objectContaining({ order_design_type: "EXTERNAL_DESING" }),
      p_active_file_specs: [],
      p_new_production_files: [],
    })));
    const payload = rpc.mock.calls[0][1].p_changes;
    expect(payload).not.toHaveProperty("order_file_url");
    expect(payload).not.toHaveProperty("preview_image");
    expect(payload).not.toHaveProperty("reference_images");
    expect(uploadOrderAsset).not.toHaveBeenCalled();
  });
});

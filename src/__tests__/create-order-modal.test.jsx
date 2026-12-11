import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { waitFor } from "@testing-library/react";

const { rpc, uploadOrderAsset } = vi.hoisted(() => ({
  rpc: vi.fn(),
  uploadOrderAsset: vi.fn(),
}));

vi.mock("../../supabaseClient", () => ({ supabase: { rpc } }));
vi.mock("../utils/uploadOrderAsset", async (importOriginal) => ({
  ...(await importOriginal()),
  uploadOrderAsset,
}));

import CreateOrderModal, { Modal } from "../components/orders/CreateOrderModal";

const draftKey = "neonprint:create-order-draft:v1:user-1";

const renderModal = (props = {}) => render(
  <CreateOrderModal
    open
    onClose={vi.fn()}
    userId="user-1"
    materialOptions={[]}
    {...props}
  />
);

describe("CreateOrderModal close behavior", () => {
  afterEach(() => {
    window.sessionStorage.clear();
    rpc.mockReset();
    uploadOrderAsset.mockReset();
  });

  it("does not restore a legacy session draft when opened", () => {
    window.sessionStorage.setItem(draftKey, JSON.stringify({ invoice_number: "FAC-ANTERIOR" }));

    renderModal();

    expect(screen.getByPlaceholderText("Ej: FAC-001-2024")).toHaveValue("");
  });

  it("clears entered fields and the legacy draft when closed", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    window.sessionStorage.setItem(draftKey, JSON.stringify({ invoice_number: "FAC-ANTERIOR" }));

    renderModal({ onClose });
    const invoiceInput = screen.getByPlaceholderText("Ej: FAC-001-2024");
    await user.type(invoiceInput, "FAC-NUEVA");

    await user.click(screen.getByRole("button", { name: "Cerrar modal" }));

    expect(onClose).toHaveBeenCalledOnce();
    expect(invoiceInput).toHaveValue("");
    expect(window.sessionStorage.getItem(draftKey)).toBeNull();
  });

  it("muestra un teléfono internacional seleccionado sin recortarlo ni exigir prefijo dominicano", () => {
    renderModal({
      clientToSelect: {
        id: "client-international",
        name: "Cliente Internacional",
        phone: "+44 20 7946 0958",
      },
    });

    expect(screen.getByDisplayValue("+44 20 7946 0958")).toBeDisabled();
    expect(screen.queryByText(/República Dominicana|809, 829 o 849/i)).not.toBeInTheDocument();
  });

  it("keeps Designer creation focused on order data and hides auto-filled fields", () => {
    renderModal({
      creationMode: "designer",
      clientToSelect: { id: "client-1", name: "Cliente registrado", phone: "+595 981 123456" },
    });

    expect(screen.getByRole("dialog")).toHaveClass("wide");
    expect(screen.queryByRole("list", { name: "Progreso de creación" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Crear Orden" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Nombre del cliente")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Telefono / Contacto")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Número de Facturación")).not.toBeInTheDocument();
    expect(screen.queryByText("Tipo de diseño")).not.toBeInTheDocument();
    expect(screen.queryByText("Diseño Interno")).not.toBeInTheDocument();
    expect(screen.queryByText("Diseño Externo")).not.toBeInTheDocument();
    expect(screen.queryByText("Imágenes de referencia")).not.toBeInTheDocument();
    expect(screen.queryByText("Archivos de diseño")).not.toBeInTheDocument();
    expect(screen.queryByText("Imagen de orden de trabajo")).not.toBeInTheDocument();
  });

  it("requires a Voucher before creating a Designer order", async () => {
    const user = userEvent.setup();
    rpc.mockResolvedValue({ data: { id: "order-1" }, error: null });
    renderModal({
      creationMode: "designer",
      clientToSelect: { id: "client-1", name: "Cliente registrado", phone: "+595 981 123456" },
    });

    await user.type(screen.getByPlaceholderText("Describe el trabajo solicitado por el cliente..."), "Cartel para el local");
    await user.click(screen.getByText("Orden Normal"));
    fireEvent.change(document.querySelector('input[type="date"]'), { target: { value: "2026-12-20" } });
    await user.click(screen.getByRole("button", { name: "Crear Orden" }));

    expect(await screen.findByText("Debes adjuntar el Voucher de la orden.")).toBeInTheDocument();
    expect(rpc).not.toHaveBeenCalled();
    expect(uploadOrderAsset).not.toHaveBeenCalled();
  });

  it("uploads the Designer Voucher and binds it to order creation through the existing preview asset flow", async () => {
    const user = userEvent.setup();
    const voucher = new File(["voucher"], "voucher.jpg", { type: "image/jpeg" });
    uploadOrderAsset.mockResolvedValue({
      preorder: {
        provider: "supabase",
        bucket: "order-previews",
        objectKey: "orders/order-1/preview/voucher.jpg",
      },
    });
    renderModal({
      creationMode: "designer",
      clientToSelect: { id: "client-1", name: "Cliente registrado", phone: "+595 981 123456" },
    });

    const voucherGroup = await screen.findByRole("group", { name: "Subir Voucher" });
    expect(voucherGroup.closest(".pd-order-create-layout")).toBeInTheDocument();
    expect(voucherGroup.closest(".pd-order-create-voucher")).toBeInTheDocument();

    await user.type(screen.getByPlaceholderText("Describe el trabajo solicitado por el cliente..."), "Cartel para el local");
    await user.click(screen.getByText("Orden Normal"));
    fireEvent.change(document.querySelector('input[type="date"]'), { target: { value: "2026-12-20" } });
    await user.upload(voucherGroup.querySelector('input[type="file"]'), voucher);
    expect(await screen.findByRole("img", { name: "Voucher de la orden" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Crear Orden" }));

    await waitFor(() => expect(rpc).toHaveBeenCalledWith("designer_create_order_with_file_specifications", expect.any(Object)));
    expect(uploadOrderAsset).toHaveBeenCalledWith(expect.objectContaining({
      bucket: "order-previews",
      file: voucher,
      deferR2Binding: true,
    }));
    expect(rpc).toHaveBeenCalledWith("designer_create_order_with_file_specifications", expect.objectContaining({
      p_order: expect.objectContaining({
        preview_image: "supabase://order-previews/orders/order-1/preview/voucher.jpg",
      }),
      p_asset_refs: [expect.objectContaining({
        provider: "supabase",
        bucket: "order-previews",
        objectKey: "orders/order-1/preview/voucher.jpg",
        target: "preview",
      })],
    }));
  });

  it("keeps the shared seller creation form in its existing single-step mode", () => {
    renderModal({ creationMode: "seller" });
    expect(screen.getByRole("dialog")).toHaveClass("narrow");
    expect(screen.queryByRole("list", { name: "Progreso de creación" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Crear Orden" })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Subir Voucher" })).not.toBeInTheDocument();
  });

  it("creates a Designer internal order with the required Voucher", async () => {
    const user = userEvent.setup();
    rpc.mockResolvedValue({ data: { id: "order-1" }, error: null });
    uploadOrderAsset.mockResolvedValue("https://storage.example/voucher.jpg");
    renderModal({
      creationMode: "designer",
      clientToSelect: { id: "client-1", name: "Cliente registrado", phone: "+595 981 123456" },
    });

    const voucherGroup = screen.getByRole("group", { name: "Subir Voucher" });
    await user.upload(voucherGroup.querySelector('input[type="file"]'), new File(["voucher"], "voucher.jpg", { type: "image/jpeg" }));
    await user.type(screen.getByPlaceholderText("Describe el trabajo solicitado por el cliente..."), "Cartel para el local");
    await user.click(screen.getByText("Orden Normal"));
    fireEvent.change(document.querySelector('input[type="date"]'), { target: { value: "2026-12-20" } });
    await user.click(screen.getByRole("button", { name: "Crear Orden" }));

    await waitFor(() => expect(rpc).toHaveBeenCalledOnce());
    expect(rpc).toHaveBeenCalledWith("designer_create_order_with_file_specifications", expect.objectContaining({
      p_order: expect.objectContaining({
        client_id: "client-1",
        client_name: "Cliente registrado",
        client_contact: "+595 981 123456",
        order_design_type: "INTERNAL_DESING",
        invoice_assignment_mode: "cashier",
      }),
      p_production_files: [],
      p_asset_refs: [],
    }));
    expect(uploadOrderAsset).toHaveBeenCalledWith(expect.objectContaining({ bucket: "order-previews", deferR2Binding: true }));
  });

  it("does not submit a Designer order when its required client and job data are missing", async () => {
    const user = userEvent.setup();
    renderModal({ creationMode: "designer" });

    await user.click(screen.getByRole("button", { name: "Crear Orden" }));

    expect(screen.getByText("Por favor, corrige los errores en el formulario.")).toBeInTheDocument();
    expect(rpc).not.toHaveBeenCalled();
    expect(uploadOrderAsset).not.toHaveBeenCalled();
  });

  it("shows missing required client contact beside the Designer client selector", async () => {
    const user = userEvent.setup();
    renderModal({
      creationMode: "designer",
      clientToSelect: { id: "client-1", name: "Cliente sin teléfono", phone: "" },
    });

    await user.type(screen.getByPlaceholderText("Describe el trabajo solicitado por el cliente..."), "Cartel para el local");
    await user.click(screen.getByText("Orden Normal"));
    fireEvent.change(document.querySelector('input[type="date"]'), { target: { value: "2026-12-20" } });
    await user.click(screen.getByRole("button", { name: "Crear Orden" }));

    const clientField = screen.getByRole("button", { name: "Cliente registrado" }).closest(".ps-field");
    const clientSelector = within(clientField).getByRole("button", { name: "Cliente registrado" });
    const clientError = within(clientField).getByRole("alert");
    expect(clientError).toHaveTextContent(/Selecciona un cliente registrado con tel[eé]fono\./);
    expect(clientSelector).toHaveAttribute("aria-invalid", "true");
    expect(clientSelector).toHaveAttribute("aria-describedby", clientError.id);
    await waitFor(() => expect(clientSelector).toHaveFocus());
    expect(rpc).not.toHaveBeenCalled();
  });

  it("abre Detalles al seleccionar un archivo nuevo y refleja su estado incompleto", async () => {
    const user = userEvent.setup();
    renderModal();

    await user.click(screen.getByText("Diseño Externo"));
    const designFilesInput = document.querySelector('input[type="file"][multiple]');
    const file = new File(["pdf"], "arte.pdf", { type: "application/pdf" });
    fireEvent.change(designFilesInput, { target: { files: [file] } });

    expect(await screen.findByText("Sin referencia")).toBeInTheDocument();
    expect(screen.queryByText("arte.pdf")).not.toBeInTheDocument();
    const detailsButton = await screen.findByRole("button", { name: "Detalles de arte.pdf" });
    expect(detailsButton).not.toHaveClass("fc-file-action-attention");
    expect(detailsButton).toHaveAttribute("title", "Detalles de arte.pdf");
    expect(screen.getByRole("heading", { name: "Detalles de Archivo" })).toBeInTheDocument();
    const detailsDialog = screen.getByRole("heading", { name: "Detalles de Archivo" }).closest('[role="dialog"]');
    await user.click(within(detailsDialog).getByRole("button", { name: "Cancelar" }));
    await user.click(await screen.findByRole("button", { name: "Detalles de arte.pdf" }));
    expect(await screen.findByRole("heading", { name: "Detalles de Archivo" })).toBeInTheDocument();
  });

  it("cambia a Editar cuando los detalles están completos y vuelve a abrir el mismo borrador", async () => {
    const user = userEvent.setup();
    renderModal({
      productionCatalog: {
        materials: { ploteo: ["Lona"] },
        terminations: { ploteo: ["Mate"] },
      },
    });
    await user.click(screen.getByText("Diseño Externo"));
    const uploadInput = document.querySelector('input[type="file"][multiple]');
    await user.upload(uploadInput, new File(["pdf"], "arte.pdf", { type: "application/pdf" }));

    const detailsHeading = await screen.findByRole("heading", { name: "Detalles de Archivo" });
    const detailsDialog = detailsHeading.closest('[role="dialog"]');
    const details = within(detailsDialog);
    await user.type(await details.findByLabelText("Nombre visible en seguimiento"), "Banner principal");
    await user.selectOptions(await details.findByLabelText("Área de producción"), "ploteo");
    expect(details.queryByRole("combobox", { name: "Materiales" })).not.toBeInTheDocument();
    expect(details.queryByRole("button", { name: "Terminación" })).not.toBeInTheDocument();
    await user.click(await details.findByRole("button", { name: "Guardar Detalles" }));

    expect(await screen.findByText("Banner principal")).toBeInTheDocument();
    expect(screen.queryByText("arte.pdf")).not.toBeInTheDocument();
    const editButton = await screen.findByRole("button", { name: "Editar detalles de arte.pdf" });
    expect(editButton).toHaveTextContent("Editar");
    expect(editButton).toHaveAttribute("title", "Editar detalles de arte.pdf");
    await user.click(editButton);
    const reopenedHeading = await screen.findByRole("heading", { name: "Detalles de Archivo" });
    expect(within(reopenedHeading.closest('[role="dialog"]')).getByLabelText("Nombre visible en seguimiento"))
      .toHaveValue("Banner principal");
  }, 15000);

  it("abre los detalles del primer archivo válido al seleccionar varios archivos", async () => {
    const user = userEvent.setup();
    renderModal();
    await user.click(screen.getByText("Diseño Externo"));
    const designFilesInput = document.querySelector('input[type="file"][multiple]');
    const first = new File(["pdf"], "primero.pdf", { type: "application/pdf" });
    const second = new File(["pdf"], "segundo.pdf", { type: "application/pdf" });

    await user.upload(designFilesInput, [first, second]);

    expect(await screen.findByRole("heading", { name: "Detalles de Archivo" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Detalles de primero.pdf" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Detalles de segundo.pdf" })).toBeInTheDocument();
  });

  it("no abre detalles para una selección rechazada", async () => {
    const user = userEvent.setup();
    renderModal();
    await user.click(screen.getByText("Diseño Externo"));
    const designFilesInput = document.querySelector('input[type="file"][multiple]');

    fireEvent.change(designFilesInput, {
      target: { files: [new File(["bad"], "script.exe", { type: "application/octet-stream" })] },
    });

    expect(await screen.findByText(/no es un adjunto permitido/i)).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /Detalles:/ })).not.toBeInTheDocument();
  });

  it("usa la variante visual compartida con el editor de detalles", () => {
    renderModal();

    expect(screen.getByRole("dialog")).toHaveClass("ps-create-order-modal");
  });

  it("mantiene referencias visibles en Crear interno y oculta archivos fuente/preview", async () => {
    const user = userEvent.setup();
    renderModal();

    await user.click(screen.getByText("Diseño Interno"));

    expect(screen.getByText("Imágenes de referencia")).toBeInTheDocument();
    expect(screen.queryByText("Archivos de diseño")).not.toBeInTheDocument();
    expect(screen.queryByText("Imagen de orden de trabajo")).not.toBeInTheDocument();
  });

  it("mantiene las acciones en un footer fijo separado del cuerpo desplazable", () => {
    renderModal();

    const dialog = screen.getByRole("dialog");
    const footer = dialog.querySelector(".ps-modal-footer");

    expect(footer).toBeInTheDocument();
    expect(footer).toContainElement(screen.getByRole("button", { name: "Cancelar" }));
    expect(footer).toContainElement(screen.getByRole("button", { name: "Crear Orden" }));
    expect(dialog.querySelector(".ps-modal-body .ps-form-actions")).not.toBeInTheDocument();
  });

  it("no muestra separadores de Datos del cliente ni Detalles del trabajo", () => {
    renderModal();

    const dialog = screen.getByRole("dialog");
    expect(screen.queryByText("Datos del cliente")).not.toBeInTheDocument();
    expect(screen.queryByText("Detalles del trabajo")).not.toBeInTheDocument();
    expect(dialog.querySelector(".ps-form-section-title")).not.toBeInTheDocument();
  });
});

describe("Shared Modal header actions", () => {
  it("renders optional actions beside the header while keeping the dialog name tied to its title", () => {
    render(
      <Modal
        open
        title="Orden #1234"
        onClose={() => {}}
        headerActions={<button type="button">Link de seguimiento</button>}
      >
        <p>Contenido</p>
      </Modal>,
    );

    const dialog = screen.getByRole("dialog", { name: "Orden #1234" });
    const header = dialog.querySelector(".ps-modal-header");
    const title = dialog.querySelector(`#${dialog.getAttribute("aria-labelledby")}`);
    const action = within(header).getByRole("button", { name: "Link de seguimiento" });

    expect(title).toHaveTextContent("Orden #1234");
    expect(title).not.toContainElement(action);
    expect(action.compareDocumentPosition(dialog.querySelector(".ps-modal-close")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

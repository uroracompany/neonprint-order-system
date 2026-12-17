import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
const DESIGNER_BUSINESS_DATE = "2026-12-10";

const mockDesignerBusinessDate = (responses = [DESIGNER_BUSINESS_DATE]) => {
  let dateCall = 0;
  rpc.mockImplementation(async (functionName) => {
    if (functionName === "designer_get_business_date") {
      const response = responses[Math.min(dateCall, responses.length - 1)];
      dateCall += 1;
      return typeof response === "function" ? response() : { data: response, error: null };
    }
    if (functionName === "designer_create_order_with_voucher") {
      return { data: { id: "order-1" }, error: null };
    }
    return { data: null, error: null };
  });
};

const uploadDesignerVoucher = async (user, name = "voucher.png") => {
  const zone = screen.getByRole("button", { name: /Voucher/i });
  await user.upload(zone.querySelector('input[type="file"]'), new File(["image"], name, { type: "image/png" }));
};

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
  beforeEach(() => {
    mockDesignerBusinessDate();
  });

  afterEach(() => {
    window.sessionStorage.clear();
    rpc.mockReset();
    uploadOrderAsset.mockReset();
    vi.useRealTimers();
  });

  it("mantiene la facturación y los adjuntos de Ventas con la apariencia de Diseño", async () => {
    const user = userEvent.setup();
    renderModal({ appearance: "designer" });
    const uploads = within(screen.getByRole("complementary", { name: "Archivos de la orden" }));
    expect(uploads.getByText("Imágenes de referencia")).toBeVisible();
    expect(uploads.queryByText("Archivos de diseño")).toBeNull();
    const invoice = screen.getByLabelText(/Número de Facturación/);
    expect(invoice).toBeEnabled();
    await user.click(screen.getByRole("checkbox", { name: /Asignar código de facturación en Caja/ }));
    expect(invoice).toBeDisabled();
    await user.click(screen.getByRole("radio", { name: "Diseño Externo" }));
    expect(uploads.getByText(/Archivos de diseño/)).toBeVisible();
    expect(uploads.getByText("Imagen de orden de trabajo")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Crear orden" }));
    expect(uploads.getByText(/Debe subir al menos un archivo/)).toBeVisible();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("crea en Ventas solo órdenes de diseño interno, sin elegir el tipo de diseño", () => {
    renderModal({ appearance: "designer", internalDesignOnly: true });
    expect(screen.queryByText("Tipo de diseño")).not.toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: "Diseño Externo" })).not.toBeInTheDocument();
    const uploads = within(screen.getByRole("complementary", { name: "Archivos de la orden" }));
    expect(uploads.getByText("Imágenes de referencia")).toBeVisible();
    expect(uploads.queryByText(/Archivos de diseño/)).toBeNull();
  });

  it("deja que Caja asigne siempre la facturación en Ventas", () => {
    renderModal({ appearance: "designer", internalDesignOnly: true, cashierInvoiceOnly: true });
    expect(screen.queryByLabelText(/Número de Facturación/)).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: /Asignar código de facturación en Caja/ })).not.toBeInTheDocument();
    expect(screen.getByText(/^Falta:/)).not.toHaveTextContent("número de facturación");
  });

  it("crea en Ventas solo con cliente, tipo y fecha opcional; Diseño agrega descripción y referencias", () => {
    renderModal({
      appearance: "designer",
      internalDesignOnly: true,
      cashierInvoiceOnly: true,
      salesMinimalCreate: true,
    });
    expect(screen.queryByLabelText(/Descripción del trabajo/)).not.toBeInTheDocument();
    expect(screen.queryByText("Imágenes de referencia")).not.toBeInTheDocument();
    expect(screen.queryByRole("complementary", { name: "Archivos de la orden" })).not.toBeInTheDocument();
    expect(screen.getByText(/^Falta:/)).toHaveTextContent("Falta: cliente, tipo de orden");
    expect(screen.getByRole("dialog")).toHaveClass("narrow");
    // The order-type cards keep the Designer style (hidden native radio) in the single-column form.
    const normalOption = screen.getByRole("radio", { name: "Normal" });
    expect(normalOption).toHaveClass("pd-order-type-input");
    expect(normalOption.closest(".pd-order-create-fields")).not.toBeNull();
  });

  it("envía la orden mínima de Ventas sin descripción y con fecha Por definir", async () => {
    const user = userEvent.setup();
    rpc.mockImplementation(async (functionName) => (
      functionName === "create_seller_order_with_file_specifications"
        ? { data: { id: "order-1" }, error: null }
        : { data: null, error: null }
    ));
    renderModal({
      appearance: "designer",
      internalDesignOnly: true,
      cashierInvoiceOnly: true,
      salesMinimalCreate: true,
      clientToSelect: { id: "client-1", name: "Cliente registrado", phone: "+595 981 123456" },
    });
    await user.click(screen.getByRole("radio", { name: "Normal" }));
    expect(screen.getByText("Todo listo para crear la orden.")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Crear orden" }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("create_seller_order_with_file_specifications", expect.objectContaining({
      p_order: expect.objectContaining({
        client_id: "client-1",
        description: null,
        delivery_date: null,
        order_type: "orden normal",
        order_design_type: "INTERNAL_DESING",
        invoice_assignment_mode: "cashier",
      }),
    })));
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

    expect(screen.queryByRole("list", { name: "Progreso de creación" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Crear orden" })).toBeDisabled();
    expect(document.querySelector(".pd-create-order-readiness")).toHaveTextContent(/Falta:.*fecha de entrega.*Voucher/i);
    expect(screen.queryByLabelText("Nombre del cliente")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Teléfono / Contacto")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Número de Facturación")).not.toBeInTheDocument();
    expect(screen.queryByText("Tipo de diseño")).not.toBeInTheDocument();
    expect(screen.queryByText("Diseño Interno")).not.toBeInTheDocument();
    expect(screen.queryByText("Diseño Externo")).not.toBeInTheDocument();
    expect(screen.queryByText("Imágenes de referencia")).not.toBeInTheDocument();
    expect(screen.queryByText("Archivos de diseño")).not.toBeInTheDocument();
    expect(screen.queryByText("Imagen de orden de trabajo")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Voucher/i })).toBeInTheDocument();
    expect(screen.getByText("Descripción del trabajo")).toBeInTheDocument();
    expect(screen.getByText("Pega (Ctrl+V) o arrastra tu voucher aquí")).toBeInTheDocument();
    expect(screen.getByText("Imágenes JPG, PNG, WebP, GIF, HEIC o HEIF · máx. 10 MB · doble clic para elegir")).toBeInTheDocument();
    expect(screen.getByTestId("designer-order-create-layout")).toBeInTheDocument();
  });

  it("keeps the shared seller creation form in its existing single-step mode", () => {
    renderModal({ creationMode: "seller" });
    expect(screen.queryByRole("list", { name: "Progreso de creación" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Crear Orden" })).toBeInTheDocument();
    expect(rpc).not.toHaveBeenCalledWith("designer_get_business_date");
  });

  it("uses the server date and saves today even when the computer clock is a different day", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2030-01-02T12:00:00.000Z"));
    const user = userEvent.setup();
    const onCreated = vi.fn();
    uploadOrderAsset.mockResolvedValue("https://storage.example/voucher.png");
    renderModal({
      creationMode: "designer",
      onCreated,
      clientToSelect: { id: "client-1", name: "Cliente registrado", phone: "+595 981 123456" },
    });

    const deliveryDate = screen.getByLabelText(/Fecha de entrega/);
    await waitFor(() => expect(deliveryDate).toHaveAttribute("min", DESIGNER_BUSINESS_DATE));
    expect(deliveryDate).not.toBeDisabled();
    fireEvent.change(deliveryDate, { target: { value: DESIGNER_BUSINESS_DATE } });
    fireEvent.change(screen.getByPlaceholderText("Describe el trabajo solicitado por el cliente..."), {
      target: { value: "Cartel para el local" },
    });
    await uploadDesignerVoucher(user);
    await waitFor(() => expect(screen.getByRole("button", { name: "Crear orden" })).toBeEnabled(), { timeout: 5000 });
    fireEvent.click(screen.getByRole("button", { name: "Crear orden" }));

    await waitFor(() => expect(rpc).toHaveBeenCalledWith("designer_create_order_with_voucher", expect.objectContaining({
      p_order: expect.objectContaining({ delivery_date: DESIGNER_BUSINESS_DATE }),
    })), { timeout: 5000 });
    expect(rpc.mock.calls.filter(([name]) => name === "designer_get_business_date")).toHaveLength(2);
    expect(onCreated).toHaveBeenCalledOnce();
  });

  it("announces that the Designer business date is being checked while the date is blocked", async () => {
    let resolveDate;
    rpc.mockImplementation((functionName) => {
      if (functionName === "designer_get_business_date") {
        return new Promise((resolve) => { resolveDate = resolve; });
      }
      return Promise.resolve({ data: null, error: null });
    });
    renderModal({ creationMode: "designer" });

    expect(screen.getByText("Verificando fecha de entrega…")).toBeInTheDocument();
    expect(screen.getByLabelText(/Fecha de entrega/)).toBeDisabled();
    expect(screen.getByRole("button", { name: "Crear orden" })).toBeDisabled();

    await act(async () => resolveDate({ data: DESIGNER_BUSINESS_DATE, error: null }));
    await waitFor(() => expect(screen.getByLabelText(/Fecha de entrega/)).not.toBeDisabled());
    expect(screen.queryByText("Verificando fecha de entrega…")).not.toBeInTheDocument();
  });

  it("refreshes the server date before submit and rejects a date that became past", async () => {
    mockDesignerBusinessDate(["2026-12-10", "2026-12-11"]);
    const user = userEvent.setup();
    renderModal({
      creationMode: "designer",
      clientToSelect: { id: "client-1", name: "Cliente registrado", phone: "+595 981 123456" },
    });

    const deliveryDate = screen.getByLabelText(/Fecha de entrega/);
    await waitFor(() => expect(deliveryDate).toHaveAttribute("min", "2026-12-10"));
    fireEvent.change(deliveryDate, { target: { value: "2026-12-10" } });
    fireEvent.change(screen.getByPlaceholderText("Describe el trabajo solicitado por el cliente..."), {
      target: { value: "Cartel para el local" },
    });
    uploadOrderAsset.mockResolvedValue("https://storage.example/voucher.png");
    await uploadDesignerVoucher(user);
    await waitFor(() => expect(screen.getByRole("button", { name: "Crear orden" })).toBeEnabled(), { timeout: 5000 });
    fireEvent.click(screen.getByRole("button", { name: "Crear orden" }));

    const dateError = "La fecha de entrega no puede ser anterior a hoy.";
    expect(await screen.findByText(dateError)).toBeInTheDocument();
    const dateField = screen.getByLabelText(/Fecha de entrega/);
    expect(dateField).toHaveAttribute("aria-invalid", "true");
    expect(dateField.closest(".ps-field")).toHaveClass("ps-field-error");
    expect(dateField.closest(".ps-field")).toHaveTextContent(dateError);
    expect(dateField).toHaveAttribute("aria-describedby", expect.stringContaining("delivery-date-error"));
    expect(rpc.mock.calls.some(([name]) => name === "designer_create_order_with_voucher")).toBe(false);

    fireEvent.change(dateField, { target: { value: "2026-12-20" } });
    expect(dateField).not.toHaveAttribute("aria-invalid", "true");
    expect(dateField.closest(".ps-field")).not.toHaveClass("ps-field-error");
    expect(screen.queryByText("Revisa los campos marcados en rojo e inténtalo de nuevo.")).not.toBeInTheDocument();
  });

  it("blocks the date and creation if the server date lookup fails, then offers retry", async () => {
    let shouldFail = true;
    rpc.mockImplementation(async (functionName) => {
      if (functionName === "designer_get_business_date") {
        return shouldFail
          ? { data: null, error: { message: "network unavailable" } }
          : { data: DESIGNER_BUSINESS_DATE, error: null };
      }
      return { data: { id: "order-1" }, error: null };
    });
    const user = userEvent.setup();
    renderModal({ creationMode: "designer" });

    expect(await screen.findByRole("alert")).toHaveTextContent(/No se pudo consultar la fecha de entrega/i);
    expect(screen.getByLabelText(/Fecha de entrega/)).toBeDisabled();
    expect(screen.getByRole("button", { name: "Crear orden" })).toBeDisabled();
    expect(rpc.mock.calls.some(([name]) => name === "designer_create_order_with_voucher")).toBe(false);

    shouldFail = false;
    await user.click(screen.getByRole("button", { name: /Reintentar fecha/i }));
    await waitFor(() => expect(screen.getByLabelText(/Fecha de entrega/)).toHaveAttribute("min", DESIGNER_BUSINESS_DATE));
    expect(screen.getByLabelText(/Fecha de entrega/)).not.toBeDisabled();
  });

  it("does not fall back to the local clock when the server date is malformed", async () => {
    mockDesignerBusinessDate(["no-es-fecha"]);
    renderModal({ creationMode: "designer" });

    expect(await screen.findByRole("alert")).toHaveTextContent(/No se pudo consultar la fecha de entrega/i);
    expect(screen.getByLabelText(/Fecha de entrega/)).toBeDisabled();
    expect(screen.getByRole("button", { name: "Crear orden" })).toBeDisabled();
  });

  it("requires the Voucher before creating a Designer order", async () => {
    const user = userEvent.setup();
    uploadOrderAsset.mockClear();
    renderModal({
      creationMode: "designer",
      clientToSelect: { id: "client-1", name: "Cliente registrado", phone: "+595 981 123456" },
    });

    await user.type(screen.getByPlaceholderText("Describe el trabajo solicitado por el cliente..."), "Cartel para el local");
    await waitFor(() => expect(document.querySelector('input[type="date"]')).toHaveAttribute("min", DESIGNER_BUSINESS_DATE));
    fireEvent.change(document.querySelector('input[type="date"]'), { target: { value: "2026-12-20" } });

    expect(screen.getByRole("button", { name: "Crear orden" })).toBeDisabled();
    expect(document.querySelector(".pd-create-order-readiness")).toHaveTextContent("Voucher");
    expect(rpc.mock.calls.some(([name]) => name === "designer_create_order_with_voucher")).toBe(false);
    expect(uploadOrderAsset).not.toHaveBeenCalled();
  });

  it("uploads the required Voucher and sends it through the Designer creation command", async () => {
    const user = userEvent.setup();
    uploadOrderAsset.mockResolvedValue("https://storage.example/voucher.png");
    renderModal({
      creationMode: "designer",
      clientToSelect: { id: "client-1", name: "Cliente registrado", phone: "+595 981 123456" },
    });

    // Typing is not what this test verifies, and 20 user.type keystrokes re-render the whole
    // modal 20 times (CSS enabled), which is what made it slow on shared CI workers.
    fireEvent.change(screen.getByPlaceholderText("Describe el trabajo solicitado por el cliente..."), {
      target: { value: "Cartel para el local" },
    });
    // The date field only accepts input once the server business date has been loaded.
    const deliveryDate = screen.getByLabelText(/Fecha de entrega/);
    await waitFor(() => {
      expect(deliveryDate).toHaveAttribute("min", DESIGNER_BUSINESS_DATE);
      expect(deliveryDate).toBeEnabled();
    });
    fireEvent.change(deliveryDate, { target: { value: "2026-12-20" } });
    expect(deliveryDate).toHaveValue("2026-12-20");
    await uploadDesignerVoucher(user);
    // Wait on the observable readiness state (not only the button) so a failure names what is missing.
    await waitFor(() => expect(document.querySelector(".pd-create-order-readiness")).toHaveTextContent("Todo listo para crear la orden."));
    expect(screen.getByRole("button", { name: "Crear orden" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Crear orden" }));

    await waitFor(() => expect(rpc).toHaveBeenCalledWith("designer_create_order_with_voucher", expect.objectContaining({
      p_order: expect.objectContaining({
        client_id: "client-1",
        client_name: "Cliente registrado",
        client_contact: "+595 981 123456",
        order_design_type: "INTERNAL_DESING",
        invoice_assignment_mode: "cashier",
        preview_image: "https://storage.example/voucher.png",
      }),
      p_production_files: [],
      p_asset_refs: [],
    })));
    expect(uploadOrderAsset).toHaveBeenCalledWith(expect.objectContaining({ bucket: "order-previews" }));
  });

  it("does not submit a Designer order when its required client and job data are missing", async () => {
    renderModal({ creationMode: "designer" });
    await waitFor(() => expect(screen.getByLabelText(/Fecha de entrega/)).not.toBeDisabled());

    expect(screen.getByRole("button", { name: "Crear orden" })).toBeDisabled();

    expect(document.querySelector(".pd-create-order-readiness")).toHaveTextContent(/Falta: cliente, descripción, fecha de entrega o Por definir, Voucher/i);
    expect(rpc.mock.calls.some(([name]) => name === "designer_create_order_with_voucher")).toBe(false);
    expect(uploadOrderAsset).not.toHaveBeenCalled();
  });

  it("shows missing required client contact beside the Designer client selector", async () => {
    const user = userEvent.setup();
    renderModal({
      creationMode: "designer",
      clientToSelect: { id: "client-1", name: "Cliente sin teléfono", phone: "" },
    });

    await user.type(screen.getByPlaceholderText("Describe el trabajo solicitado por el cliente..."), "Cartel para el local");
    await waitFor(() => expect(document.querySelector('input[type="date"]')).toHaveAttribute("min", DESIGNER_BUSINESS_DATE));
    fireEvent.change(document.querySelector('input[type="date"]'), { target: { value: "2026-12-20" } });
    expect(screen.getByRole("button", { name: "Crear orden" })).toBeDisabled();
    expect(document.querySelector(".pd-create-order-readiness")).toHaveTextContent("cliente");
    expect(rpc.mock.calls.some(([name]) => name === "designer_create_order_with_voucher")).toBe(false);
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

import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CreateOrderModal from "../components/orders/CreateOrderModal";

const draftKey = "neonprint:create-order-draft:v1:user-1";

const { rpc, uploadOrderAsset } = vi.hoisted(() => ({ rpc: vi.fn(), uploadOrderAsset: vi.fn() }));
vi.mock("../../supabaseClient", () => ({ supabase: { rpc }, hasSupabaseConfig: true }));
vi.mock("../utils/uploadOrderAsset", async (importOriginal) => ({
  ...await importOriginal(),
  uploadOrderAsset,
}));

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
    uploadOrderAsset.mockResolvedValue({
      preorder: {
        provider: "r2",
        bucket: "order-previews",
        objectKey: "orders/order-1/preview/voucher.jpg",
        category: "preview",
        reservationId: "reservation-1",
      },
    });
    vi.stubGlobal("requestAnimationFrame", vi.fn());
  });

  afterEach(() => {
    rpc.mockReset();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    window.sessionStorage.clear();
  });

  it("uses the server date and saves today even when the computer clock is a different day", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2030-01-02T12:00:00.000Z"));
    const user = userEvent.setup();
    const onCreated = vi.fn();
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
    await user.click(screen.getByText("Orden Normal"));
    await user.click(screen.getByText("Diseño Interno"));
    const voucher = screen.getByRole("group", { name: "Subir Voucher" });
    expect(voucher.closest(".pd-order-create-layout")).toBeInTheDocument();
    await user.upload(voucher.querySelector('input[type="file"]'), new File(["voucher"], "voucher.jpg", { type: "image/jpeg" }));
    await user.click(screen.getByRole("button", { name: "Crear Orden" }));

    await waitFor(() => expect(rpc).toHaveBeenCalledWith("designer_create_order_with_voucher", expect.objectContaining({
      p_order: expect.objectContaining({
        delivery_date: DESIGNER_BUSINESS_DATE,
        preview_image: "r2://order-previews/orders/order-1/preview/voucher.jpg",
      }),
      p_asset_refs: [expect.objectContaining({
        target: "preview",
        bucket: "order-previews",
        objectKey: "orders/order-1/preview/voucher.jpg",
        category: "preview",
        reservationId: "reservation-1",
      })],
    })));
    expect(rpc.mock.calls.filter(([name]) => name === "designer_get_business_date")).toHaveLength(2);
    expect(onCreated).toHaveBeenCalledOnce();
  });

  it("requires a Voucher before creating any Designer order", async () => {
    const user = userEvent.setup();
    renderModal({
      creationMode: "designer",
      clientToSelect: { id: "client-1", name: "Cliente registrado", phone: "+595 981 123456" },
    });
    await waitFor(() => expect(screen.getByLabelText(/Fecha de entrega/)).toHaveAttribute("min", DESIGNER_BUSINESS_DATE));
    fireEvent.change(screen.getByLabelText(/Fecha de entrega/), { target: { value: DESIGNER_BUSINESS_DATE } });
    fireEvent.change(screen.getByPlaceholderText("Describe el trabajo solicitado por el cliente..."), {
      target: { value: "Cartel para el local" },
    });
    await user.click(screen.getByText("Orden Normal"));
    await user.click(screen.getByText("Diseño Interno"));
    await user.click(screen.getByRole("button", { name: "Crear Orden" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Debes adjuntar el Voucher de la orden.");
    expect(rpc.mock.calls.some(([name]) => name === "designer_create_order_with_voucher")).toBe(false);
  });

  it("keeps the seller modal narrow and without a Designer Voucher panel", () => {
    renderModal({ creationMode: "seller" });
    expect(screen.getByRole("dialog")).toHaveClass("narrow");
    expect(screen.getByRole("dialog").querySelector(".pd-order-create-layout.is-designer")).toBeNull();
    expect(screen.queryByRole("group", { name: "Subir Voucher" })).not.toBeInTheDocument();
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

    expect(screen.getByRole("status")).toHaveTextContent("Verificando fecha de entrega");
    expect(screen.getByLabelText(/Fecha de entrega/)).toBeDisabled();
    expect(screen.getByRole("button", { name: "Crear Orden" })).toBeDisabled();

    await act(async () => resolveDate({ data: DESIGNER_BUSINESS_DATE, error: null }));
    await waitFor(() => expect(screen.getByLabelText(/Fecha de entrega/)).not.toBeDisabled());
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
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
    await user.click(screen.getByText("Orden Normal"));
    await user.click(screen.getByText("Diseño Interno"));
    await user.click(screen.getByRole("button", { name: "Crear Orden" }));

    expect(await screen.findByText("La fecha de entrega no puede ser anterior a hoy.")).toBeInTheDocument();
    expect(rpc.mock.calls.some(([name]) => name === "designer_create_order_with_voucher")).toBe(false);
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
    expect(screen.getByRole("button", { name: "Crear Orden" })).toBeDisabled();
    expect(rpc.mock.calls.some(([name]) => name === "designer_create_order_with_voucher")).toBe(false);

    shouldFail = false;
    await user.click(screen.getByRole("button", { name: /Reintentar fecha/i }));
    await waitFor(() => expect(screen.getByLabelText(/Fecha de entrega/)).toHaveAttribute("min", DESIGNER_BUSINESS_DATE));
    expect(screen.getByLabelText(/Fecha de entrega/)).not.toBeDisabled();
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

  it("abre Detalles al seleccionar un archivo nuevo y refleja su estado incompleto", async () => {
    const user = userEvent.setup();
    renderModal();

    await user.click(screen.getByText("Diseño Externo"));
    const designFilesInput = document.querySelector('input[type="file"][multiple]');
    const file = new File(["pdf"], "arte.pdf", { type: "application/pdf" });
    fireEvent.change(designFilesInput, { target: { files: [file] } });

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
    await user.click(await details.findByRole("combobox", { name: "Materiales" }));
    await user.click(await details.findByRole("option", { name: "Lona" }));
    await user.click(await details.findByRole("button", { name: "Terminación" }));
    await user.click(await details.findByRole("option", { name: "Mate" }));
    await user.click(await details.findByRole("button", { name: "Guardar Detalles" }));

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

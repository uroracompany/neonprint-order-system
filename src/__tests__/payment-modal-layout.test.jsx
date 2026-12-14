import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import PaymentFormModal from "../components/ui/PaymentFormModal";
import { validateReceiptFile } from "../utils/receiptValidation";
import { createSignedOrderAssetUrlFromStoredUrl } from "../utils/uploadOrderAsset";

vi.mock("../utils/receiptValidation", () => ({
  PAYMENT_RECEIPT_HINT: "PNG, JPG/JPEG, WebP o GIF. Max. 10 MB",
  validateReceiptFile: vi.fn().mockResolvedValue({ isValid: true, previewAvailable: true }),
}));
vi.mock("../utils/uploadOrderAsset", () => ({
  createSignedOrderAssetUrlFromStoredUrl: vi.fn().mockResolvedValue("https://signed.example/receipt.png"),
}));

const baseOrder = {
  id: "00000000-0000-0000-0000-000000000001",
  client_id: "client-1",
  client_name: "Cliente de prueba",
  payment_status: "Pending_Payment",
  status: "in_Quote",
  updated_at: "2026-06-11T10:00:00.000Z",
};

// El Modal compartido enfoca "Cerrar" en un requestAnimationFrame; en una CI lenta eso puede
// robar el foco en mitad de user.type. Esperamos a que se asiente antes de escribir.
const waitForModalFocus = () => waitFor(() => expect(screen.getByRole("button", { name: "Cerrar modal" })).toHaveFocus());

function renderModal(props = {}) {
  return render(
    <PaymentFormModal
      open
      order={baseOrder}
      onClose={vi.fn()}
      onConfirm={vi.fn().mockResolvedValue({ ok: true })}
      canAssignInvoiceCode
      {...props}
    />,
  );
}

describe("PaymentFormModal Caja contract", () => {
  it("closes from the backdrop and Escape using the shared portal", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    renderModal({ onClose });

    const overlay = document.body.querySelector(".pfm-file-details-overlay");
    expect(overlay?.parentElement).toBe(document.body);
    expect(screen.getByRole("dialog")).toHaveClass("ps-file-details-modal", "pfm-modal");
    await user.click(overlay);
    expect(onClose).toHaveBeenCalledTimes(1);

    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("shows receipt upload for paid status and blocks confirmation until evidence is selected", async () => {
    const user = userEvent.setup();
    renderModal({ order: { ...baseOrder, invoice_number: "FAC-001" } });
    await user.selectOptions(screen.getByRole("combobox"), "pagado");

    expect(await screen.findByText("Comprobante de pago")).toBeInTheDocument();
    expect(document.querySelector(".pfm-receipt-section input[type='file']")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Guardar cambios" })).toBeDisabled();
    expect(screen.getByText(/adjuntar un comprobante/i)).toBeInTheDocument();
  });

  it("passes a validated receipt to onConfirm and supports removing it", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn().mockResolvedValue({ ok: true });
    renderModal({ order: { ...baseOrder, invoice_number: "FAC-001" }, onConfirm });
    await user.selectOptions(screen.getByRole("combobox"), "pagado");
    const file = new File(["receipt"], "receipt.png", { type: "image/png" });
    fireEvent.change(document.querySelector(".pfm-receipt-section input[type='file']"), { target: { files: [file] } });

    await waitFor(() => expect(screen.getByRole("button", { name: "Guardar cambios" })).toBeEnabled());
    expect(screen.getByAltText("Vista previa del comprobante")).toBeInTheDocument();
    expect(document.querySelector(".pfm-receipt-card .file-upload-zone")).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Cambiar" })).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ receiptFile: file })));
    await user.click(screen.getByRole("button", { name: "Eliminar" }));
    expect(screen.getByRole("button", { name: "Guardar cambios" })).toBeDisabled();
    expect(screen.queryByAltText("Vista previa del comprobante")).not.toBeInTheDocument();
  });

  it("shows a replacement-picker validation error beside the visible controls", async () => {
    const user = userEvent.setup();
    vi.mocked(validateReceiptFile)
      .mockResolvedValueOnce({ isValid: true, previewAvailable: true })
      .mockResolvedValueOnce({ isValid: false, error: "El archivo de reemplazo no es válido.", previewAvailable: false });
    renderModal({ order: { ...baseOrder, invoice_number: "FAC-001" } });
    await user.selectOptions(screen.getByRole("combobox"), "pagado");
    const file = new File(["receipt"], "receipt.png", { type: "image/png" });
    fireEvent.change(document.querySelector(".pfm-receipt-section input[type='file']"), { target: { files: [file] } });
    await screen.findByAltText("Vista previa del comprobante");
    await user.click(screen.getByRole("button", { name: "Cambiar" }));
    fireEvent.change(document.querySelector(".pfm-receipt-card input[type='file']"), {
      target: { files: [new File(["bad"], "bad.png", { type: "image/png" })] },
    });

    expect(await screen.findByRole("alert")).toHaveTextContent("El archivo de reemplazo no es válido.");
    expect(screen.getByAltText("Vista previa del comprobante")).toBeInTheDocument();
  });

  it("rejects an invalid file without enabling paid confirmation", async () => {
    const user = userEvent.setup();
    vi.mocked(validateReceiptFile).mockResolvedValueOnce({ isValid: false, error: "La imagen no es válida.", previewAvailable: false });
    renderModal({ order: { ...baseOrder, invoice_number: "FAC-001" } });
    await user.selectOptions(screen.getByRole("combobox"), "pagado");
    const file = new File(["not-image"], "receipt.png", { type: "image/png" });
    fireEvent.change(document.querySelector(".pfm-receipt-section input[type='file']"), { target: { files: [file] } });

    expect(await screen.findByText("La imagen no es válida.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Guardar cambios" })).toBeDisabled();
    expect(screen.queryByAltText("Vista previa del comprobante")).not.toBeInTheDocument();
  });

  it("surfaces signed-preview load errors without removing the stored receipt", async () => {
    const user = userEvent.setup();
    vi.mocked(createSignedOrderAssetUrlFromStoredUrl).mockRejectedValueOnce(new Error("preview unavailable"));
    renderModal({ order: { ...baseOrder, invoice_payment: "stored-receipt-key" } });
    await user.selectOptions(screen.getByRole("combobox"), "pagado");

    expect(await screen.findByText(/no se pudo cargar la vista previa/i)).toBeInTheDocument();
    expect(screen.queryByAltText("Comprobante de pago actual")).not.toBeInTheDocument();
  });

  it("accepts an already verified receipt and loads its signed preview", async () => {
    const user = userEvent.setup();
    renderModal({
      order: { ...baseOrder, invoice_number: "FAC-001", invoice_payment: "stored-receipt-key" },
      hasVerifiedPaymentReceipt: true,
    });
    await user.selectOptions(screen.getByRole("combobox"), "pagado");

    expect(await screen.findByAltText("Comprobante de pago actual")).toHaveAttribute("src", "https://signed.example/receipt.png");
    expect(screen.getByRole("button", { name: "Guardar cambios" })).toBeEnabled();
  });

  it("keeps the production-partial RPC exception distinct from ordinary paid confirmation", async () => {
    const user = userEvent.setup();
    renderModal({
      order: { ...baseOrder, invoice_number: "FAC-001", payment_status: "parcial", status: "in_Production" },
      productionPartialResolutionMode: true,
    });
    await user.selectOptions(screen.getByRole("combobox"), "pagado");

    expect(screen.getByRole("button", { name: "Guardar cambios" })).toBeEnabled();
    expect(document.querySelector(".pfm-receipt-section")).not.toBeInTheDocument();
    expect(screen.queryByText("Comprobante de pago")).not.toBeInTheDocument();
  });

  it.each([
    ["cashier", true, /registra el código de facturación/i],
    ["seller", false, /ventas debe registrar el código de facturación/i],
  ])("explains the next step when an invoice is missing for %s assignment", async (mode, canAssignInvoiceCode, message) => {
    const user = userEvent.setup();
    renderModal({
      order: { ...baseOrder, invoice_assignment_mode: mode, invoice_number: "" },
      canAssignInvoiceCode,
    });
    await user.selectOptions(screen.getByRole("combobox"), "parcial");

    expect(screen.getByRole("status")).toHaveTextContent(message);
    expect(screen.getByRole("button", { name: "Guardar cambios" })).toBeDisabled();
  });

  it("has a single save button: no separate \"Guardar código\" action", () => {
    renderModal({ order: { ...baseOrder, invoice_number: "" } });
    expect(screen.queryByRole("button", { name: "Guardar código" })).not.toBeInTheDocument();
    expect(within(document.querySelector(".pfm-actions")).getAllByRole("button").map((button) => button.textContent)).toEqual(["Cancelar", "Guardar cambios"]);
  });

  it("saves only the billing code when no payment status is chosen", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn().mockResolvedValue({ ok: true });
    renderModal({ order: { ...baseOrder, invoice_number: "" }, onConfirm });
    const save = screen.getByRole("button", { name: "Guardar cambios" });
    expect(save).toBeDisabled();
    await waitForModalFocus();
    await user.type(screen.getByLabelText("Código de facturación"), "FAC-010");
    await waitFor(() => expect(save).toBeEnabled());
    await user.click(save);
    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ invoiceNumber: "FAC-010", paymentStatus: "", invoiceOnly: true })));
  });

  it.each(["parcial", "credito"])("saves a new billing code together with %s in one click", async (status) => {
    const user = userEvent.setup();
    const onConfirm = vi.fn().mockResolvedValue({ ok: true });
    renderModal({ order: { ...baseOrder, invoice_number: "", client_id: "client-1" }, onConfirm });
    await waitForModalFocus();
    await user.type(screen.getByLabelText("Código de facturación"), "FAC-011");
    await user.selectOptions(screen.getByRole("combobox"), status);
    await waitFor(() => expect(screen.getByRole("combobox")).toHaveValue(status));
    const save = screen.getByRole("button", { name: "Guardar cambios" });
    await waitFor(() => expect(save).toBeEnabled());
    await user.click(save);
    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ invoiceNumber: "FAC-011", paymentStatus: status, invoiceOnly: false })));
  });

  it("never allows a payment status without a billing code", async () => {
    const user = userEvent.setup();
    renderModal({ order: { ...baseOrder, invoice_number: "" } });
    await user.selectOptions(screen.getByRole("combobox"), "parcial");
    expect(screen.getByRole("button", { name: "Guardar cambios" })).toBeDisabled();
  });

  it("locks the billing code after payment", () => {
    renderModal({ order: { ...baseOrder, invoice_number: "FAC-001", payment_status: "pagado" } });

    expect(screen.getByLabelText("Código de facturación")).toHaveAttribute("readonly");
    expect(screen.queryByRole("button", { name: "Guardar código" })).not.toBeInTheDocument();
  });

  it("requires a billing code for payment and a linked client for credit", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    renderModal({ order: { ...baseOrder, client_id: null }, onConfirm });

    const status = screen.getByRole("combobox");
    const save = screen.getByRole("button", { name: "Guardar cambios" });
    await user.selectOptions(status, "pagado");
    expect(save).toBeDisabled();
    await user.type(screen.getByLabelText("Código de facturación"), "FAC-001");
    // With "Pagado" the code is saved together with the payment (no separate "Guardar código" button).
    expect(screen.queryByRole("button", { name: "Guardar código" })).not.toBeInTheDocument();
    expect(save).toBeDisabled(); // paid still requires payment evidence

    await user.selectOptions(status, "credito");
    expect(screen.getByText("Para aprobar crédito, la orden debe tener un cliente registrado.")).toBeInTheDocument();
    expect(save).toBeDisabled();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("requires a billing code and linked client before allowing credit", async () => {
    const user = userEvent.setup();
    renderModal();
    await user.selectOptions(screen.getByRole("combobox"), "credito");
    expect(screen.getByRole("button", { name: "Guardar cambios" })).toBeDisabled();
    await user.type(screen.getByLabelText("Código de facturación"), "FAC-001");
    expect(screen.getByRole("button", { name: "Guardar cambios" })).toBeEnabled();
  });

  it("limits correction status choices to pending and partial and marks the correction", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn().mockResolvedValue({ ok: true });
    renderModal({
      order: { ...baseOrder, invoice_number: "FAC-001", payment_status: "pagado" },
      correctionMode: true,
      onConfirm,
    });

    const status = screen.getByRole("combobox");
    expect([...status.options].map((option) => option.value)).toEqual(["", "Pending_Payment", "parcial"]);
    expect(screen.getByLabelText("Código de facturación")).toHaveAttribute("readonly");
    await user.selectOptions(status, "parcial");
    await user.click(screen.getByRole("button", { name: "Guardar corrección" }));
    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({
      paymentStatus: "parcial",
      invoiceNumber: "FAC-001",
      isPaymentCorrection: true,
    })));
  });

  it("marks paid or credit as production partial-payment resolution only in that mode", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn().mockResolvedValue({ ok: true });
    renderModal({
      order: { ...baseOrder, invoice_number: "FAC-001", payment_status: "parcial", status: "in_Production" },
      productionPartialResolutionMode: true,
      onConfirm,
    });

    const status = screen.getByRole("combobox");
    expect([...status.options].map((option) => option.value)).toEqual(["", "pagado", "credito"]);
    expect(screen.getByLabelText("Código de facturación")).toHaveAttribute("readonly");
    await user.selectOptions(status, "pagado");
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({
      paymentStatus: "pagado",
      invoiceNumber: "FAC-001",
      isPaymentCorrection: false,
      isProductionPartialResolution: true,
    })));
  });

  it("disables fields and submit while loading or when payment access is absent", () => {
    const { rerender } = renderModal({ loading: true });
    expect(screen.getByLabelText("Código de facturación")).toBeDisabled();
    expect(screen.getByLabelText("Estado del pago")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Guardando..." })).toBeDisabled();

    rerender(<PaymentFormModal open order={baseOrder} onClose={vi.fn()} onConfirm={vi.fn()} canManagePayment={false} canAssignInvoiceCode />);
    expect(screen.getByLabelText("Código de facturación")).toBeDisabled();
    expect(screen.getByLabelText("Estado del pago")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Guardar cambios" })).toBeDisabled();
  });

  it("retains entered drafts and reports submit failures", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn().mockRejectedValue(new Error("No se pudo guardar"));
    renderModal({ onConfirm });

    const code = screen.getByLabelText("Código de facturación");
    fireEvent.change(code, { target: { value: "FAC-002" } });
    await user.selectOptions(screen.getByRole("combobox"), "parcial");
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo guardar");
    expect(code).toHaveValue("FAC-002");
    expect(screen.getByRole("combobox")).toHaveValue("parcial");
    expect(screen.getByRole("button", { name: "Guardar cambios" })).toBeEnabled();
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("locks the code after a remote ORDER_STALE response while retaining the draft and preventing writes", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn().mockResolvedValue({ ok: false, code: "ORDER_STALE" });
    renderModal({ onConfirm });

    const code = screen.getByLabelText("Código de facturación");
    fireEvent.change(code, { target: { value: "FAC-STALE" } });
    await user.selectOptions(screen.getByRole("combobox"), "parcial");
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));

    expect(await screen.findByText("La orden cambió en otro lugar. Cierra y vuelve a abrirla.")).toBeInTheDocument();
    expect(code).toHaveValue("FAC-STALE");
    expect(code).toBeDisabled();
    expect(screen.getByRole("combobox")).toBeDisabled();
    const save = screen.getByRole("button", { name: "Guardar cambios" });
    expect(save).toBeDisabled();
    await user.click(save);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["changed remote version", { updated_at: "2026-06-11T10:01:00.000Z" }],
    ["missing remote order", { remoteOrderMissing: true }],
  ])("locks controls on %s and preserves the draft", async (_label, conflictProps) => {
    const onConfirm = vi.fn();
    const { rerender } = renderModal({ onConfirm });
    const code = screen.getByLabelText("Código de facturación");
    fireEvent.change(code, { target: { value: "FAC-DRAFT" } });

    const nextOrder = conflictProps.updated_at ? { ...baseOrder, updated_at: conflictProps.updated_at } : baseOrder;
    rerender(<PaymentFormModal open order={nextOrder} onClose={vi.fn()} onConfirm={onConfirm} canAssignInvoiceCode remoteOrderMissing={Boolean(conflictProps.remoteOrderMissing)} />);

    expect(await screen.findByText("La orden cambió en otro lugar. Cierra y vuelve a abrirla.")).toBeInTheDocument();
    expect(code).toHaveValue("FAC-DRAFT");
    expect(code).toBeDisabled();
    expect(screen.getByRole("combobox")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Guardar cambios" })).toBeDisabled();
    expect(onConfirm).not.toHaveBeenCalled();
  });
});

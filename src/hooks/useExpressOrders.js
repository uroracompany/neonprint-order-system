import { useCallback, useState } from "react";
import { useBeforeUnload } from "react-router-dom";
import { createExpressOrder, saveExpressInvoice, uploadExpressFile } from "../services/expressService";
import { getInvoiceError, uploadReceipt } from "../services/invoicesService";
import { FILE_UPLOAD } from "../utils/expressRules";
import { isPaidRemotely } from "../utils/invoiceRules";
import { getOrderActionError } from "../utils/orderStale";
import { waitBriefly } from "../utils/waitBriefly";

const NONE = {};

/**
 * Makes the express invoices of a designer, uploads their files and sends them, which goes on after their window closes.
 * - uploads: { [orderId]: FILE_UPLOAD }, until the order on screen has them. onMessage: showToast. onChanged(): something was saved;
 *   answers whether the orders could be read again.
 */
export function useExpressOrders({ onChanged, onMessage }) {
  const [uploads, setUploads] = useState(NONE);
  const isUploading = Object.values(uploads).includes(FILE_UPLOAD.UPLOADING);
  useBeforeUnload(useCallback((event) => { if (isUploading) event.preventDefault(); }, [isUploading]));

  const mark = (orderId, state) => setUploads((current) => ({ ...current, [orderId]: state }));
  // The order on screen is read again, and then it speaks for itself.
  const settle = async (orderId, { failed }) => {
    const isFresh = await onChanged();
    if (failed) return mark(orderId, FILE_UPLOAD.FAILED);
    if (!isFresh) return mark(orderId, FILE_UPLOAD.SAVED);
    setUploads((current) => {
      const next = { ...current };
      delete next[orderId];
      return next;
    });
    return undefined;
  };
  // Answers { released, problem }: whether the order went to Producción, and why a file was not saved.
  const uploadFiles = async (orderId, files) => {
    mark(orderId, FILE_UPLOAD.UPLOADING);
    let released = false;
    try {
      for (const { position, file } of files) released = await uploadExpressFile(orderId, position, file);
      return { released, problem: "" };
    } catch (error) {
      return { released, problem: getOrderActionError(error, "No se pudo subir el archivo. Súbelo desde la carta de la orden.", "express-file") };
    }
  };

  /** `files`: [{ position, file }], the ones that the order still lacks. */
  const upload = async (orderId, files) => {
    const { released, problem } = await uploadFiles(orderId, files);
    if (problem) onMessage(problem, "error");
    else onMessage(released ? "Archivo guardado. La orden pasó a Producción" : "Archivo guardado");
    await settle(orderId, { failed: Boolean(problem) });
  };

  // The invoice and why it was not sent, or empty. Without all its files it keeps the photo of the payment, and waits in Diseño.
  const saveDraft = async (invoice, draft, { send }) => {
    const isRemote = isPaidRemotely(draft.location);
    if (!send && !isRemote) return {};
    const { receipt, problem } = isRemote ? await uploadReceipt(invoice.order_id, draft.receipt) : {};
    if (problem) return { problem };
    const { data, error } = await saveExpressInvoice(invoice, draft, { receiptId: receipt?.fileId || null, send });
    return error ? { problem: getInvoiceError(error, "No se pudo enviar la factura.", "express-invoice") } : { saved: data };
  };
  const finish = async (invoice, draft) => {
    const orderId = invoice.order_id;
    const files = await uploadFiles(orderId, draft.products.map(({ file }, position) => ({ position, file })));
    const { saved, problem } = await saveDraft(invoice, draft, { send: !files.problem });
    if (files.problem || problem) onMessage(`La orden quedó guardada en Diseño, sin enviar: ${files.problem || problem}`, "error");
    else onMessage(`Factura ${saved.code} enviada a Control de caja`);
    await settle(orderId, { failed: Boolean(files.problem) });
  };

  /** `orderId`: a new one, the same for a retry. Answers { problem } only if nothing was made. */
  const create = async (orderId, draft) => {
    const { data: invoice, error } = await createExpressOrder(orderId, draft);
    if (error) return { problem: getInvoiceError(error, "No se pudo crear la factura express.", "express-invoice") };
    // The order exists: from here it goes on as any other, even if its files fail.
    onMessage("Orden creada. Subiendo su archivo…");
    void finish(invoice, draft);
    await waitBriefly(onChanged());
    return {};
  };

  return { uploads, upload, create };
}

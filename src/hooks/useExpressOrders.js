import { useCallback, useState } from "react";
import { useBeforeUnload } from "react-router-dom";
import { createExpressOrder, sendExpressInvoice, uploadExpressFile } from "../services/expressService";
import { getInvoiceError, uploadReceipt } from "../services/invoicesService";
import { FILE_UPLOAD } from "../utils/expressRules";
import { isPaidRemotely } from "../utils/invoiceRules";
import { getOrderActionError } from "../utils/orderStale";
import { waitBriefly } from "../utils/waitBriefly";

const NONE = {};

/**
 * Makes the express invoices of a designer and uploads their files, which go on after their window closes.
 * - uploads: { [orderId]: FILE_UPLOAD }, until the order on screen has them. onMessage: showToast. onChanged(): something was saved;
 *   answers whether the orders could be read again.
 */
export function useExpressOrders({ onChanged, onMessage }) {
  const [uploads, setUploads] = useState(NONE);
  const isUploading = Object.values(uploads).includes(FILE_UPLOAD.UPLOADING);
  useBeforeUnload(useCallback((event) => { if (isUploading) event.preventDefault(); }, [isUploading]));

  /** `files`: [{ position, file }]. `quiet`: only says what the person has to know. */
  const upload = async (orderId, files, { quiet = false } = {}) => {
    if (!files.length) return undefined;
    const mark = (state) => setUploads((current) => ({ ...current, [orderId]: state }));
    mark(FILE_UPLOAD.UPLOADING);
    let released = false;
    let failed = false;
    try {
      for (const { position, file } of files) released = await uploadExpressFile(orderId, position, file);
      if (released) onMessage("Archivo guardado. La orden pasó a Producción");
      else if (!quiet) onMessage("Archivo guardado");
    } catch (error) {
      failed = true;
      onMessage(getOrderActionError(error, "No se pudo subir el archivo. Súbelo desde la carta de la orden.", "express-file"), "error");
    }
    const isFresh = await onChanged();
    if (failed) return mark(FILE_UPLOAD.FAILED);
    if (!isFresh) return mark(FILE_UPLOAD.SAVED);
    setUploads((current) => {
      const next = { ...current };
      delete next[orderId];
      return next;
    });
    return undefined;
  };

  // Why the invoice did not go to Caja, or empty.
  const sendWithReceipt = async (invoice, draft) => {
    const { receipt, problem } = await uploadReceipt(invoice.order_id, draft.receipt);
    if (problem) return problem;
    const { error } = await sendExpressInvoice(invoice, draft, receipt.fileId);
    return error ? getInvoiceError(error, "No se pudo enviar la factura a Caja.", "express-invoice") : "";
  };

  /** `orderId`: a new one, the same for a retry. Answers { problem } only if nothing was made. */
  const create = async (orderId, draft) => {
    const { data: invoice, error } = await createExpressOrder(orderId, draft);
    if (error) return { problem: getInvoiceError(error, "No se pudo crear la factura express.", "express-invoice") };
    const problem = isPaidRemotely(draft.location) ? await sendWithReceipt(invoice, draft) : "";
    void upload(orderId, draft.products.flatMap(({ file }, position) => (file ? [{ position, file }] : [])), { quiet: true });
    // The order exists: from here it goes on as any other, with its invoice as a draft.
    if (problem) onMessage(`La orden quedó guardada en Diseño, pero su factura no se envió: ${problem}`, "error");
    else onMessage(`Factura${invoice.code ? ` ${invoice.code}` : ""} enviada a Caja`);
    await waitBriefly(onChanged());
    return {};
  };

  return { uploads, upload, create };
}

// The express invoice (ADR 0013). The database makes the order and the draft of its invoice in one call; with its files, the order is sent.
import { supabase } from "../../supabaseClient";
import { toInvoiceInput } from "../utils/invoiceRules";
import { toExpressProducts } from "../utils/expressRules";
import { createFileThumbnail } from "../utils/fileThumbnail";
import { saveOrderThumbnail } from "../utils/orderFileThumbnails";
import { uploadDesignFile } from "./designerFilesService";
import { saveInvoice } from "./invoicesService";

/** `orderId` is also the key: a retry with the same one never makes the order twice. Answers with the invoice. */
export const createExpressOrder = (orderId, draft) => supabase.rpc("create_express_order", {
  p_order_id: orderId,
  p_client_id: draft.client.id,
  p_products: toExpressProducts(draft),
  p_client_location: draft.location,
});

/** `receiptId`: the photo of a payment by WhatsApp, already uploaded. Without `send` the invoice waits in Diseño. */
export const saveExpressInvoice = (invoice, draft, { receiptId, send }) => saveInvoice({
  order: { id: invoice.order_id },
  invoice,
  input: toInvoiceInput({ lines: draft.products, discount: "", plan: "full", amount: "", note: "", location: draft.location, receiptId }),
  send,
});

/** Uploads the file of a product. Answers whether an order that was already paid went to Producción; throws the original error. */
export async function uploadExpressFile(orderId, position, file) {
  const [{ fileId }, thumbnail] = await Promise.all([uploadDesignFile(orderId, file), createFileThumbnail(file).catch(() => null)]);
  const { data, error } = await supabase.rpc("attach_express_file", { p_order_id: orderId, p_position: position, p_order_file_id: fileId });
  if (error) throw error;
  // After it, because both of them change the file.
  void saveOrderThumbnail({ orderId, fileId, thumbnail });
  return data === true;
}

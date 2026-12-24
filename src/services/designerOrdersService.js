// The steps a designer takes with an order. Each one is a database function that checks the permissions, the stage and
// the files again; these wrappers return its original { data, error }.
import { supabase } from "../../supabaseClient";
import { ORDER_STATUS, PAYMENT_STATUS } from "../utils/constants";
import { compressImage } from "../utils/imageValidation";
import { isOrderStale } from "../utils/orderStale";
import { buildStorageSafeFileName, uploadOrderAsset } from "../utils/uploadOrderAsset";

export const sendOrderToQuote = (order, quoteUserId) => supabase.rpc("designer_send_order_to_quote_with_files", {
  p_order_id: order.id,
  p_quote_id: quoteUserId,
});

// `assignments`: who gets the files of each area.
export const sendOrderToProduction = (order, assignments) => supabase.rpc("send_order_to_production", {
  p_order_id: order.id,
  p_area_assignments: assignments,
});

// The database refuses it if someone changed the order after it was read.
export const returnOrderToSales = (order, reason) => supabase.rpc("designer_return_order_to_sales", {
  p_order_id: order.id,
  p_reason: reason,
  p_expected_updated_at: order.updated_at,
});

// Answers Caja's return: `handoff` is the open one.
export const returnOrderToCashier = (handoff, note) => supabase.rpc("return_order_to_cashier", {
  p_handoff_id: handoff.id,
  p_correction_note: note,
});

const saveOrder = (order, changes) => supabase.rpc("designer_update_full_order", {
  p_order_id: order.id,
  p_expected_updated_at: order.updated_at,
  // The database always asks for the client.
  p_changes: { client_id: order.client_id, ...changes },
  p_active_file_specs: [],
  p_new_production_files: [],
});

// Saves some fields of an order in Diseño. The database refuses it if the order changed after it was read; when what
// changed was something else (a file that finished uploading, for example) it saves over the version that `reload` brings.
export async function updateDesignerOrder(order, changes, reload) {
  const answer = await saveOrder(order, changes);
  if (!isOrderStale(answer.error)) return answer;
  const fresh = await reload(order.id);
  const isSame = (field) => JSON.stringify(fresh[field] ?? null) === JSON.stringify(order[field] ?? null);
  return fresh && Object.keys(changes).every(isSame) ? saveOrder(fresh, changes) : answer;
}

const getVoucherUpload = (orderId, file, onProgress) => ({
  bucket: "order-previews",
  path: `orders/${orderId}/preview/${buildStorageSafeFileName(file, "preview-")}`,
  file,
  onProgress,
});

// Uploads the image of the Voucher; the order keeps the old one until it is saved with the reference this answers.
export async function uploadVoucher(orderId, file, onProgress) {
  const reference = await uploadOrderAsset(getVoucherUpload(orderId, file, onProgress));
  if (!reference) throw new Error("No se pudo registrar el Voucher.");
  return reference;
}

// Uploads the images the client sent, one after the other to keep their order.
export async function uploadReferenceImages(orderId, files) {
  const references = [];
  for (const [index, original] of files.entries()) {
    const file = await compressImage(original);
    const reference = await uploadOrderAsset({
      bucket: "order-docs",
      path: `orders/${orderId}/ref-images/${buildStorageSafeFileName(file, `ref-${index}-`)}`,
      file,
    });
    if (!reference) throw new Error("No se pudo registrar una imagen de referencia.");
    references.push(reference);
  }
  return references;
}

// The order does not exist yet: its Voucher waits in the storage until the order is created and takes it.
export async function uploadNewOrderVoucher(orderId, file, onProgress) {
  const uploaded = await uploadOrderAsset({ ...getVoucherUpload(orderId, file, onProgress), deferR2Binding: true });
  if (typeof uploaded === "string" && uploaded) return { url: uploaded, assets: [] };
  const asset = uploaded?.preorder;
  if (!asset?.bucket || !asset.objectKey) throw new Error("No se pudo preparar el Voucher. Intenta subirlo de nuevo.");
  return {
    url: `${asset.provider === "supabase" ? "supabase" : "r2"}://${asset.bucket}/${asset.objectKey}`,
    assets: [{ ...asset, target: "preview" }],
  };
}

// `orderId` is also the key of the command: a retry with the same one never creates the order twice.
export const createDesignerOrder = ({ orderId, values, voucher, userId }) => supabase.rpc("designer_create_order_with_voucher", {
  p_idempotency_key: orderId,
  p_order: {
    id: orderId,
    client_id: values.client.id,
    client_name: String(values.client.name || "").trim(),
    client_contact: String(values.client.phone || "").trim() || null,
    invoice_number: "",
    invoice_assignment_mode: "cashier",
    description: values.description.trim(),
    material: "",
    termination_type: null,
    order_type: values.urgent ? "orden 911" : "orden normal",
    order_design_type: "INTERNAL_DESING",
    delivery_date: values.deliveryDate || null,
    status: ORDER_STATUS.IN_DESIGN,
    payment_status: PAYMENT_STATUS.PENDING,
    seller_id: null,
    created_by: userId,
    preview_image: voucher.url,
    order_file_url: null,
  },
  p_production_files: [],
  p_asset_refs: voucher.assets,
});

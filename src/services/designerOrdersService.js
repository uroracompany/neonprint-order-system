// The steps a designer takes with an order. Each one is a database function that checks the permissions, the stage and
// the files again; these wrappers return its original { data, error }.
import { supabase } from "../../supabaseClient";
import { ORDER_STATUS, PAYMENT_STATUS, isOrderStatus } from "../utils/constants";
import { isOrderStale } from "../utils/orderStale";
import { editOrder } from "./adminOrdersService";
import { updateInvoicedOrder } from "./invoicesService";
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

// Only while nothing was paid. With a payment, Administración cancels it.
export const cancelDesignerOrder = (order, reason) => supabase.rpc("designer_cancel_order", {
  p_order_id: order.id,
  p_reason: reason,
  p_expected_updated_at: order.updated_at,
});

/** Another designer goes on with it, with its files and its invoice. `note`: what they have to know, or "". */
export const passOrder = (order, designerId, note) => supabase.rpc("designer_pass_order", {
  p_order_id: order.id,
  p_designer_id: designerId,
  p_note: note || null,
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

const SAVE_ATTEMPTS = 5;

// Saves some fields of an order in Diseño. The database refuses it if the order changed after it was read; when what
// changed was something else (a file that finished uploading, for example) it saves over the version that `reload` brings.
// While Caja has it with its invoice, only the work and the Voucher can change. Each version says where it is: the order may have
// gone to Caja since it was read. `isAdmin`: Administración saves it, at any stage.
export async function updateDesignerOrder(order, changes, reload, { isAdmin = false } = {}) {
  const save = (version) => {
    if (isAdmin) return editOrder(version, changes);
    return (isOrderStatus(version.status, ORDER_STATUS.IN_QUOTE) ? updateInvoicedOrder : saveOrder)(version, changes);
  };
  const isSame = (fresh) => fresh && Object.keys(changes).every((field) => JSON.stringify(fresh[field] ?? null) === JSON.stringify(order[field] ?? null));
  let answer = await save(order);
  // Several times: files that upload together, or Caja while it collects, change the order again before the next save arrives.
  for (let attempt = 1; attempt < SAVE_ATTEMPTS && isOrderStale(answer.error); attempt += 1) {
    const fresh = await reload(order.id);
    if (!isSame(fresh)) return answer;
    answer = await save(fresh);
  }
  return answer;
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

// The uploaded Voucher waited for its order longer than the database allows.
export const isVoucherExpired = (error) => /reserva del archivo previo/i.test(error?.message || "");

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

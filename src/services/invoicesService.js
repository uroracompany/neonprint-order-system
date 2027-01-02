// The invoices of the orders (ADR 0009). Every change is a database function that checks the permissions, the stage and the
// version again; these wrappers return its original { data, error }.
import { supabase } from "../../supabaseClient";
import { isOrderStale } from "../utils/orderStale";
import { toUserMessage } from "../utils/userFacingError";
import { buildStorageSafeFileName, uploadOrderAsset } from "../utils/uploadOrderAsset";

const SUMMARY = "id, order_id, code, status, version, owner_id, client_id, client_name, client_phone, total, paid, balance, billing_code, payment_plan, planned_amount, client_location, return_reason, free_reason, reviewed_at, sent_at, authorized_at, updated_at";
const RECEIPT = "receipt:order_files!receipt_file_id(provider, bucket, object_key, deleted_at)";
const OFFICIAL = "official:order_files!official_file_id(provider, bucket, object_key, deleted_at)";
const DETAIL = `*, items:order_invoice_items(position, description, quantity, unit_price, amount), payments:order_invoice_payments(id, amount, method, reference, received_at, ${RECEIPT}), ${RECEIPT}, ${OFFICIAL}`;
const MOST_RECENT = 1000;

export const isInvoiceStale = (error) => String(error?.message || "").includes("INVOICE_STALE");

export function getInvoiceError(error, fallback, context) {
  if (isInvoiceStale(error)) return "Alguien cambió esta factura antes que tú. Ya tienes la versión nueva: revísala e inténtalo otra vez.";
  if (isOrderStale(error)) return "Alguien cambió esta orden antes que tú. Revísala e inténtalo otra vez.";
  return toUserMessage(error, fallback, { context }).message;
}

/** The invoices of the orders this person can see, without what each one says inside. */
export const listOwnInvoices = () => supabase
  .from("order_invoices")
  .select(SUMMARY)
  .neq("status", "void")
  .order("created_at", { ascending: false })
  .limit(MOST_RECENT);

const toReference = (file) => (file && !file.deleted_at ? `${file.provider}://${file.bucket}/${file.object_key}` : null);
const withReceipt = ({ receipt, ...row }) => ({ ...row, receipt_reference: toReference(receipt) });
const inOrder = (rows, field) => [...(rows || [])].sort((a, b) => (a[field] < b[field] ? -1 : 1));

/** One invoice with its lines, its payments, `receipt_reference` and `official_reference`, as listInvoices brings them. */
export async function readInvoice(id) {
  const { data, error } = await supabase.from("order_invoices").select(DETAIL).eq("id", id).maybeSingle();
  if (error || !data) return { data: null, error };
  const { official, ...invoice } = data;
  return {
    data: {
      ...withReceipt(invoice),
      official_reference: toReference(official),
      items: inOrder(data.items, "position"),
      payments: inOrder(data.payments, "received_at").map(withReceipt),
    },
    error: null,
  };
}

/**
 * Control de caja and Administración: { collected_today, credit_balance, invoices, own_order_ids }. The invoices come with their people,
 * lines and payments. `search` looks in all of them, `id` brings only that one; `own_order_ids` are the orders of this person that follow their invoice.
 */
export const listInvoices = ({ search = "", id = null } = {}) => supabase.rpc("list_order_invoices", { p_search: search || null, p_invoice_id: id });

/** The steps of the invoices of an order, for its history. */
export const listInvoiceSteps = (orderId) => supabase.rpc("get_order_invoice_timeline", { p_order_id: orderId });

/** `input`: toInvoiceInput. `invoice`: the saved one, if there is. `send`: the order goes to Control de caja. */
export const saveInvoice = ({ order, invoice, input, send }) => supabase.rpc("save_order_invoice", {
  p_order_id: order.id,
  p_invoice: input,
  p_expected_version: invoice?.version ?? null,
  p_send: send,
});

const withVersion = (invoice, params) => ({ p_invoice_id: invoice.id, p_expected_version: invoice.version, ...params });

/** `payment`: { mode, amount, method, reference, code, receiptId }. The first one writes the billing code and sends the order to Producción. */
export const collectInvoice = (invoice, { mode, amount, method, reference, code, receiptId }) => supabase.rpc("collect_order_invoice", withVersion(invoice, {
  p_mode: mode,
  p_amount: amount,
  p_method: method,
  p_reference: reference || null,
  p_billing_code: code || null,
  p_receipt_file_id: receiptId || null,
}));

/** It is already in the other system, with this code; the payment can come later. */
export const registerInvoice = (invoice, code) => supabase.rpc("register_order_invoice", withVersion(invoice, { p_code: code }));

/** Whoever sent the order takes it back to change it, while nobody confirmed it. */
export const takeBackInvoice = (invoice) => supabase.rpc("take_back_order_invoice", withVersion(invoice));

/** The payment was not so: the order comes back from Producción, while nobody started it. */
export const undoConfirmation = (invoice, reason) => supabase.rpc("undo_invoice_confirmation", withVersion(invoice, { p_reason: reason }));

/** A paid order that waited for something goes on, without charging it again. */
export const passConfirmedOrder = (order) => supabase.rpc("pass_confirmed_order", { p_order_id: order.id, p_expected_updated_at: order.updated_at });

/** The invoice of the other system, for whoever attends the client. `fileId`: of uploadReceipt. */
export const attachOfficialInvoice = (invoice, fileId) => supabase.rpc("attach_official_invoice", { p_invoice_id: invoice.id, p_file_id: fileId });

/** What a price that was wrong changes, before it is confirmed. `items` and `discount`: as in toInvoiceInput. */
export const correctSentInvoice = (invoice, { items, discount, reason }) => supabase.rpc("correct_sent_invoice", withVersion(invoice, {
  p_items: items,
  p_discount: discount,
  p_reason: reason,
}));

/** Tells the others who has it open, or that nobody does. */
export const takeInvoiceReview = (id, taken) => supabase.rpc("take_invoice_review", { p_invoice_id: id, p_taken: taken });

/** The code of an invoice that was already confirmed. */
export const changeBillingCode = (invoice, code) => supabase.rpc("change_invoice_billing_code", withVersion(invoice, { p_code: code }));

/** Only Administración: what an invoice that was already collected charges. `items` and `discount`: as in toInvoiceInput. */
export const correctInvoice = (invoice, { items, discount, reason, refundMethod }) => supabase.rpc("correct_collected_invoice", withVersion(invoice, {
  p_items: items,
  p_discount: discount,
  p_reason: reason,
  p_refund_method: refundMethod,
}));

/** The payments received on a day ("2026-12-27") of Santo Domingo, for Control de caja and Administración. */
export const getCashCount = (day) => supabase.rpc("get_cash_count", { p_day: day });

/** Another invoice that already has this billing code: { data: { code, client_name } } or null. */
export const findInvoiceWithCode = (code, invoiceId) => supabase
  .from("order_invoices")
  .select("code, client_name")
  .ilike("billing_code", code.replace(/[\\%_]/g, "\\$&"))
  .neq("id", invoiceId)
  .neq("status", "void")
  .limit(1)
  .maybeSingle();

export const returnInvoice = (invoice, reason) => supabase.rpc("return_order_invoice", withVersion(invoice, { p_reason: reason }));

// A draft without a number leaves nothing behind; the others stay in the history.
export const voidInvoice = (invoice, reason = "") => supabase.rpc("void_order_invoice", withVersion(invoice, { p_reason: reason }));

/** Trabajo and Voucher, once the order was sent. `changes`: { description, preview_image }. */
export const updateInvoicedOrder = (order, changes) => supabase.rpc("update_invoiced_order_work", {
  p_order_id: order.id,
  p_expected_updated_at: order.updated_at,
  p_changes: changes,
});

/** The photo of a payment. Answers { receipt: { fileId, storedUrl } } or { problem }. */
export async function uploadReceipt(orderId, file, onProgress) {
  try {
    const uploaded = await uploadOrderAsset({
      bucket: "payment-invoice",
      path: `orders/${orderId}/${buildStorageSafeFileName(file, "payment-")}`,
      file,
      onProgress,
      returnMetadata: true,
    });
    if (!uploaded?.fileId) throw new Error("No se pudo registrar el comprobante.");
    return { receipt: uploaded };
  } catch (error) {
    return { problem: getInvoiceError(error, "No se pudo subir el comprobante.", "invoice-receipt") };
  }
}

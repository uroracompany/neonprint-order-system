// What Caja can do with each of its orders. The database checks it again; this only decides what the screen offers.
import { canArchiveOrder } from "./archive";
import {
  ARCHIVE_MODULES,
  ORDER_STATUS,
  PAYMENT_STATUS,
  isOrderStatus,
  isOrderStatusIn,
  isPaymentPaid,
  isPaymentPartial,
  isPaymentProductionEligible,
  normalizePaymentStatus,
} from "./constants";
import { getProductionFiles } from "./production";

const hasText = (value) => Boolean(String(value || "").trim());
const isAuthorized = (order) => Boolean(order.production_authorized_at || order.production_authorized_by);

// Archived by anyone, or blocked: the payment and the authorisation wait.
const isOnHold = (order) => Boolean(
  order.is_archived
  || order.is_archived_admin
  || order.is_archived_designer
  || order.is_archived_quote
  || order.is_archived_production
  || order.is_archived_delivery
  || order.operational_status === "blocked"
);

export const isInQuote = (order) => isOrderStatus(order.status, ORDER_STATUS.IN_QUOTE);

// Whoever created the order, when nobody is said to have sold it.
export const getSellerId = (order) => order.seller_id || order.created_by || null;

export const isReturnedByQuote = (order) => (
  isOrderStatusIn(order.status, [ORDER_STATUS.IN_DESIGN, ORDER_STATUS.PENDING]) && hasText(order.return_reason)
);

/**
 * What Caja can do with the payment of an order; null when nothing.
 * - "register": it is in Caja and there is something left to collect.
 * - "correct": it says paid by mistake, and nobody relied on it yet.
 * - "complete": it went to Producción with a partial payment, and the rest is collected now.
 */
export function getPaymentMode(order) {
  if (isOnHold(order)) return null;
  const isPending = normalizePaymentStatus(order.payment_status) === PAYMENT_STATUS.PENDING;
  const isPartial = isPaymentPartial(order.payment_status);
  if (isInQuote(order) && !isAuthorized(order)) {
    if (isPaymentPaid(order.payment_status)) return "correct";
    return isPending || isPartial ? "register" : null;
  }
  const isInProduction = isOrderStatusIn(order.status, [ORDER_STATUS.IN_PRODUCTION, ORDER_STATUS.IN_TERMINATION, ORDER_STATUS.IN_COMPLETED]);
  return isPartial && isInProduction && order.production_authorized_at && order.production_authorized_by ? "complete" : null;
}

const { PENDING, PARTIAL, CREDIT, PAID } = PAYMENT_STATUS;

// The states the payment can go to from where it is. `isSemiAdmin`: they have its Caja, but credit and corrections are of Caja.
export function getPaymentChoices(order, mode = getPaymentMode(order), { isSemiAdmin = false } = {}) {
  if (isSemiAdmin) return mode === "correct" ? [] : getPaymentChoices(order, mode).filter((status) => status !== CREDIT);
  if (mode === "correct") return [PENDING, PARTIAL];
  if (mode === "complete") return [CREDIT, PAID];
  if (mode === "register") return isPaymentPartial(order.payment_status) ? [PAID] : [PARTIAL, CREDIT, PAID];
  return [];
}

// Caja writes the invoice code only while nothing was collected, and only if whoever attends the client does not do it.
const canWriteInvoice = (order, mode = getPaymentMode(order)) => (
  mode === "register"
  && normalizePaymentStatus(order.payment_status) === PENDING
  && order.invoice_assignment_mode === "cashier"
);

/**
 * What can be saved with what the person wrote in the payment of an order.
 * `draft`: { status, invoice }; `status` is empty while none was chosen.
 * Answers { choices, writesInvoice, invoice, status, isInvoiceOnly, canSave, problem, needsClient }.
 */
export function checkPayment(order, draft, options) {
  const mode = getPaymentMode(order);
  const choices = getPaymentChoices(order, mode, options);
  const writesInvoice = canWriteInvoice(order, mode);
  const saved = String(order.invoice_number || "").trim();
  const invoice = writesInvoice ? draft.invoice.trim() : saved;
  const status = choices.includes(draft.status) ? draft.status : "";
  const isInvoiceOnly = !status && writesInvoice && Boolean(invoice) && invoice !== saved;
  const needsInvoice = !invoice && mode !== "correct";
  const needsClient = status === CREDIT && !order.client_id;
  let problem = "";
  if (needsInvoice && !writesInvoice && mode) problem = "Falta que quien atiende al cliente registre el código de factura.";
  else if (needsClient) problem = "Para darle crédito, la orden necesita un cliente registrado.";
  else if (needsInvoice && status) problem = "Escribe el código de factura para guardar el pago.";
  return { mode, choices, writesInvoice, invoice, status, isInvoiceOnly, needsClient, problem, canSave: !problem && Boolean(status || isInvoiceOnly) };
}

// The files that go to Producción: the final ones of Diseño, or the ones the client brought.
export function getQuoteFiles(order) {
  const role = order.order_design_type === "EXTERNAL_DESING" ? "client_source" : "internal_deliverable";
  const files = getProductionFiles(order).filter((file) => file.design_asset_role === role);
  const withoutArea = files.filter((file) => !file.production_area_code).length;
  return { total: files.length, withoutArea, ready: files.length > 0 && !withoutArea };
}

// It waits in Caja for its authorisation, whether or not it has what it needs.
export const isToAuthorize = (order) => isInQuote(order) && !isAuthorized(order) && !isOnHold(order);

export const canAuthorizeProduction = (order) => (
  isToAuthorize(order) && isPaymentProductionEligible(order.payment_status) && getQuoteFiles(order).ready
);

export const canReturnFromQuote = (order) => isInQuote(order) && !isPaymentPaid(order.payment_status) && !order.is_archived_quote;

export const canArchiveQuoteOrder = (order, userId) => canArchiveOrder(order, ARCHIVE_MODULES.QUOTE, userId);

// An order that was created without a registered client.
export const canLinkClient = (order) => !order.client_id && !isOnHold(order) && !isOrderStatusIn(order.status, [ORDER_STATUS.CANCELLED, ORDER_STATUS.IN_DELIVERED]);

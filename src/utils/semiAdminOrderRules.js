// What a Semi-Administrador can do with each order: any stage can be theirs. The database checks it again; this only decides what
// the screens offer.
import { ORDER_STATUS, PAYMENT_STATUS, isOrderStatus, normalizeOrderStatus, normalizePaymentStatus } from "./constants";
import { getRulingInvoice, isInReview, isInvoiceAuthorized, isInvoiceCollectable } from "./invoiceRules";
import { isExternalDesign } from "./orderPresentation";
import { getPaymentMode } from "./quoteOrderRules";

const STAGES = {
  [ORDER_STATUS.PENDING]: "sales",
  [ORDER_STATUS.IN_DESIGN]: "design",
  [ORDER_STATUS.IN_QUOTE]: "quote",
  [ORDER_STATUS.IN_PRODUCTION]: "production",
  [ORDER_STATUS.IN_TERMINATION]: "production",
  [ORDER_STATUS.IN_COMPLETED]: "delivery",
  [ORDER_STATUS.IN_DELIVERED]: "done",
};
/** "sales", "design", "quote", "production", "delivery", "done"; null for a cancelled one. */
export const getSemiAdminStage = (order) => STAGES[normalizeOrderStatus(order.status)] || null;

/** Who has each stage of the order: { sales, design, quote, delivery }, ids or null. */
export const getHolderIds = (order) => ({
  sales: order.seller_id || order.created_by || null,
  design: order.designer_id || null,
  quote: order.quote_id || null,
  delivery: order.delivery_id || null,
});
export const getHolderId = (order) => getHolderIds(order)[getSemiAdminStage(order)] || null;

/** The ones they created, sold or designed. */
export const isOwnOfSemiAdmin = (order, actorId) => Boolean(actorId) && [order.created_by, order.seller_id, order.designer_id].includes(actorId);

const isStopped = (order) => Boolean(order.is_archived || order.is_archived_admin || order.operational_status === "blocked");
const FILES_OF_DESIGN = ["design", "preview", "reference"];
const hasDesignFiles = (order) => (
  !["", "[]"].includes(String(order.order_file_url || "").trim())
  || Boolean(String(order.preview_image || "").trim())
  || (order.order_production_files || []).length > 0
  || (order.order_files || []).some((file) => FILES_OF_DESIGN.includes(file.category) && file.status === "uploaded" && !file.deleted_at)
);

/** Whether another person can have the stage it is in: Diseño, until it has files; Caja, until something is paid. */
export function canChangeHolder(order) {
  if (isStopped(order)) return false;
  const stage = getSemiAdminStage(order);
  if (stage === "design") return !hasDesignFiles(order);
  if (stage === "quote") return normalizePaymentStatus(order.payment_status) === PAYMENT_STATUS.PENDING;
  return stage === "delivery";
}

/** They have its Caja and there is an invoice to review or to collect. The rest of one whose order was delivered belongs to Créditos. */
export const canCollectInvoice = (order, invoice, actorId) => (
  Boolean(actorId) && order.quote_id === actorId && !isStopped(order) && (isInReview(invoice) || isInvoiceCollectable(getRulingInvoice(invoice)))
);

/** They have its Caja and there is a payment to write, in an order without an invoice. */
export const canCollectOrder = (order, invoice, actorId) => (
  Boolean(actorId) && order.quote_id === actorId && !getRulingInvoice(invoice) && ["register", "complete"].includes(getPaymentMode(order))
);

/** Caja said yes and it still waits for somebody to send it to Producción. */
export const isAuthorizedInQuote = (order, invoice) => (
  isOrderStatus(order.status, ORDER_STATUS.IN_QUOTE)
  && Boolean(order.production_authorized_at && order.production_authorized_by)
  && (!getRulingInvoice(invoice) || isInvoiceAuthorized(invoice))
);

/** Whose turn it is once Caja said yes, { stage, id }: whoever prepared the order sends it to Producción. Null before. */
export const getSender = (order, invoice) => {
  if (!isAuthorizedInQuote(order, invoice)) return null;
  return isExternalDesign(order) && !order.designer_id ? { stage: "sales", id: order.seller_id || order.created_by || null } : { stage: "design", id: order.designer_id || null };
};

/** Whoever designed it, brought it with its design or has its Caja sends it to Producción. */
export const canSendToProduction = (order, actorId) => Boolean(actorId) && !isStopped(order) && (
  order.quote_id === actorId || (isExternalDesign(order) ? [order.seller_id, order.created_by] : [order.designer_id]).includes(actorId)
);

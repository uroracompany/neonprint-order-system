// What Control de caja can do with an order that has no invoice, from before them. The database checks it again; this only decides
// what the screen offers.
import { canArchiveOrder } from "./archive";
import { ARCHIVE_MODULES, ORDER_STATUS, PAYMENT_STATUS, isOrderStatusIn, isPaymentPartial, isPaymentProductionEligible } from "./constants";

// Archived by anyone, or blocked: it waits.
const isOnHold = (order) => Boolean(
  order.is_archived
  || order.is_archived_admin
  || order.is_archived_designer
  || order.is_archived_quote
  || order.is_archived_production
  || order.is_archived_delivery
  || order.operational_status === "blocked"
);

// Whoever created the order, when nobody is said to have sold it.
export const getSellerId = (order) => order.seller_id || order.created_by || null;

/** It was paid, and something keeps it from Producción. */
export const isPaidWaiting = (order) => !isOnHold(order)
  && isOrderStatusIn(order.status, [ORDER_STATUS.IN_DESIGN, ORDER_STATUS.IN_QUOTE])
  && isPaymentProductionEligible(order.payment_status);

/** It went to Producción with a part paid, and the rest is collected now. */
export const canCompletePayment = (order) => !isOnHold(order)
  && isPaymentPartial(order.payment_status)
  && isOrderStatusIn(order.status, [ORDER_STATUS.IN_PRODUCTION, ORDER_STATUS.IN_TERMINATION, ORDER_STATUS.IN_COMPLETED])
  && Boolean(order.production_authorized_at && order.production_authorized_by);

export const needsClientForCredit = (order, status) => status === PAYMENT_STATUS.CREDIT && !order.client_id;

export const canArchiveQuoteOrder = (order, userId) => canArchiveOrder(order, ARCHIVE_MODULES.QUOTE, userId);

// An order that was created without a registered client.
export const canLinkClient = (order) => !order.client_id && !isOnHold(order) && !isOrderStatusIn(order.status, [ORDER_STATUS.CANCELLED, ORDER_STATUS.IN_DELIVERED]);

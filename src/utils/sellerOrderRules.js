// What Sales and the Semi-Administrator may do with an order. The server checks every rule again.
import { ARCHIVE_MODULES, ORDER_STATUS, isOrderStatus, isOrderStatusIn, isPaymentCredit, isPaymentPaid, isPaymentPartial, isPaymentProductionEligible } from "./constants.js";
import { canArchiveOrder } from "./archive.js";

const isExternalDesign = (order) => order?.order_design_type === "EXTERNAL_DESING";
const isBlocked = (order) => order?.operational_status === "blocked";

export const isOwnOrder = (order, actorId) => Boolean(actorId) && (order?.seller_id === actorId || order?.created_by === actorId);

export const canSellerEditOrder = (order, isSemiAdmin = false) => (
  Boolean(order)
  && !order.is_archived
  && !isOrderStatusIn(order.status, [ORDER_STATUS.IN_QUOTE, ORDER_STATUS.IN_DELIVERED, ORDER_STATUS.CANCELLED])
  && (!isSemiAdmin || isOrderStatus(order.status, ORDER_STATUS.PENDING))
);

// The invoice number stays open until Producción is authorized.
export const isInvoiceNumberOpen = (order) => (
  !order?.production_authorized_at && !order?.production_authorized_by
  && !order?.is_archived && !order?.is_archived_admin
  && !isBlocked(order)
  && !isOrderStatusIn(order?.status, [ORDER_STATUS.CANCELLED, ORDER_STATUS.IN_DELIVERED, ORDER_STATUS.IN_COMPLETED])
);

// Sales writes it only in its own orders and when Caja does not assign it.
export const canSellerEditInvoice = (order, { actorId, isSemiAdmin = false } = {}) => (
  isInvoiceNumberOpen(order)
  && order?.invoice_assignment_mode !== "cashier"
  && isOwnOrder(order, actorId)
  && isOrderStatusIn(order?.status, isSemiAdmin ? [ORDER_STATUS.PENDING, ORDER_STATUS.IN_DESIGN] : [ORDER_STATUS.PENDING])
);

// Owner decision D3 (2026-12-17): a semi_admin cancels any unpaid order before Production, with a reason.
export const SEMI_ADMIN_MIN_REASON_LENGTH = 10;

const canSemiAdminCancelOrder = (order, actorId) => (
  Boolean(actorId)
  && Boolean(order)
  && !order.is_archived
  && isOrderStatusIn(order.status, [ORDER_STATUS.PENDING, ORDER_STATUS.IN_DESIGN, ORDER_STATUS.IN_QUOTE])
  && String(order.payment_status || "").trim() === "Pending_Payment"
);

export const canCancelOrder = (order, { isSemiAdmin = false, actorId } = {}) => (
  isSemiAdmin
    ? canSemiAdminCancelOrder(order, actorId)
    : Boolean(order) && !isOrderStatus(order.status, ORDER_STATUS.CANCELLED) && !order.is_archived
      && !isPaymentPaid(order.payment_status) && !isPaymentPartial(order.payment_status) && !isPaymentCredit(order.payment_status)
);

// Owner decision D4: a semi_admin archives only its own orders.
export const canSellerArchiveOrder = (order, { actorId, isSemiAdmin = false } = {}) => (
  canArchiveOrder(order, ARCHIVE_MODULES.SELLER, actorId) && (!isSemiAdmin || isOwnOrder(order, actorId))
);

const canSellerMoveOrder = (order, { actorId, isSemiAdmin = false } = {}) => (
  !isSemiAdmin && isOwnOrder(order, actorId) && !order.is_archived && !isBlocked(order)
);

export const canSellerSendInternalOrderToDesign = (order, actor) => (
  canSellerMoveOrder(order, actor)
  && order.order_design_type === "INTERNAL_DESING"
  && isOrderStatus(order.status, ORDER_STATUS.PENDING)
);

export const canSellerSendExternalOrderToQuote = (order, actor) => (
  canSellerMoveOrder(order, actor) && isExternalDesign(order) && isOrderStatus(order.status, ORDER_STATUS.PENDING)
);

export const canSellerRouteExternalOrderToProduction = (order, actor) => (
  canSellerMoveOrder(order, actor)
  && isExternalDesign(order)
  && isOrderStatus(order.status, ORDER_STATUS.IN_QUOTE)
  && isPaymentProductionEligible(order.payment_status)
  && Boolean(order.production_authorized_at && order.production_authorized_by)
);

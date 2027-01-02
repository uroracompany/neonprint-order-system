// What a designer can do with each order. The database checks it again; this only decides what the screen offers.
import { ORDER_STATUS, PAYMENT_STATUS, isOrderStatus, isPaymentProductionEligible, normalizePaymentStatus } from "./constants";
import { getActiveDesignerFiles } from "./designerFullOrderEdit";
import { getDesignerFileProgress, hasPrintType } from "./designerOrderFiles";
import { getOrderCompletionGaps } from "./orderCompletion";

const hasText = (value) => Boolean(String(value || "").trim());

const canWorkOn = (order, actorId, status) => Boolean(
  actorId
  && order?.designer_id === actorId
  && isOrderStatus(order.status, status)
  && !order.is_archived
  && !order.is_archived_designer
  && order.operational_status !== "blocked"
);

const everyFile = (order, isReady) => {
  const files = getActiveDesignerFiles(order);
  return files.length > 0 && files.every(isReady);
};

// What Caja needs and the order still lacks.
export function getDesignerGaps(order) {
  const { missingDescription, missingVoucher } = getOrderCompletionGaps(order);
  const files = getDesignerFileProgress(order);
  return {
    description: missingDescription,
    voucher: missingVoucher,
    files,
    filesPending: files.total === 0 || files.ready < files.total || files.unregistered > 0,
  };
}

export const hasDesignerGaps = (order) => {
  const gaps = getDesignerGaps(order);
  return gaps.description || gaps.voucher || gaps.filesPending;
};

// Diseño can still correct a file after sending the order.
export const canChangeDesignerFiles = (order, actorId) => Boolean(
  actorId
  && order?.designer_id === actorId
  && !order.is_archived
  && !order.is_archived_admin
  && !order.is_archived_designer
  && order.operational_status !== "blocked"
);

export const canDesignerSendToQuote = (order, actorId) => (
  canWorkOn(order, actorId, ORDER_STATUS.IN_DESIGN)
  && everyFile(order, (file) => Boolean(file.production_area_code) && hasText(file.public_label))
  && !hasDesignerGaps(order)
);

export const canDesignerRouteToProduction = (order, actorId) => (
  canWorkOn(order, actorId, ORDER_STATUS.IN_QUOTE)
  && isPaymentProductionEligible(order.payment_status)
  && Boolean(order.production_authorized_at && order.production_authorized_by)
  && everyFile(order, (file) => Boolean(file.production_area_code) && hasPrintType(file))
);

// The designer attends the client (ADR 0022): until Producción has it, the order can go on with another designer.
export const canDesignerPass = (order, actorId) => canWorkOn(order, actorId, ORDER_STATUS.IN_DESIGN) || canWorkOn(order, actorId, ORDER_STATUS.IN_QUOTE);

// With a payment only Administración cancels it.
export const canDesignerCancel = (order, actorId) => canDesignerPass(order, actorId) && normalizePaymentStatus(order.payment_status) === PAYMENT_STATUS.PENDING;

// To whoever of Administración created it. One created by Diseño has nobody to go back to.
export const canDesignerReturnToSales = (order, actorId) => (
  canWorkOn(order, actorId, ORDER_STATUS.IN_DESIGN)
  && order.order_design_type === "INTERNAL_DESING"
  && Boolean(order.seller_id)
  && order.created_by !== actorId
);

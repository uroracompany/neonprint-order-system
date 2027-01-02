// What a Semi-Administrador can do with each order: Diseño and Entrega can be theirs, and they make what they designed. Control de
// caja never is (ADR 0023). The database checks it again; this only decides what the screens offer.
import { ORDER_STATUS, PAYMENT_STATUS, PRODUCTION_FILE_STATUS, normalizeOrderStatus } from "./constants";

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

/** The least that a reason of theirs has to say, in the database. */
export const SEMI_ADMIN_MIN_REASON_LENGTH = 10;

const isStopped = (order) => Boolean(order.is_archived || order.is_archived_admin || order.operational_status === "blocked");
const FILES_OF_DESIGN = ["design", "preview", "reference"];
const hasDesignFiles = (order) => (
  !["", "[]"].includes(String(order.order_file_url || "").trim())
  || Boolean(String(order.preview_image || "").trim())
  || (order.order_production_files || []).length > 0
  || (order.order_files || []).some((file) => FILES_OF_DESIGN.includes(file.category) && file.status === "uploaded" && !file.deleted_at)
);

/** Whether another person can have the stage it is in: Diseño, until it has files, and Entrega. */
export function canChangeHolder(order) {
  if (isStopped(order)) return false;
  const stage = getSemiAdminStage(order);
  return stage === "delivery" || (stage === "design" && !hasDesignFiles(order));
}

/** Whether they still prepare it: the ones they created, until Diseño has it. */
export const canPrepare = (order, actorId) => (
  Boolean(actorId) && [order.created_by, order.seller_id].includes(actorId) && getSemiAdminStage(order) === "sales" && !isStopped(order)
);
/** Any order that nobody paid, before Producción (owner decision D3, 2026-12-17). */
export const canCancelOrder = (order) => (
  ["sales", "design", "quote"].includes(getSemiAdminStage(order)) && !order.is_archived && order.payment_status === PAYMENT_STATUS.PENDING
);

/** The files of an order that they designed and also make, while it is in Producción. */
export const getOwnFiles = (order, actorId) => (
  Boolean(actorId) && order.designer_id === actorId && getSemiAdminStage(order) === "production"
    ? (order.order_production_files || []).filter((file) => file.assigned_to === actorId && file.design_asset_role !== "reference")
    : []
);
/** The ones that are still to do, unless the order is stopped. */
export const getOwnFilesToDo = (order, actorId) => (
  isStopped(order) ? [] : getOwnFiles(order, actorId).filter((file) => file.status !== PRODUCTION_FILE_STATUS.COMPLETED && !file.problem)
);

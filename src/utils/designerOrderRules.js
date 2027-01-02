// What a designer can do with each order. The database checks it again; this only decides what the screen offers.
import { ORDER_STATUS, PAYMENT_STATUS, isOrderStatus, normalizePaymentStatus } from "./constants";
import { getDesignerFileProgress } from "./designerOrderFiles";

const listFormat = new Intl.ListFormat("es", { type: "conjunction" });
const hasText = (value) => Boolean(String(value || "").trim());

const canWorkOn = (order, actorId, status) => Boolean(
  actorId
  && order?.designer_id === actorId
  && isOrderStatus(order.status, status)
  && !order.is_archived
  && !order.is_archived_designer
  && order.operational_status !== "blocked"
);

/** What the order still lacks to leave Diseño, apart from its invoice. An express one goes without a voucher (ADR 0013). */
export function getDesignerGaps(order) {
  const files = getDesignerFileProgress(order);
  return {
    client: !order.client_id,
    description: !hasText(order.description),
    voucher: !order.express && !hasText(order.preview_image),
    files,
    filesPending: files.total === 0 || files.ready < files.total || files.unregistered > 0,
  };
}

export const hasDesignerGaps = (order) => {
  const gaps = getDesignerGaps(order);
  return gaps.client || gaps.description || gaps.voucher || gaps.filesPending;
};

const countFiles = (count) => `${count} ${count === 1 ? "archivo" : "archivos"}`;

/** "Falta el voucher y preparar 1 archivo", or empty when nothing is missing. `gaps`: getDesignerGaps. */
export function describeDesignerGaps({ client, description, voucher, files }) {
  const missing = [];
  if (client) missing.push("el cliente registrado");
  if (description) missing.push("lo que pidió el cliente");
  if (voucher) missing.push("el voucher");
  if (files.unregistered) missing.push(`subir otra vez ${countFiles(files.unregistered)}`);
  else if (!files.total) missing.push("el archivo final");
  if (files.ready < files.total) missing.push(`preparar ${countFiles(files.total - files.ready)}`);
  return missing.length ? `Falta ${listFormat.format(missing)}` : "";
}

// Diseño can still correct a file after sending the order.
export const canChangeDesignerFiles = (order, actorId) => Boolean(
  actorId
  && order?.designer_id === actorId
  && !order.is_archived
  && !order.is_archived_admin
  && !order.is_archived_designer
  && order.operational_status !== "blocked"
);

// The designer attends the client (ADR 0022): until Producción has it, the order can go on with another designer.
export const canDesignerPass = (order, actorId) => canWorkOn(order, actorId, ORDER_STATUS.IN_DESIGN) || canWorkOn(order, actorId, ORDER_STATUS.IN_QUOTE);

// With a payment only Administración cancels it.
export const canDesignerCancel = (order, actorId) => canDesignerPass(order, actorId) && normalizePaymentStatus(order.payment_status) === PAYMENT_STATUS.PENDING;

// Resolves the single "next action" banner shown at the top of the Production order detail modal.
// Pure on purpose, like designerNextAction.js / quoteNextAction.js: the modal passes in values it already computes
// (own files summary, team progress, review/transfer/rework state), so the banner can never disagree with the files list.
// Priority is top-to-bottom: the first matching rule wins.
//
// Business rule (constants.js): production accepts paid | partial | credit, DELIVERY accepts only paid | credit.
import {
  ORDER_STATUS,
  isOrderStatus,
  isOrderStatusIn,
  isPaymentDeliveryEligible,
  isPaymentPartial,
} from "./constants";

const HANDLED_STATUSES = [ORDER_STATUS.IN_PRODUCTION, ORDER_STATUS.IN_TERMINATION, ORDER_STATUS.IN_COMPLETED];
const PARTIAL_DELIVERY_NOTE = "Pago parcial: se podrá producir, pero no se entregará hasta que se marque como pagada o a crédito.";
const UNPAID_DELIVERY_NOTE = "Sin pago registrado: no se entregará hasta que se marque como pagada o a crédito.";
const FILES_CTA = { target: "files", label: "Ver mis archivos" };

const count = (value) => Math.max(Number(value) || 0, 0);
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const joinNames = (names) => {
  const list = names.filter(Boolean);
  if (list.length <= 2) return list.join(" y ");
  return `${list.slice(0, 2).join(", ")} y ${list.length - 2} más`;
};

/**
 * @param {object} input
 * @param {boolean} input.isArchived              any archive flag of the order
 * @param {boolean} input.isBlocked               operational_status === "blocked"
 * @param {string}  input.status                  order status
 * @param {string}  input.paymentStatus           order payment status
 * @param {number}  input.overdueDays             0 when not overdue / terminal
 * @param {boolean} input.hasPendingReview        admin/Caja change the operator must acknowledge
 * @param {number}  input.pendingTransferCount    transfer receipts waiting for acknowledgement
 * @param {boolean} input.isReworkReturned        order returned by Delivery
 * @param {{ total, pending, inProduction, inTermination, completed }} input.own   the operator's own files
 * @param {null | { pending: number, names: string[] }} input.others  other members not done; null while unknown
 * @returns {null | { id: string, tone: "danger"|"warning"|"info"|"success", title: string, detail: string,
 *   cta?: { target: "files", label: string } }}
 */
export function getProductionNextAction({
  isArchived = false,
  isBlocked = false,
  status = "",
  paymentStatus = "",
  overdueDays = 0,
  hasPendingReview = false,
  pendingTransferCount = 0,
  isReworkReturned = false,
  own = {},
  others = null,
} = {}) {
  // Delivered, cancelled, archived or other stages: no banner. Runs before "blocked" so a blocked-but-delivered order is quiet.
  if (isArchived || !isOrderStatusIn(status, HANDLED_STATUSES)) return null;

  if (isBlocked) {
    return { id: "blocked", tone: "danger", title: "Orden bloqueada", detail: "No se puede avanzar hasta que se desbloquee." };
  }

  if (hasPendingReview) {
    return {
      id: "review-pending",
      tone: "warning",
      title: "Hay cambios de la orden por confirmar",
      detail: "Confirma el aviso de abajo antes de continuar.",
    };
  }

  const transfers = count(pendingTransferCount);
  if (transfers > 0) {
    return {
      id: "transfer-received",
      tone: "info",
      title: transfers === 1 ? "Te traspasaron archivos" : "Te traspasaron archivos de varios compañeros",
      detail: "Confirma la recepción en el aviso de abajo.",
    };
  }

  const pending = count(own.pending);
  const inProduction = count(own.inProduction);
  const inTermination = count(own.inTermination);
  const total = count(own.total);
  const toWork = pending + inProduction;
  const open = toWork + inTermination;
  const deliveryOk = isPaymentDeliveryEligible(paymentStatus);
  const paymentNote = deliveryOk ? "" : (isPaymentPartial(paymentStatus) ? PARTIAL_DELIVERY_NOTE : UNPAID_DELIVERY_NOTE);
  const withNote = (detail) => (paymentNote ? `${detail} ${paymentNote}` : detail);
  const orderCompleted = isOrderStatus(status, ORDER_STATUS.IN_COMPLETED);
  const days = count(overdueDays);

  if (isReworkReturned && open > 0) {
    return {
      id: "rework",
      tone: "warning",
      title: "Devuelta por Entrega",
      detail: withNote("Corrige lo indicado y vuelve a enviarla a la misma persona de entrega."),
      cta: FILES_CTA,
    };
  }

  if (days > 0 && open > 0) {
    return {
      id: "overdue-work",
      tone: "danger",
      title: `Atrasada ${plural(days, "día", "días")}`,
      detail: withNote(open === 1
        ? "Completa tu archivo pendiente lo antes posible."
        : `Completa tus ${plural(open, "archivo pendiente", "archivos pendientes")} lo antes posible.`),
      cta: FILES_CTA,
    };
  }

  if (toWork > 0) {
    const parts = [
      pending > 0 && plural(pending, "pendiente", "pendientes"),
      inProduction > 0 && `${inProduction} en producción`,
      inTermination > 0 && `${inTermination} en terminación`,
    ].filter(Boolean);
    return {
      id: "own-pending",
      tone: "info",
      title: `Tienes ${plural(toWork, "archivo", "archivos")} por trabajar`,
      detail: withNote(`${parts.join(", ")}.`),
      cta: FILES_CTA,
    };
  }

  if (inTermination > 0) {
    return {
      id: "own-termination",
      tone: "info",
      title: `${plural(inTermination, "archivo", "archivos")} en terminación`,
      detail: withNote("Márcalos como completados cuando terminen."),
      cta: FILES_CTA,
    };
  }

  const othersKnown = others && typeof others === "object";
  const othersPending = othersKnown ? count(others.pending) : 0;

  if (total === 0 && !orderCompleted) {
    return {
      id: "no-files",
      tone: "info",
      title: "No tienes archivos asignados en esta orden",
      detail: "Puedes consultar el avance del equipo en Progreso del equipo.",
    };
  }

  // Own work (if any) is done from here on.
  if (orderCompleted || (othersKnown && othersPending === 0)) {
    if (!deliveryOk) {
      return {
        id: "all-complete-no-delivery",
        tone: "warning",
        title: "Producción terminada, pero Entrega aún no podrá recibirla",
        detail: paymentNote,
      };
    }
    return { id: "all-complete", tone: "success", title: "Producción terminada", detail: "La orden pasa a Entrega." };
  }

  if (othersKnown) {
    const who = joinNames(others.names || []);
    return {
      id: "waiting-others",
      tone: "info",
      title: "Tu parte está lista",
      detail: withNote(`Falta que terminen ${who || plural(othersPending, "compañero", "compañeros")} (${plural(othersPending, "pendiente", "pendientes")}).`),
    };
  }

  return { id: "own-done", tone: "info", title: "Tu parte está lista", detail: withNote("Todos tus archivos están completados.") };
}

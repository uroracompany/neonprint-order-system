// Resolves the single "next action" banner shown at the top of the Caja (Quote) order detail modal.
// Pure on purpose, like designerNextAction.js: the modal passes in the predicates it already computes for its footer
// buttons (authorization context, payment eligibility, files blocker, canAuthorize, canManagePayment, ...), so the
// banner can never disagree with the buttons. Priority is top-to-bottom: the first matching rule wins.
//
// Business rule (constants.js): production accepts paid | partial | credit, DELIVERY accepts only paid | credit.
// A partial order can therefore be produced but cannot be delivered until it is marked as paid (or credit).
import {
  ORDER_STATUS,
  isOrderStatus,
  isOrderStatusIn,
  isPaymentDeliveryEligible,
  isPaymentPartial,
} from "./constants";

const PARTIAL_DELIVERY_NOTE = "Pago parcial: se podrá producir, pero no se entregará hasta que se marque como pagada o a crédito.";
const HANDLED_STATUSES = [ORDER_STATUS.IN_QUOTE, ORDER_STATUS.IN_PRODUCTION, ORDER_STATUS.IN_TERMINATION, ORDER_STATUS.IN_COMPLETED];

/**
 * @param {object} input
 * @param {boolean} input.isArchived                 any archive flag the footer already checks
 * @param {boolean} input.isBlocked                  operational_status === "blocked"
 * @param {string}  input.status                     order status
 * @param {string}  input.paymentStatus              order payment status
 * @param {boolean} input.isAuthorized               Boolean(order.production_authorized_at)
 * @param {boolean} input.authorizationContext       isAuthorizationContextVisible
 * @param {boolean} input.paymentEligible            isPaymentProductionEligible(payment_status)
 * @param {boolean} input.showIncompleteFilesBlocker payment eligible but production files not ready
 * @param {string}  input.filesBlocker               existing copy explaining the files blocker
 * @param {boolean} input.canAuthorize               canAuthorizeProduction
 * @param {boolean} input.authorizing                authorization request in flight
 * @param {boolean} input.canManagePayment           Caja may open the payment manager for this order
 * @returns {null | { id: string, tone: "danger"|"warning"|"info"|"success", title: string, detail: string,
 *   cta?: { target: "manage-payment"|"authorize-production", label: string, disabled?: boolean } }}
 */
export function getQuoteNextAction({
  isArchived = false,
  isBlocked = false,
  status = "",
  paymentStatus = "",
  isAuthorized = false,
  authorizationContext = false,
  paymentEligible = false,
  showIncompleteFilesBlocker = false,
  filesBlocker = "",
  canAuthorize = false,
  authorizing = false,
  canManagePayment = false,
} = {}) {
  // Archived orders and stages Caja does not drive (delivered, cancelled, returned to Design...) get no banner.
  // This runs BEFORE the blocked check so a blocked-but-delivered order never shows "Orden bloqueada".
  if (isArchived || !isOrderStatusIn(status, HANDLED_STATUSES)) return null;

  if (isBlocked) {
    return {
      id: "blocked",
      tone: "danger",
      title: "Orden bloqueada",
      detail: "No se puede avanzar hasta que se desbloquee.",
    };
  }

  const partial = isPaymentPartial(paymentStatus);
  const paymentCta = canManagePayment ? { target: "manage-payment", label: "Gestionar pagos" } : undefined;
  const withCta = (action, cta) => (cta ? { ...action, cta } : action);

  if (authorizationContext && !paymentEligible) {
    return withCta({
      id: "set-payment",
      tone: "warning",
      title: "Define el estado de pago",
      detail: "Cuando sepas cómo pagará el cliente, configura el estado de la orden (pagado, parcial o crédito) para poder autorizarla.",
    }, paymentCta);
  }

  if (showIncompleteFilesBlocker) {
    return {
      id: "files-incomplete",
      tone: "warning",
      title: "Faltan archivos listos para producción",
      detail: filesBlocker || "Completa el área de producción de cada archivo para continuar.",
    };
  }

  if (canAuthorize) {
    return {
      id: "authorize",
      tone: "success",
      title: "Autoriza la orden para enviarla a Producción",
      detail: `Pago validado y archivos con área asignada. Al autorizarla, podrá enviarse a Producción.${partial ? ` ${PARTIAL_DELIVERY_NOTE}` : ""}`,
      cta: {
        target: "authorize-production",
        label: authorizing ? "Autorizando..." : "Autorizar para Producción",
        disabled: Boolean(authorizing),
      },
    };
  }

  if (isOrderStatus(status, ORDER_STATUS.IN_QUOTE) && isAuthorized) {
    return withCta({
      id: "authorized-waiting",
      tone: "info",
      title: "Producción autorizada",
      detail: `Falta que el responsable operativo la envíe a Producción.${partial ? ` ${PARTIAL_DELIVERY_NOTE}` : ""}`,
    }, partial ? paymentCta : undefined);
  }

  if (!isPaymentDeliveryEligible(paymentStatus)) {
    const reason = partial ? "pago parcial" : "sin pago registrado";
    if (isOrderStatusIn(status, [ORDER_STATUS.IN_PRODUCTION, ORDER_STATUS.IN_TERMINATION])) {
      return withCta({
        id: "no-delivery-yet",
        tone: "warning",
        title: partial ? "Pago parcial: aún no se puede entregar" : "Sin pago registrado: aún no se puede entregar",
        detail: "Puede avanzar en producción, pero Entrega no podrá recibirla hasta que se marque como pagada o a crédito.",
      }, paymentCta);
    }
    if (isOrderStatus(status, ORDER_STATUS.IN_COMPLETED)) {
      return withCta({
        id: "delivery-blocked",
        tone: "danger",
        title: `No se puede entregar: ${reason}`,
        detail: "La orden está lista, pero Entrega no puede recibirla hasta que se marque como pagada o a crédito.",
      }, paymentCta);
    }
  }

  return null;
}

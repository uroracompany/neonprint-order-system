// An order without an invoice as Control de caja shows it: words, tones and which buttons work. The components only draw this, and
// the page runs the action whose key they return.
import { ORDER_STATUS, normalizeOrderStatus } from "./constants";
import { NOTHING_TO_DO, STAGE_NOTICES, STAGE_PLACES, getClosedReason, getLinkButton, getStoppedSummary, getWhatsAppAction, presentOrder } from "./orderPresentation";
import { canArchiveQuoteOrder, canCompletePayment, canLinkClient, isPaidWaiting } from "./quoteOrderRules";
import { getOrderStepLabel } from "./orderStage";
import { getNow } from "./serverTime";

/** A paid order goes on, without charging it again (passConfirmedOrder). */
export const PASS_ACTION = { key: "pass_confirmed", label: "Terminar de pasar" };
const WAITING = "Pagada, falta pasarla a Producción";

function getPrimaryAction(order) {
  if (isPaidWaiting(order)) return PASS_ACTION;
  if (canCompletePayment(order)) return { key: "pay", label: "Completar pago" };
  return { key: null, label: "Sin pendientes", disabled: true, reason: getClosedReason(order, order.is_archived || order.is_archived_quote) || NOTHING_TO_DO };
}

function getNotice(order) {
  if (order.operational_status === "blocked") return "Esta orden está bloqueada";
  if (isPaidWaiting(order)) return WAITING;
  if (canCompletePayment(order)) return "Falta cobrar el resto";
  return STAGE_NOTICES[normalizeOrderStatus(order.status)] || "Todavía está en Diseño";
}

export function presentQuoteOrder(order, { actorId, now = getNow() } = {}) {
  const primary = getPrimaryAction(order);
  const whatsApp = getWhatsAppAction(order);
  return {
    ...presentOrder(order, { now }),
    showPaymentOnCard: normalizeOrderStatus(order.status) !== ORDER_STATUS.CANCELLED,
    notice: getNotice(order),
    primary,
    rowAction: primary.disabled ? null : primary,
    quick: [{ key: "view", label: "Ver orden", description: "Ver la orden", icon: "eye" }, getLinkButton(order)],
    menu: [
      { key: "view", label: "Ver detalle", icon: "eye" },
      ...(whatsApp ? [whatsApp] : []),
      ...(canLinkClient(order) ? [{ key: "link_client", label: "Elegir cliente registrado", icon: "user" }] : []),
      ...(canArchiveQuoteOrder(order, actorId) ? [{ key: "archive", label: "Archivar orden", icon: "archive" }] : []),
    ],
  };
}

// What the dark card says: { eyebrow, title, detail }.
function getSummary(view) {
  const { order } = view;
  const stopped = getStoppedSummary(view, { archived: order.is_archived || order.is_archived_quote });
  if (stopped) return stopped;
  const eyebrow = getOrderStepLabel(order);
  if (isPaidWaiting(order)) return { eyebrow, title: "Ya está pagada", detail: "Pásala a Producción. Si le falta algo, te lo decimos." };
  return {
    eyebrow,
    title: STAGE_PLACES[normalizeOrderStatus(order.status)] || view.title,
    detail: canCompletePayment(order) ? "Falta cobrar el resto. No se entrega hasta que esté pagada o a crédito." : "",
  };
}

/** What the page of an order shows around its content: the dark card and the buttons. */
export const getQuotePage = (view) => ({
  summary: getSummary(view),
  primary: isPaidWaiting(view.order) ? PASS_ACTION : null,
  actions: view.quick.filter((action) => action.key === "copy_link" && !action.disabled),
  menu: view.menu.filter((action) => ["link_client", "archive"].includes(action.key)),
});

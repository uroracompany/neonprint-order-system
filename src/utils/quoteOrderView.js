// One order as Caja shows it: words, tones and which buttons work. The components only draw this, and the page runs the
// action whose key they return.
import { ORDER_STATUS, isPaymentPartial, isPaymentProductionEligible, normalizeOrderStatus } from "./constants";
import {
  NOTHING_TO_DO,
  STAGE_NOTICES,
  STAGE_PLACES,
  getClosedReason,
  getLinkButton,
  getStoppedSummary,
  getWhatsAppAction,
  isExternalDesign,
  presentOrder,
} from "./orderPresentation";
import {
  canArchiveQuoteOrder,
  canAuthorizeProduction,
  canLinkClient,
  canReturnFromQuote,
  getPaymentMode,
  getQuoteFiles,
  isInQuote,
  isReturnedByQuote,
  isToAuthorize,
} from "./quoteOrderRules";
import { getOrderStepLabel } from "./orderStage";
import { getNow } from "./serverTime";

// Who prepares the files, and so who sends the order to Producción.
const getFilesOwner = (order) => (isExternalDesign(order) && !order.designer_id ? "quien la creó" : "Diseño");
const startSentence = (text) => text[0].toUpperCase() + text.slice(1);

// What the files still lack to go to Producción; empty when they are ready.
function getFilesProblem(order) {
  const { total, withoutArea, ready } = getQuoteFiles(order);
  if (ready) return "";
  const owner = startSentence(getFilesOwner(order));
  if (!total) return `${owner} debe subir los archivos`;
  return `${owner} debe elegir el área de ${withoutArea} ${withoutArea === 1 ? "archivo" : "archivos"}`;
}

export function getPaymentTitle(order, mode = getPaymentMode(order)) {
  if (mode === "correct") return "Corregir pago";
  return isPaymentPartial(order.payment_status) ? "Completar pago" : "Registrar pago";
}
const getPaymentAction = (mode, order) => mode && { key: "pay", label: getPaymentTitle(order, mode) };

const getQuoteClosedReason = (order) => getClosedReason(order, order.is_archived || order.is_archived_quote);

function getNotice(order, status, { returned }) {
  if (order.operational_status === "blocked") return "Esta orden está bloqueada";
  if (returned) return order.return_reason.trim();
  if (isToAuthorize(order)) {
    if (!isPaymentProductionEligible(order.payment_status)) return "Falta registrar el pago";
    return getFilesProblem(order) || "Todo listo para autorizar";
  }
  if (isInQuote(order)) {
    return order.production_authorized_at ? `Autorizada, ${getFilesOwner(order)} la envía a Producción` : getQuoteClosedReason(order) || "Esta orden está archivada";
  }
  if (getPaymentMode(order) === "complete") return "Falta cobrar el resto";
  return STAGE_NOTICES[status] || (status === ORDER_STATUS.IN_DESIGN ? "Todavía está en Diseño" : "Todavía se está preparando");
}

// The step that comes next. A grey button says why it waits.
function getPrimaryAction(order, { mode, returned }) {
  const isPaid = isPaymentProductionEligible(order.payment_status);
  if (mode === "complete" || (mode === "register" && !isPaid)) return getPaymentAction(mode, order);
  if (canAuthorizeProduction(order)) return { key: "authorize", label: "Autorizar Producción" };
  const blocked = (label, reason) => ({ key: null, label, disabled: true, reason });
  if (isToAuthorize(order)) return blocked("Autorizar Producción", getFilesProblem(order));
  const closed = getQuoteClosedReason(order);
  if (order.production_authorized_at) return blocked("Producción autorizada", closed || NOTHING_TO_DO);
  if (isPaid) return blocked("Pago registrado", closed || NOTHING_TO_DO);
  return blocked("Registrar pago", closed || (returned ? "Espera a que la devuelvan corregida" : "Se cobra cuando la orden llega a Caja"));
}

export function presentQuoteOrder(order, { actorId, now = getNow() } = {}) {
  const status = normalizeOrderStatus(order.status);
  const returned = isReturnedByQuote(order);
  const mode = getPaymentMode(order);
  const primary = getPrimaryAction(order, { mode, returned });
  const payment = getPaymentAction(mode, order);
  const whatsApp = getWhatsAppAction(order);

  return {
    ...presentOrder(order, { returned, now }),
    showPaymentOnCard: status !== ORDER_STATUS.CANCELLED,
    notice: getNotice(order, status, { returned }),
    primary,
    rowAction: primary.disabled ? null : primary,
    quick: [{ key: "view", label: "Ver orden", description: "Ver la orden", icon: "eye" }, getLinkButton(order)],
    menu: [
      { key: "view", label: "Ver detalle", icon: "eye" },
      ...(payment && primary.key !== "pay" ? [{ ...payment, icon: "cash" }] : []),
      ...(whatsApp ? [whatsApp] : []),
      ...(canLinkClient(order) ? [{ key: "link_client", label: "Elegir cliente registrado", icon: "user" }] : []),
      ...(canReturnFromQuote(order) ? [{ key: "return", label: `Devolver a ${getFilesOwner(order)}`, icon: "back" }] : []),
      ...(canArchiveQuoteOrder(order, actorId) ? [{ key: "archive", label: "Archivar orden", icon: "archive" }] : []),
    ],
  };
}

const PARTIAL_NOTE = "Con pago parcial se produce, pero no se entrega hasta cobrar el resto.";

// What the dark card says: { eyebrow, title, detail }.
function getSummary(view, { hasUnsaved }) {
  const { order } = view;
  const status = normalizeOrderStatus(order.status);
  const isPartial = isPaymentPartial(order.payment_status);
  const stopped = getStoppedSummary(view, { archived: order.is_archived || order.is_archived_quote });
  if (stopped) return stopped;
  if (view.returned) return { eyebrow: "La devolviste", title: `${STAGE_PLACES[status]}`, detail: order.return_reason.trim() };
  if (isToAuthorize(order)) {
    const eyebrow = "Para autorizar Producción";
    if (!isPaymentProductionEligible(order.payment_status)) return { eyebrow, title: "Falta el pago", detail: "" };
    const files = getFilesProblem(order);
    if (files) return { eyebrow, title: "Faltan los archivos", detail: `${files}.` };
    if (hasUnsaved) return { eyebrow, title: "Guarda el pago", detail: "" };
    return { eyebrow, title: "Todo está listo", detail: isPartial ? PARTIAL_NOTE : "" };
  }
  if (isInQuote(order)) {
    return { eyebrow: getOrderStepLabel(order), title: "Producción autorizada", detail: `${startSentence(getFilesOwner(order))} la envía a Producción.${isPartial ? ` ${PARTIAL_NOTE}` : ""}` };
  }
  return {
    eyebrow: getOrderStepLabel(order),
    title: STAGE_PLACES[status] || view.title,
    detail: getPaymentMode(order) === "complete" ? "Falta cobrar el resto. No se entrega hasta que esté pagada o a crédito." : "",
  };
}

/**
 * What the page of an order of Caja shows around its content: the dark card, its checks and the buttons.
 * - hasUnsaved: something was written in the payment and it is not saved.
 */
export function getQuotePage(view, { hasUnsaved = false } = {}) {
  const { order } = view;
  const isWaiting = isToAuthorize(order);
  const invoice = String(order.invoice_number || "").trim();
  const hasPayment = isPaymentProductionEligible(order.payment_status);
  let primary = null;
  if (isWaiting) {
    const reason = !hasPayment ? "Falta registrar el pago" : getFilesProblem(order) || (hasUnsaved ? "Guarda el pago primero" : "");
    primary = { key: "authorize", label: "Autorizar Producción", disabled: Boolean(reason), reason };
  }
  return {
    summary: getSummary(view, { hasUnsaved }),
    checks: isWaiting ? [
      { key: "invoice", label: "Factura", done: Boolean(invoice), state: invoice || "Falta" },
      { key: "payment", label: "Pago", done: hasPayment, state: hasPayment ? view.payment.label : "Falta" },
    ] : [],
    primary,
    actions: view.quick.filter((action) => action.key === "copy_link" && !action.disabled),
    menu: view.menu.filter((action) => ["link_client", "return", "archive"].includes(action.key)),
  };
}

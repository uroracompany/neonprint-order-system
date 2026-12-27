// One order as the Sales list shows it: words, tones and which buttons work. The components only draw this, and the
// page runs the action whose key they return.
import { ORDER_STATUS, normalizeOrderStatus } from "./constants.js";
import { INVOICE_STATUS, canWriteInvoice, getRulingInvoice, isInvoiceAuthorized } from "./invoiceRules.js";
import { getCollectingNotice, getInvoiceStep, getWritingNotice, getWritingTitle } from "./invoiceView.js";
import { getOrderFiles, getPreviewImage } from "./orderAssets.js";
import {
  NOTHING_TO_DO,
  STAGE_NOTICES,
  STAGE_PLACES,
  getClosedReason,
  getFirstName,
  getLinkButton,
  getPriorityAction,
  getQuoteNotice,
  getStoppedSummary,
  getWhatsAppAction,
  isExternalDesign,
  presentOrder,
} from "./orderPresentation.js";
import { getOrderStepLabel, getStoppedWork, isOrderReturned } from "./orderStage.js";
import {
  canCancelOrder,
  canSellerArchiveOrder,
  canSellerEditOrder,
  canSellerRouteExternalOrderToProduction,
  canSellerSendExternalOrderToQuote,
  canSellerSendInternalOrderToDesign,
} from "./sellerOrderRules.js";
import { getNow } from "./serverTime.js";

function getNotice(order, status, invoicing) {
  if (isOrderReturned(order)) return order.return_reason.trim();
  if (invoicing.canWrite) return getWritingNotice(invoicing.invoice);
  if (status === ORDER_STATUS.IN_DESIGN) {
    const designer = getFirstName(order.designer_profile?.name);
    return designer ? `${designer} la está diseñando` : "Diseño la está trabajando";
  }
  if (status === ORDER_STATUS.IN_QUOTE) return invoicing.ruling ? getCollectingNotice(invoicing.ruling) : getQuoteNotice(order);
  return getStoppedWork(order)?.notice || STAGE_NOTICES[status] || (isExternalDesign(order) ? "Falta enviarla a Caja" : "Falta enviarla a Diseño");
}

function getPrimaryAction(order, status, { returned, actor, invoicing }) {
  if (canSellerSendInternalOrderToDesign(order, actor)) {
    return { key: "send_to_designer", label: returned ? "Enviar otra vez" : "Enviar a Diseño" };
  }
  if (invoicing.canWrite) return getInvoiceStep(invoicing.invoice);
  if (canSellerSendExternalOrderToQuote(order, actor)) return { key: "send_to_quote", label: "Enviar a Caja" };
  if (canSellerRouteExternalOrderToProduction(order, actor)) return { key: "route_production", label: "Enviar a Producción" };

  const external = isExternalDesign(order);
  const waitingForQuote = external && status === ORDER_STATUS.IN_QUOTE;
  let reason = getClosedReason(order);
  if (!reason && status === ORDER_STATUS.PENDING) reason = "No tienes permiso para enviar esta orden";
  if (!reason && waitingForQuote && invoicing.ruling && !isInvoiceAuthorized(invoicing.ruling)) reason = "Caja todavía no cobra la factura";
  if (!reason && waitingForQuote && !order.production_authorized_at) reason = "Caja todavía no autoriza Producción";
  if (!reason) reason = external ? "Esta orden ya se envió a Caja" : "Esta orden ya se envió a Diseño";
  const label = waitingForQuote ? "Enviar a Producción" : external ? "Enviar a Caja" : "Enviar a Diseño";
  return { key: null, label, disabled: true, reason };
}

function getEditReason(order, status) {
  if (canSellerEditOrder(order)) return "";
  const closed = order.operational_status === "blocked" ? "" : getClosedReason(order);
  if (closed) return closed;
  if (status === ORDER_STATUS.IN_QUOTE) return "No se puede editar mientras está en Caja";
  return "Solo se edita antes de enviarla";
}

// `actor`: { actorId }. `invoice`: the one of the order, or null. `invoicesOn`: new orders go to Caja with one (ADR 0009).
export function presentSellerOrder(order, { actor = {}, now = getNow(), invoice = null, invoicesOn = false } = {}) {
  const status = normalizeOrderStatus(order.status);
  const returned = isOrderReturned(order);
  const canWrite = canWriteInvoice(order, invoice, { enabled: invoicesOn, actorId: actor.actorId });
  const invoicing = {
    canWrite,
    // The draft of another person is not ready to be seen.
    invoice: invoice && (canWrite || invoice.status !== INVOICE_STATUS.DRAFT) ? invoice : null,
    ruling: getRulingInvoice(invoice),
  };
  const primary = getPrimaryAction(order, status, { returned, actor, invoicing });
  const base = presentOrder(order, { returned, now });
  const editReason = getEditReason(order, status);
  const quick = [
    getLinkButton(order),
    { key: "edit", label: "Editar", description: "Editar", icon: "edit", disabled: Boolean(editReason), reason: editReason },
  ];
  const whatsApp = getWhatsAppAction(order);
  const priority = getPriorityAction(order);

  return {
    ...base,
    notice: getNotice(order, status, invoicing),
    invoicing,
    primary,
    // The list has no room for the whole reason of a return: its button opens the order.
    rowAction: returned ? { key: "view", label: "Ver qué falta" } : primary.disabled ? null : primary,
    quick,
    menu: [
      { key: "view", label: "Ver detalle", icon: "eye" },
      ...(whatsApp ? [whatsApp] : []),
      ...(priority ? [priority] : []),
      ...(canSellerArchiveOrder(order, actor) ? [{ key: "archive", label: "Archivar orden", icon: "archive" }] : []),
      ...(canCancelOrder(order, actor) ? [{ key: "cancel", label: "Cancelar orden", icon: "cancel", danger: true }] : []),
    ],
  };
}

const YOUR_TURN = "Te toca a ti";

// What the dark card of the open order says: { eyebrow, title, detail }.
function getSummary(view, { handoff, isAdmin }) {
  const { order, primary, invoicing } = view;
  const status = normalizeOrderStatus(order.status);
  const byDesign = !handoff && status === ORDER_STATUS.PENDING && !isExternalDesign(order);
  const stopped = getStoppedSummary(view, {
    returnedBy: handoff || view.returned
      ? { name: byDesign ? order.designer_profile?.name : handoff?.cashier_name, section: byDesign ? "Diseño" : "Caja" }
      : null,
    reason: handoff?.return_reason,
  });
  if (stopped) return invoicing.canWrite && invoicing.invoice?.status === INVOICE_STATUS.RETURNED ? { ...stopped, title: "Devolvió la factura" } : stopped;

  const place = (detail) => ({ eyebrow: getOrderStepLabel(order), title: STAGE_PLACES[status] || view.title, detail });
  if (status === ORDER_STATUS.PENDING) {
    if (primary.disabled) return place(primary.reason);
    if (!isExternalDesign(order)) return { eyebrow: YOUR_TURN, title: "Envíala a Diseño", detail: "Elige quién la va a diseñar." };
    if (!getOrderFiles(order).length || !getPreviewImage(order)) {
      return { ...place(`Falta el archivo de diseño o la imagen de la orden de trabajo. ${isAdmin ? "Agrégalos con el rol de Diseño." : "Pide a Administración que los agregue."}`), title: "Faltan adjuntos" };
    }
    if (invoicing.canWrite) return { eyebrow: YOUR_TURN, title: getWritingTitle(invoicing.invoice), detail: "Caja la cobra y así autoriza la orden." };
    return { eyebrow: YOUR_TURN, title: "Envíala a Caja", detail: "Revisa los archivos antes de enviarla." };
  }
  if (primary.key === "route_production") return { eyebrow: view.notice, title: "Envíala a Producción", detail: "Cada área recibe sus archivos." };
  if ([ORDER_STATUS.IN_DESIGN, ORDER_STATUS.IN_QUOTE].includes(status)) return place(`${view.notice}.`);
  const work = getStoppedWork(order);
  if (work) return { ...place(work.reason), title: work.title };
  return place(status === ORDER_STATUS.IN_DELIVERED ? "" : NOTHING_TO_DO);
}

// What the page of an order of Sales shows around its content: the dark card and the buttons. `handoff` is Caja's open
// return, if there is one.
export function getSellerPage(view, { handoff = null, isAdmin = false } = {}) {
  let primary = view.primary.disabled ? null : view.primary;
  if (handoff && !view.invoicing.canWrite) primary = { key: "return_to_cashier", label: "Regresar a Caja" };
  return {
    primary,
    summary: getSummary(view, { handoff, isAdmin }),
    actions: view.quick.filter((action) => !action.disabled),
    // The client's card has WhatsApp.
    menu: view.menu.filter((action) => !["view", "whatsapp"].includes(action.key)),
  };
}

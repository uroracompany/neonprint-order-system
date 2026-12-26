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
  getQuoteNotice,
  getStoppedSummary,
  getWhatsAppAction,
  isExternalDesign,
  presentOrder,
} from "./orderPresentation.js";
import { getOrderStepLabel, isOrderReturned } from "./orderStage.js";
import {
  canCancelOrder,
  canSellerArchiveOrder,
  canSellerEditOrder,
  canSellerRouteExternalOrderToProduction,
  canSellerSendExternalOrderToQuote,
  canSellerSendInternalOrderToDesign,
} from "./sellerOrderRules.js";
import { getNow } from "./serverTime.js";

// Semi-Administrador: the server says what each order allows. The step forward is the main button, the rest go in the menu.
const FORWARD_ACTIONS = new Set(["send_to_designer", "send_to_quote", "send_design_to_quote", "route_production"]);
const RETURN_ACTIONS = new Set(["return_design_to_sales", "return_quote_to_previous_stage"]);

function getNotice(order, status, isSemiAdmin, invoicing) {
  if (isOrderReturned(order)) return order.return_reason.trim();
  if (invoicing.canWrite) return getWritingNotice(invoicing.invoice);
  if (status === ORDER_STATUS.IN_DESIGN) {
    const designer = getFirstName(order.designer_profile?.name);
    return designer ? `${designer} la está diseñando` : "Diseño la está trabajando";
  }
  if (status === ORDER_STATUS.IN_QUOTE) return invoicing.ruling ? getCollectingNotice(invoicing.ruling) : getQuoteNotice(order);
  if (status === ORDER_STATUS.IN_COMPLETED && isSemiAdmin) return "Falta entregarla al cliente";
  return STAGE_NOTICES[status] || (isExternalDesign(order) ? "Falta enviarla a Caja" : "Falta enviarla a Diseño");
}

function getPrimaryAction(order, status, { returned, forward, isSemiAdmin, actor, invoicing }) {
  if (forward) {
    const again = returned && forward.key === "send_to_designer";
    return { key: forward.key, label: again ? "Enviar otra vez" : forward.title, operational: forward };
  }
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
  if (!reason && isSemiAdmin) reason = "No tienes un paso pendiente en esta orden";
  if (!reason) reason = external ? "Esta orden ya se envió a Caja" : "Esta orden ya se envió a Diseño";
  const label = waitingForQuote ? "Enviar a Producción" : external ? "Enviar a Caja" : "Enviar a Diseño";
  return { key: null, label, disabled: true, reason };
}

function getEditReason(order, status, actor) {
  if (canSellerEditOrder(order, actor.isSemiAdmin)) return "";
  const closed = order.operational_status === "blocked" ? "" : getClosedReason(order);
  if (closed) return closed;
  if (status === ORDER_STATUS.IN_QUOTE) return "No se puede editar mientras está en Caja";
  return "Solo se edita antes de enviarla";
}

// `actor`: { actorId, isSemiAdmin }. `operationalActions`: what the server allows a Semi-Administrador on this order.
// `invoice`: the one of the order, or null. `invoicesOn`: new orders go to Caja with one (ADR 0009); a Semi-Administrador only
// reads them and sends the orders as always.
export function presentSellerOrder(order, { actor = {}, operationalActions = [], now = getNow(), invoice = null, invoicesOn = false } = {}) {
  const status = normalizeOrderStatus(order.status);
  const returned = isOrderReturned(order);
  const forward = operationalActions.find((action) => FORWARD_ACTIONS.has(action.key));
  const canWrite = !actor.isSemiAdmin && canWriteInvoice(order, invoice, { enabled: invoicesOn, actorId: actor.actorId });
  const invoicing = {
    canWrite,
    // The draft of another person is not ready to be seen.
    invoice: invoice && (canWrite || invoice.status !== INVOICE_STATUS.DRAFT) ? invoice : null,
    ruling: getRulingInvoice(invoice),
  };
  const primary = getPrimaryAction(order, status, { returned, forward, isSemiAdmin: actor.isSemiAdmin, actor, invoicing });
  const base = presentOrder(order, { returned, now });
  const editReason = getEditReason(order, status, actor);
  const quick = [
    getLinkButton(order),
    { key: "edit", label: "Editar", description: "Editar", icon: "edit", disabled: Boolean(editReason), reason: editReason },
  ];
  const whatsApp = getWhatsAppAction(order);

  return {
    ...base,
    title: actor.isSemiAdmin && status === ORDER_STATUS.IN_COMPLETED ? "Lista para entregar" : base.title,
    notice: getNotice(order, status, actor.isSemiAdmin, invoicing),
    invoicing,
    primary,
    // The list has no room for the whole reason of a return: its button opens the order.
    rowAction: returned ? { key: "view", label: "Ver qué falta" } : primary.disabled ? null : primary,
    quick,
    menu: [
      { key: "view", label: "Ver detalle", icon: "eye" },
      ...(whatsApp ? [whatsApp] : []),
      ...operationalActions
        .filter((action) => RETURN_ACTIONS.has(action.key))
        .map((action) => ({ key: action.key, label: action.title, icon: "back", operational: action })),
      ...(canSellerArchiveOrder(order, actor) ? [{ key: "archive", label: "Archivar orden", icon: "archive" }] : []),
      ...(canCancelOrder(order, actor) ? [{ key: "cancel", label: "Cancelar orden", icon: "cancel", danger: true }] : []),
    ],
  };
}

const YOUR_TURN = "Te toca a ti";

// What the dark card of the open order says: { eyebrow, title, detail }.
function getSummary(view, { handoff, isSemiAdmin }) {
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
  const wait = isSemiAdmin ? "Lo que puedes hacer está en Gestión." : NOTHING_TO_DO;
  if (status === ORDER_STATUS.PENDING) {
    if (primary.disabled) return place(primary.reason);
    if (!isExternalDesign(order)) return { eyebrow: YOUR_TURN, title: "Envíala a Diseño", detail: "Elige quién la va a diseñar." };
    if (!getOrderFiles(order).length || !getPreviewImage(order)) {
      const missing = isSemiAdmin ? "Agrégalos en Gestión." : "Pide a Administración que los agregue.";
      return { ...place(`Falta el archivo de diseño o la imagen de la orden de trabajo. ${missing}`), title: "Faltan adjuntos" };
    }
    if (invoicing.canWrite) return { eyebrow: YOUR_TURN, title: getWritingTitle(invoicing.invoice), detail: "Caja la cobra y así autoriza la orden." };
    return { eyebrow: YOUR_TURN, title: "Envíala a Caja", detail: "Revisa los archivos antes de enviarla." };
  }
  if (primary.key === "route_production") return { eyebrow: view.notice, title: "Envíala a Producción", detail: "Cada área recibe sus archivos." };
  if (primary.key === "send_design_to_quote") return place("Cuando esté lista, envíala a Caja.");
  if (status === ORDER_STATUS.IN_DESIGN) return place(isSemiAdmin ? wait : `${view.notice}.`);
  if (status === ORDER_STATUS.IN_QUOTE) return place(isSemiAdmin ? wait : `${view.notice}.`);
  if (status === ORDER_STATUS.IN_DELIVERED) return place("");
  return place(status === ORDER_STATUS.IN_COMPLETED ? wait : NOTHING_TO_DO);
}

// What the page of an order of Sales shows around its content: the dark card and the buttons. `handoff` is Caja's open
// return, if there is one.
export function getSellerPage(view, { handoff = null, isSemiAdmin = false } = {}) {
  let primary = view.primary.disabled ? null : view.primary;
  if (handoff && !view.invoicing.canWrite) primary = { key: "return_to_cashier", label: "Regresar a Caja" };
  return {
    primary,
    summary: getSummary(view, { handoff, isSemiAdmin }),
    actions: view.quick.filter((action) => !action.disabled),
    // The client's card has WhatsApp.
    menu: view.menu.filter((action) => !["view", "whatsapp"].includes(action.key)),
  };
}

// One order as the Sales list shows it: words, tones and which buttons work. The components only draw this, and the
// page runs the action whose key they return.
import { ORDER_STATUS, isPaymentCredit, isPaymentPaid, isPaymentPartial, normalizeOrderStatus } from "./constants.js";
import { buildClientWhatsAppUrl } from "./clientWhatsApp.js";
import { getOrderFiles, getPreviewImage } from "./orderAssets.js";
import { getOrderCode, getOrderCreatedLabel, getOrderDelivery, getOrderStage, isOrderReturned } from "./orderStage.js";
import {
  canCancelOrder,
  canSellerArchiveOrder,
  canSellerEditOrder,
  canSellerRouteExternalOrderToProduction,
  canSellerSendExternalOrderToQuote,
  canSellerSendInternalOrderToDesign,
} from "./sellerOrderRules.js";

const NOTICES = {
  [ORDER_STATUS.IN_PRODUCTION]: "Se está produciendo",
  [ORDER_STATUS.IN_TERMINATION]: "En los últimos detalles",
  [ORDER_STATUS.IN_COMPLETED]: "Lista para entregar",
  [ORDER_STATUS.IN_DELIVERED]: "Entregada al cliente",
  [ORDER_STATUS.CANCELLED]: "Esta orden se canceló",
};

// Semi-Administrador: the server says what each order allows. The step forward is the main button, the rest go in the menu.
const FORWARD_ACTIONS = new Set(["send_to_designer", "send_to_quote", "send_design_to_quote", "route_production"]);
const RETURN_ACTIONS = new Set(["return_design_to_sales", "return_quote_to_previous_stage"]);

const isExternalDesign = (order) => order.order_design_type === "EXTERNAL_DESING";

export const getFirstName = (name) => String(name || "").trim().split(/\s+/)[0];

function getNotice(order, status, isSemiAdmin) {
  if (isOrderReturned(order)) return order.return_reason.trim();
  if (status === ORDER_STATUS.IN_DESIGN) {
    const designer = getFirstName(order.designer_profile?.name);
    return designer ? `${designer} la está diseñando` : "Diseño la está trabajando";
  }
  if (status === ORDER_STATUS.IN_QUOTE) {
    return order.production_authorized_at ? "Caja ya autorizó Producción" : "Caja registra el pago";
  }
  if (status === ORDER_STATUS.IN_COMPLETED && isSemiAdmin) return "Falta entregarla al cliente";
  return NOTICES[status] || (isExternalDesign(order) ? "Falta enviarla a Caja" : "Falta enviarla a Diseño");
}

function getPayment(paymentStatus) {
  if (isPaymentPaid(paymentStatus)) return { tone: "paid", label: "Pagado", longLabel: "Pagado" };
  if (isPaymentPartial(paymentStatus)) return { tone: "partial", label: "Parcial", longLabel: "Pago parcial" };
  if (isPaymentCredit(paymentStatus)) return { tone: "credit", label: "Crédito", longLabel: "Crédito" };
  return { tone: "pending", label: "Pendiente", longLabel: "Pago pendiente" };
}

function getClosedReason(order, status) {
  if (status === ORDER_STATUS.CANCELLED) return "Esta orden está cancelada";
  if (status === ORDER_STATUS.IN_DELIVERED) return "Esta orden ya se entregó";
  if (order.is_archived) return "Esta orden está archivada";
  if (order.operational_status === "blocked") return "Esta orden está bloqueada";
  return "";
}

function getPrimaryAction(order, status, { returned, forward, isSemiAdmin, actor }) {
  if (forward) {
    const again = returned && forward.key === "send_to_designer";
    return { key: forward.key, label: again ? "Enviar otra vez" : forward.title, operational: forward };
  }
  if (canSellerSendInternalOrderToDesign(order, actor)) {
    return { key: "send_to_designer", label: returned ? "Enviar otra vez" : "Enviar a Diseño" };
  }
  if (canSellerSendExternalOrderToQuote(order, actor)) return { key: "send_to_quote", label: "Enviar a Caja" };
  if (canSellerRouteExternalOrderToProduction(order, actor)) return { key: "route_production", label: "Enviar a Producción" };

  const external = isExternalDesign(order);
  const waitingForQuote = external && status === ORDER_STATUS.IN_QUOTE;
  let reason = getClosedReason(order, status);
  if (!reason && status === ORDER_STATUS.PENDING) reason = "No tienes permiso para enviar esta orden";
  if (!reason && waitingForQuote && !order.production_authorized_at) reason = "Caja todavía no autoriza Producción";
  if (!reason && isSemiAdmin) reason = "No tienes un paso pendiente en esta orden";
  if (!reason) reason = external ? "Esta orden ya se envió a Caja" : "Esta orden ya se envió a Diseño";
  const label = waitingForQuote ? "Enviar a Producción" : external ? "Enviar a Caja" : "Enviar a Diseño";
  return { key: null, label, disabled: true, reason };
}

function getEditReason(order, status, actor) {
  if (canSellerEditOrder(order, actor.isSemiAdmin)) return "";
  const closed = order.operational_status === "blocked" ? "" : getClosedReason(order, status);
  if (closed) return closed;
  if (status === ORDER_STATUS.IN_QUOTE) return "No se puede editar mientras está en Caja";
  return "Solo se edita antes de enviarla";
}

// `actor`: { actorId, isSemiAdmin }. `operationalActions`: what the server allows a Semi-Administrador on this order.
export function presentSellerOrder(order, { actor = {}, operationalActions = [], now = new Date() } = {}) {
  const status = normalizeOrderStatus(order.status);
  const { stage, title } = getOrderStage(status);
  const returned = isOrderReturned(order);
  const forward = operationalActions.find((action) => FORWARD_ACTIONS.has(action.key));
  const primary = getPrimaryAction(order, status, { returned, forward, isSemiAdmin: actor.isSemiAdmin, actor });
  const payment = getPayment(order.payment_status);
  const isClosed = status === ORDER_STATUS.IN_DELIVERED || status === ORDER_STATUS.CANCELLED;
  const linkReason = isClosed
    ? getClosedReason(order, status)
    : order.tracking_token ? "" : "El enlace todavía no está disponible";
  const editReason = getEditReason(order, status, actor);
  const quick = [
    { key: "copy_link", label: "Enlace", description: "Copiar enlace de seguimiento", icon: "link", disabled: Boolean(linkReason), reason: linkReason },
    { key: "edit", label: "Editar", description: "Editar", icon: "edit", disabled: Boolean(editReason), reason: editReason },
  ];
  const whatsAppUrl = buildClientWhatsAppUrl(order.client_contact);

  return {
    id: order.id,
    order,
    code: getOrderCode(order),
    client: order.client_name || "Sin cliente",
    createdLabel: getOrderCreatedLabel(order, now),
    urgent: String(order.order_type || "").toLowerCase().includes("911"),
    stage,
    title: returned
      ? "Devuelta"
      : actor.isSemiAdmin && status === ORDER_STATUS.IN_COMPLETED ? "Lista para entregar" : title,
    returned,
    tone: returned ? "returned" : stage,
    notice: getNotice(order, status, actor.isSemiAdmin),
    delivery: getOrderDelivery(order, now),
    payment,
    // Before Caja there is nothing to collect yet, so the card only mentions a payment that already exists.
    showPaymentOnCard: !["sales", "design", "cancelled"].includes(stage) || payment.tone !== "pending",
    primary,
    // The list has no room for the whole reason of a return: its button opens the order.
    rowAction: returned ? { key: "view", label: "Ver qué falta" } : primary.disabled ? null : primary,
    quick,
    menu: [
      { key: "view", label: "Ver detalle", icon: "eye" },
      ...(whatsAppUrl ? [{ key: "whatsapp", label: "Escribir por WhatsApp", icon: "whatsapp", href: whatsAppUrl }] : []),
      ...operationalActions
        .filter((action) => RETURN_ACTIONS.has(action.key))
        .map((action) => ({ key: action.key, label: action.title, icon: "back", operational: action })),
      ...(canSellerArchiveOrder(order, actor) ? [{ key: "archive", label: "Archivar orden", icon: "archive" }] : []),
      ...(canCancelOrder(order, actor) ? [{ key: "cancel", label: "Cancelar orden", icon: "cancel", danger: true }] : []),
    ],
  };
}

const NOTHING_TO_DO = "No tienes que hacer nada por ahora.";

// What the open order needs now: a short title and what to do about it. `asks`: it calls for the main button, so the
// notice shows it too. `handoff` is Caja's open return, if there is one.
export function getSellerNextStep(view, { handoff = null, isSemiAdmin = false } = {}) {
  const { order, primary } = view;
  const status = normalizeOrderStatus(order.status);
  const wait = isSemiAdmin ? "Lo que puedes hacer está en Gestión." : NOTHING_TO_DO;
  if (order.operational_status === "blocked") {
    return { tone: "returned", title: "Orden bloqueada", detail: "Consulta con Administración antes de continuar." };
  }
  if (order.is_archived) return { tone: "cancelled", title: "Orden archivada", detail: view.notice };
  if (handoff) {
    return { tone: "returned", title: `${getFirstName(handoff.cashier_name) || "Caja"} la devolvió`, detail: handoff.return_reason, asks: true };
  }
  if (view.returned) {
    const byDesign = status === ORDER_STATUS.PENDING && !isExternalDesign(order);
    const who = byDesign ? getFirstName(order.designer_profile?.name) || "Diseño" : "Caja";
    return { tone: "returned", title: `${who} la devolvió`, detail: view.notice, asks: true };
  }
  const next = (detail) => ({ tone: view.tone, title: view.notice, detail });
  const ask = (detail) => ({ ...next(detail), asks: true });
  if (status === ORDER_STATUS.PENDING) {
    if (primary.disabled) return next(primary.reason);
    if (!isExternalDesign(order)) return ask("Elige quién la va a diseñar.");
    if (!getOrderFiles(order).length || !getPreviewImage(order)) {
      const missing = isSemiAdmin ? "Agrégalos en Gestión." : "Pide a Administración que los agregue.";
      return { ...next(`Falta el archivo de diseño o la imagen de la orden de trabajo. ${missing}`), title: "Faltan adjuntos" };
    }
    return ask("Revisa los archivos antes de enviarla.");
  }
  if (primary.key === "route_production") return ask("Ya puedes repartir el trabajo.");
  if (primary.key === "send_design_to_quote") return ask("Cuando esté lista, envíala a Caja.");
  if (status === ORDER_STATUS.IN_DESIGN) return next(isSemiAdmin ? wait : "Cuando termine, pasa a Caja.");
  if (status === ORDER_STATUS.IN_QUOTE) return next(wait);
  if (status === ORDER_STATUS.IN_DELIVERED) return next("No queda nada pendiente.");
  if (status === ORDER_STATUS.CANCELLED) return next(String(order.cancellation_reason || "").trim());
  return next(status === ORDER_STATUS.IN_COMPLETED ? wait : NOTHING_TO_DO);
}

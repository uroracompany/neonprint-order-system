// One order as the Sales list shows it: words, tones and which buttons work. The components only draw this, and the
// page runs the action whose key they return.
import { ORDER_STATUS, normalizeOrderStatus } from "./constants.js";
import { getOrderFiles, getPreviewImage } from "./orderAssets.js";
import {
  NOTHING_TO_DO,
  STAGE_NOTICES,
  getClosedReason,
  getFirstName,
  getLinkButton,
  getQuoteNotice,
  getWhatsAppAction,
  isExternalDesign,
  presentOrder,
} from "./orderPresentation.js";
import { isOrderReturned } from "./orderStage.js";
import {
  canCancelOrder,
  canSellerArchiveOrder,
  canSellerEditOrder,
  canSellerRouteExternalOrderToProduction,
  canSellerSendExternalOrderToQuote,
  canSellerSendInternalOrderToDesign,
} from "./sellerOrderRules.js";

// Semi-Administrador: the server says what each order allows. The step forward is the main button, the rest go in the menu.
const FORWARD_ACTIONS = new Set(["send_to_designer", "send_to_quote", "send_design_to_quote", "route_production"]);
const RETURN_ACTIONS = new Set(["return_design_to_sales", "return_quote_to_previous_stage"]);

function getNotice(order, status, isSemiAdmin) {
  if (isOrderReturned(order)) return order.return_reason.trim();
  if (status === ORDER_STATUS.IN_DESIGN) {
    const designer = getFirstName(order.designer_profile?.name);
    return designer ? `${designer} la está diseñando` : "Diseño la está trabajando";
  }
  if (status === ORDER_STATUS.IN_QUOTE) return getQuoteNotice(order);
  if (status === ORDER_STATUS.IN_COMPLETED && isSemiAdmin) return "Falta entregarla al cliente";
  return STAGE_NOTICES[status] || (isExternalDesign(order) ? "Falta enviarla a Caja" : "Falta enviarla a Diseño");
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
  let reason = getClosedReason(order);
  if (!reason && status === ORDER_STATUS.PENDING) reason = "No tienes permiso para enviar esta orden";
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
export function presentSellerOrder(order, { actor = {}, operationalActions = [], now = new Date() } = {}) {
  const status = normalizeOrderStatus(order.status);
  const returned = isOrderReturned(order);
  const forward = operationalActions.find((action) => FORWARD_ACTIONS.has(action.key));
  const primary = getPrimaryAction(order, status, { returned, forward, isSemiAdmin: actor.isSemiAdmin, actor });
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
    notice: getNotice(order, status, actor.isSemiAdmin),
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

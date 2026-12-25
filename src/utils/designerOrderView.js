// One order as the Diseño list shows it: words, tones and which buttons work. The components only draw this, and the
// page runs the action whose key they return.
import { canArchiveOrder } from "./archive";
import { ARCHIVE_MODULES, ORDER_STATUS, isPaymentProductionEligible, normalizeOrderStatus } from "./constants";
import { canEditDesignerFullOrder } from "./designerFullOrderEdit";
import { isReturnedDesignerOrder } from "./designerOrderEdits";
import {
  canDesignerReturnToSales,
  canDesignerRouteToProduction,
  canDesignerSendToQuote,
  getDesignerGaps,
} from "./designerOrderRules";
import {
  STAGE_NOTICES,
  getClosedReason,
  getFirstName,
  getLinkButton,
  getLinkReason,
  getQuoteNotice,
  getWhatsAppAction,
  presentOrder,
} from "./orderPresentation";
import { getOrderSteps } from "./orderStage";

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;
const listFormat = new Intl.ListFormat("es", { type: "conjunction" });

const getDesignerClosedReason = (order) => getClosedReason(order, order.is_archived || order.is_archived_designer);

// "Falta el voucher y preparar 1 archivo", or empty when nothing is missing.
function describeDesignerGaps({ description, voucher, files }) {
  const missing = [];
  if (description) missing.push("la descripción");
  if (voucher) missing.push("el voucher");
  if (files.unregistered) missing.push(`subir otra vez ${plural(files.unregistered, "archivo", "archivos")}`);
  else if (!files.total) missing.push("los archivos");
  if (files.ready < files.total) missing.push(`preparar ${plural(files.total - files.ready, "archivo", "archivos")}`);
  return missing.length ? `Falta ${listFormat.format(missing)}` : "";
}

function getFilesPill({ total, ready }) {
  if (!total) return { tone: "cancelled", label: "Sin archivos" };
  if (ready < total) return { tone: "sales", label: `${ready} de ${total} listos` };
  return { tone: "delivery", label: plural(total, "archivo", "archivos") };
}

// "1 de 2 listos", beside the title of the files of the open order.
export function describeFilesReady({ total, ready }) {
  if (!total) return "";
  return ready < total ? `${ready} de ${total} listos` : plural(total, "listo", "listos");
}

function getNotice(order, status, { returned, gapsText }) {
  if (returned) return order.return_reason.trim();
  if (status === ORDER_STATUS.IN_DESIGN) return gapsText || "Lista para enviar a Caja";
  if (status === ORDER_STATUS.IN_QUOTE) return getQuoteNotice(order);
  return STAGE_NOTICES[status] || "Ventas la está preparando";
}

function getProductionReason(order, status, actorId) {
  const closed = getDesignerClosedReason(order);
  if (closed) return closed;
  if (status !== ORDER_STATUS.IN_QUOTE) return "Esta orden ya se envió a Producción";
  if (order.order_design_type === "EXTERNAL_DESING" && order.created_by !== actorId) return "Ventas envía esta orden a Producción";
  if (!isPaymentProductionEligible(order.payment_status)) return "Caja todavía no registra el pago";
  if (!(order.production_authorized_at && order.production_authorized_by)) return "Caja todavía no autoriza Producción";
  return "Falta elegir el área de un archivo";
}

function getPrimaryAction(order, status, { returned, gapsText, actorId }) {
  if (status === ORDER_STATUS.IN_DESIGN) {
    const closed = getDesignerClosedReason(order);
    if (closed) return { key: null, label: "Enviar a Caja", disabled: true, reason: closed };
    if (returned) return { key: "view", label: "Corregir orden" };
    if (gapsText) return { key: "view", label: "Completar orden" };
    if (canDesignerSendToQuote(order, actorId)) return { key: "send_to_quote", label: "Enviar a Caja" };
    return { key: null, label: "Enviar a Caja", disabled: true, reason: "Revisa los archivos: ninguno sirve para este tipo de diseño" };
  }
  if (canDesignerRouteToProduction(order, actorId)) return { key: "route_production", label: "Enviar a Producción" };
  return { key: null, label: "Enviar a Producción", disabled: true, reason: getProductionReason(order, status, actorId) };
}

function getEditReason(order, status, actorId) {
  if (canEditDesignerFullOrder(order, actorId)) return "";
  const closed = getDesignerClosedReason(order);
  if (closed) return closed;
  return status === ORDER_STATUS.IN_QUOTE ? "No se puede editar mientras está en Caja" : "Solo se edita mientras está en Diseño";
}

export function presentDesignerOrder(order, { actorId, now = new Date() } = {}) {
  const status = normalizeOrderStatus(order.status);
  const returned = isReturnedDesignerOrder(order);
  const gaps = getDesignerGaps(order);
  const gapsText = describeDesignerGaps(gaps);
  const primary = getPrimaryAction(order, status, { returned, gapsText, actorId });
  const editReason = getEditReason(order, status, actorId);
  const whatsApp = getWhatsAppAction(order);

  return {
    ...presentOrder(order, { returned, now }),
    notice: getNotice(order, status, { returned, gapsText }),
    gaps,
    files: getFilesPill(gaps.files),
    primary,
    rowAction: primary.disabled ? null : primary,
    quick: [
      { key: "files", label: "Archivos", description: "Abrir los archivos", icon: "file" },
      { key: "edit", label: "Editar", description: "Editar", icon: "edit", disabled: Boolean(editReason), reason: editReason },
    ],
    menu: [
      { key: "view", label: "Ver detalle", icon: "eye" },
      ...(getLinkReason(order) ? [] : [{ key: "copy_link", label: "Copiar enlace", icon: "link" }]),
      ...(whatsApp ? [whatsApp] : []),
      ...(canDesignerReturnToSales(order, actorId) ? [{ key: "return_to_sales", label: "Devolver a Ventas", icon: "back" }] : []),
      ...(canArchiveOrder(order, ARCHIVE_MODULES.DESIGNER, actorId) ? [{ key: "archive", label: "Archivar orden", icon: "archive" }] : []),
    ],
  };
}

// What Caja needs, one by one: each check leads to its part of the open order.
function getDesignerChecks({ description, voucher, files }) {
  const { ready, total } = files;
  const check = (key, label, done, missing = "Falta") => ({ key, label, done, state: done ? "Listo" : missing });
  return [
    check("description", "Descripción", !description),
    check("voucher", "Voucher", !voucher),
    check("files", "Archivos", total > 0 && ready === total && !files.unregistered, total ? `${ready} de ${total}` : "Faltan"),
  ];
}

const PENDING_REASONS = {
  description: "Falta la descripción",
  voucher: "Falta el voucher",
  files: "Falta preparar los archivos",
};

// The button of the open order; null when there is nothing for Diseño to do with it.
function getPagePrimary(view, { actorId, handoff, checks }) {
  const { order, primary } = view;
  const status = normalizeOrderStatus(order.status);
  if (status === ORDER_STATUS.IN_QUOTE && !primary.disabled) return primary;
  if (status !== ORDER_STATUS.IN_DESIGN) return null;
  const action = handoff ? { key: "return_to_cashier", label: "Regresar a Caja" } : { key: "send_to_quote", label: "Enviar a Caja" };
  const blocked = (reason) => ({ ...action, disabled: true, reason });
  const closed = getDesignerClosedReason(order);
  if (closed) return blocked(closed);
  const pending = checks.filter((check) => !check.done).map((check) => check.key);
  if (pending.length) return blocked(PENDING_REASONS[pending[0]]);
  if (!canDesignerSendToQuote(order, actorId)) return blocked("Revisa los archivos: ninguno sirve para este tipo de diseño");
  return action;
}

const DONE = "Tu parte ya está hecha.";
// Where the order is once it left Diseño.
const PLACES = {
  [ORDER_STATUS.IN_QUOTE]: { title: "Está en Caja", detail: `${DONE} Te avisamos si la devuelven.` },
  [ORDER_STATUS.IN_PRODUCTION]: { title: "Está en Producción", detail: DONE },
  [ORDER_STATUS.IN_TERMINATION]: { title: "Está en Terminación", detail: DONE },
  [ORDER_STATUS.IN_COMPLETED]: { title: "Lista para entregar", detail: DONE },
  [ORDER_STATUS.IN_DELIVERED]: { title: "Entregada al cliente", detail: "" },
};

function getStepLabel(order) {
  const { steps, current } = getOrderSteps(order);
  return current < 0 ? "" : `Etapa ${current + 1} de ${steps.length}`;
}

// What the first card on the right says: { eyebrow, title, detail }.
function getSummary(view, { handoff, checks, primary }) {
  const { order } = view;
  const status = normalizeOrderStatus(order.status);
  const eyebrow = getStepLabel(order);
  if (order.operational_status === "blocked") {
    return { eyebrow, title: "Orden bloqueada", detail: "Consulta con Administración antes de continuar." };
  }
  if (order.is_archived || order.is_archived_designer) return { eyebrow, title: "Orden archivada", detail: view.notice };
  if (handoff || view.returned) {
    const who = getFirstName(handoff?.cashier_name);
    return {
      eyebrow: who && who !== "Caja" ? `${who}, de Caja` : "Caja",
      title: "Devolvió la orden",
      detail: handoff?.return_reason || view.notice,
    };
  }
  if (checks.length) {
    const pending = checks.filter((check) => !check.done).length;
    if (pending) return { eyebrow: "Para enviarla a Caja", title: pending === 1 ? "Falta 1 cosa" : `Faltan ${pending} cosas`, detail: "" };
    return { eyebrow: "Para enviarla a Caja", title: "Todo está listo", detail: primary.reason || "" };
  }
  if (status === ORDER_STATUS.IN_QUOTE && primary) {
    return { eyebrow: view.notice, title: "Envíala a Producción", detail: "Cada área recibe sus archivos." };
  }
  if (status === ORDER_STATUS.CANCELLED) return { eyebrow, title: "Orden cancelada", detail: String(order.cancellation_reason || "").trim() };
  return { eyebrow, title: view.title, detail: view.notice, ...PLACES[status] };
}

/**
 * What the page of an order of Diseño shows around its content: the first card on the right, its checks and the buttons.
 * - handoff: Caja's open return, if there is one.
 * - gaps: the ones of the view, or the ones the page knows better while things are being prepared.
 */
export function getDesignerPage(view, { actorId, handoff = null, gaps = view.gaps }) {
  const { order } = view;
  const checks = canEditDesignerFullOrder(order, actorId) ? getDesignerChecks(gaps) : [];
  const primary = getPagePrimary(view, { actorId, handoff, checks });
  const isReturned = Boolean(handoff) || view.returned;
  return {
    // A returned order says why first; the list comes back only if something is missing.
    checks: isReturned && checks.every((check) => check.done) ? [] : checks,
    primary,
    summary: getSummary(view, { handoff, checks, primary }),
    actions: [getLinkButton(order), view.quick.find((action) => action.key === "edit")].filter((action) => !action.disabled),
    menu: view.menu.filter((action) => ["return_to_sales", "archive"].includes(action.key)),
  };
}

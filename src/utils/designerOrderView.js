// One order as the Diseño list shows it: words, tones and which buttons work. The components only draw this, and the
// page runs the action whose key they return.
import { canArchiveOrder } from "./archive";
import { ARCHIVE_MODULES, ORDER_STATUS, isPaymentProductionEligible, normalizeOrderStatus } from "./constants";
import { canEditDesignerFullOrder } from "./designerFullOrderEdit";
import { getDesignerReturnReason } from "./designerOrderEdits";
import {
  canDesignerCancel,
  canDesignerPass,
  canDesignerReturnToSales,
  canDesignerRouteToProduction,
  canDesignerSendToQuote,
  getDesignerGaps,
} from "./designerOrderRules";
import {
  INVOICE_STATUS,
  canCompleteInvoicedOrder,
  canWriteInvoice,
  getRulingInvoice,
  isInReview,
  isInvoiceAuthorized,
} from "./invoiceRules";
import { FILE_UPLOAD, getMissingExpressFiles } from "./expressRules";
import { describeHandover, getDeliverAction, getDeliverProblem, getDeliverSummary, getHandoverFacts } from "./handover";
import { getCollectingNotice, getInvoiceStatus, getInvoiceStep, getWritingNotice, getWritingTitle } from "./invoiceView";
import {
  STAGE_NOTICES,
  STAGE_PLACES,
  getClosedReason,
  getLinkButton,
  getLinkReason,
  getPriorityAction,
  getQuoteNotice,
  getStoppedSummary,
  getWhatsAppAction,
  presentOrder,
} from "./orderPresentation";
import { getOrderStepLabel, getReturnedFiles, getStoppedWork } from "./orderStage";
import { getNow } from "./serverTime";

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

// An express order in Caja: the rest that it needs was asked for in its window.
function getExpressNotice({ ruling, lacksFile, fileUpload }) {
  if (fileUpload === FILE_UPLOAD.UPLOADING) return "Subiendo su archivo…";
  if (lacksFile && fileUpload === FILE_UPLOAD.SAVED) return "Su archivo quedó guardado";
  if (lacksFile && fileUpload === FILE_UPLOAD.FAILED) return `${isInvoiceAuthorized(ruling) ? "Ya pagó, pero su" : "Su"} archivo no se pudo subir. Súbelo otra vez`;
  if (isInvoiceAuthorized(ruling)) return lacksFile ? "Ya pagó. Sube el archivo y pasa a Producción" : "Ya pagó. Envíala a Producción";
  if (isInReview(ruling)) return lacksFile ? "En revisión. Falta el archivo" : getCollectingNotice(ruling);
  return lacksFile ? "En Caja. Falta el archivo" : "Espera su pago en Caja";
}

function getNotice(order, status, { returned, gapsText, invoicing }) {
  if (returned) return returned;
  if (invoicing.canWrite) return getWritingNotice(invoicing.invoice);
  if (status === ORDER_STATUS.IN_DESIGN) return gapsText || "Lista para enviar a Caja";
  if (order.express && status === ORDER_STATUS.IN_QUOTE && invoicing.ruling) return getExpressNotice(invoicing);
  if (status === ORDER_STATUS.IN_QUOTE && invoicing.ruling) {
    return (isInvoiceAuthorized(invoicing.ruling) && gapsText) || getCollectingNotice(invoicing.ruling);
  }
  if (status === ORDER_STATUS.IN_QUOTE) return getQuoteNotice(order);
  if (status === ORDER_STATUS.IN_COMPLETED) return getDeliverProblem(order) || "Está en Entrega. Puedes entregarla tú.";
  if (status === ORDER_STATUS.IN_DELIVERED) return describeHandover(order);
  return getStoppedWork(order)?.notice || STAGE_NOTICES[status] || "Todavía no llega a Diseño";
}

function getProductionReason(order, status, ruling) {
  const closed = getDesignerClosedReason(order);
  if (closed) return closed;
  if (status !== ORDER_STATUS.IN_QUOTE) return "Esta orden ya se envió a Producción";
  if (order.express && ruling && !isInvoiceAuthorized(ruling)) return "Pasa sola a Producción cuando Caja la cobre";
  if (isInReview(ruling)) return "Control de facturación todavía la revisa";
  if (ruling && !isInvoiceAuthorized(ruling)) return "Caja todavía no cobra la factura";
  if (!isPaymentProductionEligible(order.payment_status)) return "Caja todavía no registra el pago";
  if (!(order.production_authorized_at && order.production_authorized_by)) return "Caja todavía no autoriza Producción";
  return "Falta elegir el área o el tipo de un archivo";
}

function getPrimaryAction(order, status, { returned, gapsText, actorId, invoicing }) {
  if (invoicing.canWrite) return getInvoiceStep(invoicing.invoice);
  if (invoicing.lacksFile) {
    const action = { key: "express_file", label: "Subir archivo" };
    if (invoicing.fileUpload === FILE_UPLOAD.UPLOADING) return { ...action, label: "Subiendo…", disabled: true, reason: "El archivo se está subiendo" };
    if (invoicing.fileUpload === FILE_UPLOAD.SAVED) return { ...action, label: "Archivo guardado", disabled: true, reason: "Falta que la lista se actualice" };
    return action;
  }
  if (invoicing.isCompleting && gapsText) return { key: "view", label: "Completar orden" };
  if (status === ORDER_STATUS.IN_DESIGN) {
    const closed = getDesignerClosedReason(order);
    if (closed) return { key: null, label: "Enviar a Caja", disabled: true, reason: closed };
    if (returned) return { key: "view", label: "Corregir orden" };
    if (gapsText) return { key: "view", label: "Completar orden" };
    if (canDesignerSendToQuote(order, actorId)) return { key: "send_to_quote", label: "Enviar a Caja" };
    return { key: null, label: "Enviar a Caja", disabled: true, reason: "Revisa los archivos: ninguno sirve para este tipo de diseño" };
  }
  if (returned) return { key: "files", label: "Corregir archivo" };
  // Diseño can hand over what it designed, once it is in Entrega (ADR 0011).
  if (status === ORDER_STATUS.IN_COMPLETED || status === ORDER_STATUS.IN_DELIVERED) return getDeliverAction(order);
  if (canDesignerRouteToProduction(order, actorId)) return { key: "route_production", label: "Enviar a Producción" };
  return { key: null, label: "Enviar a Producción", disabled: true, reason: getProductionReason(order, status, invoicing.ruling) };
}

function getEditReason(order, status, actorId) {
  if (canEditDesignerFullOrder(order, actorId)) return "";
  const closed = getDesignerClosedReason(order);
  if (closed) return closed;
  return status === ORDER_STATUS.IN_QUOTE ? "No se puede editar mientras está en Caja" : "Solo se edita mientras está en Diseño";
}

/**
 * One order for its card, its row and its page. `invoice`: the one of the order, or null; `invoicesOn`: new orders go to Caja
 * with one (ADR 0009). `fileUpload`: how the files of an express one go, see FILE_UPLOAD. `isDesigner`: who looks works in Diseño, and so
 * also cancels it, marks it 911 or passes it on.
 */
export function presentDesignerOrder(order, { actorId, now = getNow(), invoice = null, invoicesOn = false, fileUpload = "", isDesigner = false } = {}) {
  const status = normalizeOrderStatus(order.status);
  const returned = getDesignerReturnReason(order);
  const gaps = getDesignerGaps(order);
  const gapsText = describeDesignerGaps(gaps);
  const canWrite = canWriteInvoice(order, invoice, { enabled: invoicesOn, actorId });
  const isCompleting = canCompleteInvoicedOrder(order, invoice, actorId);
  const invoicing = {
    // A draft that nobody can finish, because the switch is off, is kept but does not get in the way.
    invoice: invoice && (canWrite || invoice.status !== INVOICE_STATUS.DRAFT) ? invoice : null,
    canWrite,
    ruling: getRulingInvoice(invoice),
    isCompleting,
    lacksFile: isCompleting && getMissingExpressFiles(order).length > 0,
    fileUpload,
  };
  const primary = getPrimaryAction(order, status, { returned, gapsText, actorId, invoicing });
  const editReason = getEditReason(order, status, actorId);
  const whatsApp = getWhatsAppAction(order);
  const priority = isDesigner && order.designer_id === actorId ? getPriorityAction(order) : null;
  const base = presentOrder(order, { returned: Boolean(returned), now });

  return {
    ...base,
    // What Producción wrote needs the whole width.
    showPaymentOnCard: base.showPaymentOnCard && !getReturnedFiles(order).length,
    notice: getNotice(order, status, { returned, gapsText, invoicing }),
    invoicing,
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
      ...(priority ? [priority] : []),
      ...(isDesigner && canDesignerPass(order, actorId) ? [{ key: "pass", label: "Pasar a otro diseñador", icon: "send" }] : []),
      ...(canDesignerReturnToSales(order, actorId) ? [{ key: "return_to_sales", label: "Devolver a quien la creó", icon: "back" }] : []),
      ...(canArchiveOrder(order, ARCHIVE_MODULES.DESIGNER, actorId) ? [{ key: "archive", label: "Archivar orden", icon: "archive" }] : []),
      ...(isDesigner && canDesignerCancel(order, actorId) ? [{ key: "cancel", label: "Cancelar orden", icon: "cancel", danger: true }] : []),
    ],
  };
}

const INVOICE_STATES = { [INVOICE_STATUS.DRAFT]: "Borrador", [INVOICE_STATUS.RETURNED]: "Devuelta" };

function getInvoiceCheck({ invoice, ruling }) {
  const done = isInvoiceAuthorized(ruling);
  const state = done ? ruling.code : ruling ? getInvoiceStatus(ruling).label : INVOICE_STATES[invoice?.status] || "Falta";
  return { key: "invoice", label: done ? "Factura autorizada" : "Factura", done, state };
}

// What the order needs, one by one: each check leads to its part of the open order.
function getDesignerChecks({ description, voucher, files, saving = {} }, { invoicing, order }) {
  const { ready, total } = files;
  const check = (key, label, done, missing = "Falta") => ({
    key, label, done: done && !saving[key], state: saving[key] ? "Guardando…" : done ? "Listo" : missing,
  });
  return [
    ...(invoicing.canWrite || invoicing.ruling ? [getInvoiceCheck(invoicing)] : []),
    check("description", "Descripción", !description),
    ...(order.express ? [] : [check("voucher", "Voucher", !voucher)]),
    check("files", "Archivos", total > 0 && ready === total && !files.unregistered, total ? `${ready} de ${total}` : "Faltan"),
  ];
}

const PENDING_REASONS = {
  invoice: "Caja todavía no cobra la factura",
  description: "Falta la descripción",
  voucher: "Falta el voucher",
  files: "Falta preparar los archivos",
};

// The button of the open order; null when there is nothing for Diseño to do with it.
function getPagePrimary(view, { actorId, handoff, checks }) {
  const { order, primary, invoicing } = view;
  const status = normalizeOrderStatus(order.status);
  // The invoice can go first: the rest is completed while Caja collects.
  if (invoicing.canWrite || invoicing.lacksFile) return primary;
  if (invoicing.isCompleting) {
    const missing = checks.find((check) => !check.done);
    const route = { key: "route_production", label: "Enviar a Producción" };
    if (missing) return { ...route, disabled: true, reason: PENDING_REASONS[missing.key] };
    return canDesignerRouteToProduction(order, actorId) ? route : { ...route, disabled: true, reason: primary.reason };
  }
  if (status === ORDER_STATUS.IN_COMPLETED || (status === ORDER_STATUS.IN_QUOTE && !primary.disabled)) return primary;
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

const countMissing = (count) => (count === 1 ? "Falta 1 cosa" : `Faltan ${count} cosas`);

// While the order goes with an invoice: { eyebrow, title, detail }.
function getInvoiceSummary({ invoice, canWrite, ruling }, checks) {
  if (canWrite) {
    return { eyebrow: "Para enviarla a Caja", title: getWritingTitle(invoice), detail: "Lo demás lo puedes completar mientras Caja cobra." };
  }
  const missing = checks.filter((check) => !check.done && check.key !== "invoice").length;
  if (isInvoiceAuthorized(ruling)) {
    return { eyebrow: ruling.status === INVOICE_STATUS.CREDIT ? "Caja la autorizó a crédito" : "Caja ya cobró y autorizó", title: missing ? countMissing(missing) : "Lista para Producción", detail: "" };
  }
  if (isInReview(ruling)) {
    return {
      eyebrow: `Factura ${ruling.code} en Control`,
      title: missing ? countMissing(missing) : "Falta que la revisen",
      detail: missing ? "Complétala mientras la revisan y la cobran." : "Después Caja la cobra. Te avisamos.",
    };
  }
  return {
    eyebrow: `Factura ${ruling.code} en Caja`,
    title: missing ? countMissing(missing) : "Falta que Caja cobre",
    detail: missing ? "Complétala mientras Caja cobra." : "Te avisamos cuando autorice la factura.",
  };
}

const DONE = "Tu parte ya está hecha.";
const PLACE_DETAILS = {
  [ORDER_STATUS.IN_QUOTE]: `${DONE} Te avisamos si la devuelven.`,
  [ORDER_STATUS.IN_PRODUCTION]: DONE,
  [ORDER_STATUS.IN_TERMINATION]: DONE,
  [ORDER_STATUS.IN_DELIVERED]: "",
};

// What the dark card says: { eyebrow, title, detail }.
function getSummary(view, { handoff, checks, primary }) {
  const { order } = view;
  const status = normalizeOrderStatus(order.status);
  const files = getReturnedFiles(order).length;
  const stopped = getStoppedSummary(view, {
    archived: order.is_archived || order.is_archived_designer,
    returnedBy: files ? { section: "Producción", what: files === 1 ? "un archivo" : `${files} archivos` } : handoff || view.returned ? { name: handoff?.cashier_name, section: view.invoicing.invoice?.needs_review ? "Control de facturación" : "Caja" } : null,
    reason: handoff?.return_reason,
  });
  if (stopped) return view.invoicing.invoice?.status === INVOICE_STATUS.RETURNED ? { ...stopped, title: "Devolvió la factura" } : stopped;
  if (view.invoicing.canWrite || view.invoicing.isCompleting) return getInvoiceSummary(view.invoicing, checks);
  if (checks.length) {
    const pending = checks.filter((check) => !check.done).length;
    if (pending) return { eyebrow: "Para enviarla a Caja", title: countMissing(pending), detail: "" };
    return { eyebrow: "Para enviarla a Caja", title: "Todo está listo", detail: primary.reason || "" };
  }
  if (status === ORDER_STATUS.IN_QUOTE && primary) {
    return { eyebrow: view.notice, title: "Envíala a Producción", detail: "Cada área recibe sus archivos." };
  }
  if (status === ORDER_STATUS.IN_COMPLETED) return getDeliverSummary(order, { detail: "Está en Entrega. Si la entregas tú, le llega el aviso." });
  const work = getStoppedWork(order);
  if (work) return { eyebrow: getOrderStepLabel(order), title: work.title, detail: work.reason };
  const hasLeft = status in PLACE_DETAILS;
  return {
    eyebrow: getOrderStepLabel(order),
    title: hasLeft ? STAGE_PLACES[status] : view.title,
    detail: hasLeft ? PLACE_DETAILS[status] : view.notice,
  };
}

/**
 * What the page of an order of Diseño shows around its content: the dark card, its checks and the buttons.
 * - handoff: Caja's open return, if there is one.
 * - gaps: the ones of the view, or the ones the page knows better while things are being prepared.
 */
export function getDesignerPage(view, { actorId, handoff = null, gaps = view.gaps }) {
  const { order } = view;
  const files = getReturnedFiles(order).length;
  const checks = files ? [{ key: "files", label: "Archivos", done: false, state: `${files} por corregir` }]
    : canEditDesignerFullOrder(order, actorId) || view.invoicing.isCompleting ? getDesignerChecks(gaps, view) : [];
  const primary = getPagePrimary(view, { actorId, handoff, checks });
  const isReturned = Boolean(handoff) || view.returned;
  return {
    // A returned order says why first; the list comes back only if something is missing.
    checks: isReturned && checks.every((check) => check.done) ? [] : checks,
    primary,
    summary: getSummary(view, { handoff, checks, primary }),
    // Who took it, to whom and when; before that, the date of the delivery.
    facts: normalizeOrderStatus(order.status) === ORDER_STATUS.IN_DELIVERED ? getHandoverFacts(order) : undefined,
    actions: [getLinkButton(order), view.quick.find((action) => action.key === "edit")].filter((action) => !action.disabled),
    menu: view.menu.filter((action) => !["view", "copy_link", "whatsapp"].includes(action.key)),
  };
}

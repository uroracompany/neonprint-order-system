// One order as the Diseño list shows it: words, tones and which buttons work. The components only draw this, and the
// page runs the action whose key they return.
import { canArchiveOrder } from "./archive";
import { ARCHIVE_MODULES, ORDER_STATUS, normalizeOrderStatus } from "./constants";
import { canEditDesignerFullOrder } from "./designerFullOrderEdit";
import { canDesignerCancel, canDesignerPass, describeDesignerGaps, getDesignerGaps } from "./designerOrderRules";
import { INVOICE_STATUS, canCompleteInvoicedOrder, canTakeBack, canWriteInvoice, getRulingInvoice, isInvoiceAuthorized } from "./invoiceRules";
import { FILE_UPLOAD, getMissingExpressFiles } from "./expressRules";
import { describeHandover, getDeliverAction, getDeliverProblem, getDeliverSummary, getHandoverFacts } from "./handover";
import { getCollectingNotice, getInvoiceStatus, getInvoiceStep, getWritingNotice, getWritingTitle } from "./invoiceView";
import {
  NOTHING_TO_DO,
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
import { getOrderStepLabel, getReturnReason, getReturnedFiles, getStoppedWork } from "./orderStage";
import { isPaidWaiting } from "./quoteOrderRules";
import { PASS_ACTION } from "./quoteOrderView";
import { getNow } from "./serverTime";

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

const getDesignerClosedReason = (order) => getClosedReason(order, order.is_archived || order.is_archived_designer);

/** It goes back to Diseño to be changed, while nobody confirmed its payment. */
export const TAKE_BACK_ACTION = { key: "take_back", label: "Traer de vuelta", icon: "back" };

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

// How the files of an express order go, after its window closed.
const UPLOAD_NOTICES = {
  [FILE_UPLOAD.UPLOADING]: "Subiendo su archivo…",
  [FILE_UPLOAD.SAVED]: "Su archivo quedó guardado",
  [FILE_UPLOAD.FAILED]: "Su archivo no se pudo subir. Súbelo otra vez",
};

function getNotice(order, status, { returned, gapsText, invoicing }) {
  if (returned) return returned;
  if (invoicing.lacksFile && invoicing.fileUpload) return UPLOAD_NOTICES[invoicing.fileUpload];
  if (invoicing.isWaiting) return gapsText ? `Pagada. ${gapsText}` : "Pagada, falta pasarla a Producción";
  if (status === ORDER_STATUS.IN_DESIGN) return gapsText || getWritingNotice(invoicing.invoice);
  if (status === ORDER_STATUS.IN_QUOTE) return invoicing.ruling ? getCollectingNotice(invoicing.ruling) : getQuoteNotice(order);
  if (status === ORDER_STATUS.IN_COMPLETED) return getDeliverProblem(order) || "Está en Entrega. Puedes entregarla tú.";
  if (status === ORDER_STATUS.IN_DELIVERED) return describeHandover(order);
  return getStoppedWork(order)?.notice || STAGE_NOTICES[status] || "Todavía no llega a Diseño";
}

function getFileAction(fileUpload) {
  const action = { key: "express_file", label: "Subir archivo" };
  if (fileUpload === FILE_UPLOAD.UPLOADING) return { ...action, label: "Subiendo…", disabled: true, reason: "El archivo se está subiendo" };
  if (fileUpload === FILE_UPLOAD.SAVED) return { ...action, label: "Archivo guardado", disabled: true, reason: "Falta que la lista se actualice" };
  return action;
}

// First the order is completed, and then its invoice sends it.
function getPrimaryAction(order, status, { returned, gapsText, invoicing }) {
  // Diseño can hand over what it designed, once it is in Entrega (ADR 0011).
  if (status === ORDER_STATUS.IN_COMPLETED || status === ORDER_STATUS.IN_DELIVERED) return getDeliverAction(order);
  if (invoicing.lacksFile) return getFileAction(invoicing.fileUpload);
  if (invoicing.canWrite || invoicing.isWaiting) {
    if (gapsText) return { key: "view", label: returned ? "Corregir orden" : "Completar orden" };
    return invoicing.isWaiting ? PASS_ACTION : getInvoiceStep(invoicing.invoice);
  }
  if (returned && status !== ORDER_STATUS.IN_DESIGN) return { key: "files", label: "Corregir archivo" };
  const reason = getDesignerClosedReason(order) || (status === ORDER_STATUS.IN_QUOTE ? "Espera en Control de caja" : NOTHING_TO_DO);
  return { key: null, label: "Sin pendientes", disabled: true, reason };
}

function getEditReason(order, status, actorId) {
  if (canEditDesignerFullOrder(order, actorId)) return "";
  const closed = getDesignerClosedReason(order);
  if (closed) return closed;
  return status === ORDER_STATUS.IN_QUOTE ? "Está en Control de caja: tráela de vuelta para editarla" : "Solo se edita mientras está en Diseño";
}

/**
 * One order for its card, its row and its page. `invoice`: the one of the order, or null. `fileUpload`: how the files of an express one
 * go, see FILE_UPLOAD. `isDesigner`: who looks works in Diseño, and so also cancels it, marks it 911 or passes it on.
 */
export function presentDesignerOrder(order, { actorId, now = getNow(), invoice = null, fileUpload = "", isDesigner = false } = {}) {
  const status = normalizeOrderStatus(order.status);
  const returned = getReturnReason(order);
  const gaps = getDesignerGaps(order);
  const gapsText = describeDesignerGaps(gaps);
  const isHolder = canDesignerPass(order, actorId);
  const invoicing = {
    invoice,
    canWrite: canWriteInvoice(order, invoice, actorId),
    ruling: getRulingInvoice(invoice),
    isCompleting: canCompleteInvoicedOrder(order, invoice, actorId),
    isWaiting: isHolder && isPaidWaiting(order),
    lacksFile: isHolder && getMissingExpressFiles(order).length > 0,
    fileUpload,
  };
  const primary = getPrimaryAction(order, status, { returned, gapsText, invoicing });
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
      ...(canTakeBack(order, invoice, actorId) ? [TAKE_BACK_ACTION] : []),
      ...(priority ? [priority] : []),
      ...(isDesigner && canDesignerPass(order, actorId) ? [{ key: "pass", label: "Pasar a otro diseñador", icon: "send" }] : []),
      ...(canArchiveOrder(order, ARCHIVE_MODULES.DESIGNER, actorId) ? [{ key: "archive", label: "Archivar orden", icon: "archive" }] : []),
      ...(isDesigner && canDesignerCancel(order, actorId) ? [{ key: "cancel", label: "Cancelar orden", icon: "cancel", danger: true }] : []),
    ],
  };
}

const INVOICE_STATES = { [INVOICE_STATUS.DRAFT]: "Borrador", [INVOICE_STATUS.RETURNED]: "Devuelta" };

function getInvoiceCheck({ invoice, ruling }) {
  const done = isInvoiceAuthorized(ruling);
  const state = done ? ruling.code : ruling ? getInvoiceStatus(ruling).label : INVOICE_STATES[invoice?.status] || "Falta";
  return { key: "invoice", label: done ? "Pago confirmado" : "Factura", done, state };
}

// What the order needs, one by one: each check leads to its part of the open order.
function getDesignerChecks({ client, description, voucher, files, saving = {} }, { invoicing, order }) {
  const { ready, total } = files;
  const check = (key, label, done, missing = "Falta") => ({
    key, label, done: done && !saving[key], state: saving[key] ? "Guardando…" : done ? "Listo" : missing,
  });
  return [
    ...(client ? [check("client", "Cliente registrado", false)] : []),
    check("description", "Lo que pidió el cliente", !description),
    ...(order.express ? [] : [check("voucher", "Voucher", !voucher)]),
    check("files", "Archivos", total > 0 && ready === total && !files.unregistered, total ? `${ready} de ${total}` : "Faltan"),
    ...(invoicing.canWrite || invoicing.ruling ? [getInvoiceCheck(invoicing)] : []),
  ];
}

const countPending = (checks) => checks.filter((check) => !check.done && check.key !== "invoice").length;

// The button of the open order; null when there is nothing for Diseño to do with it.
function getPagePrimary(view, checks) {
  const { order, primary, invoicing } = view;
  if (normalizeOrderStatus(order.status) === ORDER_STATUS.IN_COMPLETED || invoicing.lacksFile) return primary;
  if (invoicing.isWaiting) return countPending(checks) ? null : PASS_ACTION;
  // The quote can go first: the button that sends it says what the order still lacks.
  return invoicing.canWrite ? getInvoiceStep(invoicing.invoice) : null;
}

const countMissing = (count) => (count === 1 ? "Falta 1 cosa" : `Faltan ${count} cosas`);

// While the order is completed, sent or waits: { eyebrow, title, detail }.
function getInvoiceSummary({ invoice, canWrite, ruling, isWaiting }, checks) {
  const missing = countPending(checks);
  if (isWaiting) {
    return {
      eyebrow: ruling?.status === INVOICE_STATUS.CREDIT ? "Confirmada a crédito" : "Pago confirmado",
      title: missing ? countMissing(missing) : "Lista para Producción",
      detail: missing ? "Al completarla pasa sola a Producción. No se cobra otra vez." : "No se cobra otra vez.",
    };
  }
  if (canWrite) {
    return {
      eyebrow: "Para enviarla a Control de caja",
      title: missing ? countMissing(missing) : getWritingTitle(invoice),
      detail: missing ? "La factura puedes irla haciendo." : "Lo demás está listo.",
    };
  }
  return {
    eyebrow: `Factura ${ruling.code} en Control de caja`,
    title: missing ? countMissing(missing) : "Falta que confirmen el pago",
    detail: missing ? "Complétala para que pase a Producción." : "Al confirmarlo pasa sola a Producción. Te avisamos.",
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
function getSummary(view, checks) {
  const { order, invoicing } = view;
  const status = normalizeOrderStatus(order.status);
  const files = getReturnedFiles(order).length;
  const isInvoiceReturned = invoicing.invoice?.status === INVOICE_STATUS.RETURNED;
  const stopped = getStoppedSummary(view, {
    archived: order.is_archived || order.is_archived_designer,
    returnedBy: files ? { section: "Producción", what: files === 1 ? "un archivo" : `${files} archivos` }
      : view.returned ? { section: "Control de caja", what: isInvoiceReturned ? "la factura" : "la orden" } : null,
  });
  if (stopped) return stopped;
  if (invoicing.canWrite || invoicing.isCompleting || invoicing.isWaiting) return getInvoiceSummary(invoicing, checks);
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
 * `gaps`: the ones of the view, or the ones the page knows better while things are being prepared.
 */
export function getDesignerPage(view, { actorId, gaps = view.gaps }) {
  const { order, invoicing } = view;
  const files = getReturnedFiles(order).length;
  const needed = files ? [{ key: "files", label: "Archivos", done: false, state: `${files} por corregir` }]
    : canEditDesignerFullOrder(order, actorId) || invoicing.isCompleting || invoicing.isWaiting ? getDesignerChecks(gaps, view) : [];
  // Once it is sent, or when it came back with its reason, the list is only shown if something is missing.
  const isSettled = (view.returned || (!invoicing.canWrite && !files)) && !countPending(needed);
  const checks = isSettled ? [] : needed;
  return {
    checks,
    primary: getPagePrimary(view, checks),
    summary: getSummary(view, checks),
    // Who took it, to whom and when; before that, the date of the delivery.
    facts: normalizeOrderStatus(order.status) === ORDER_STATUS.IN_DELIVERED ? getHandoverFacts(order) : undefined,
    actions: [
      getLinkButton(order),
      view.quick.find((action) => action.key === "edit"),
      ...view.menu.filter((action) => action.key === TAKE_BACK_ACTION.key),
    ].filter((action) => !action.disabled),
    menu: view.menu.filter((action) => !["view", "copy_link", "whatsapp", TAKE_BACK_ACTION.key].includes(action.key)),
  };
}

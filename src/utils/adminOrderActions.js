// What Administración can do with the open order. The database says what is possible (admin_order_action_policy); this gives it
// its words and its place in the page.
import { ARCHIVE_MODULES, canArchiveOrder, canRestoreOrder } from "./archive";
import { PAYMENT_STATUS, normalizePaymentStatus } from "./constants";
import { getRulingInvoice } from "./invoiceRules";
import { getNow } from "./serverTime";

/** The least that a reason has to say, in the database. */
export const ADMIN_MIN_REASON_LENGTH = 10;

// What is said for the changes that explain themselves.
export const AUTOMATIC_REASONS = {
  person: { category: "assignment_correction", detail: "Cambio de responsable" },
  step: { category: "workflow_correction", detail: "Enviada por Administración" },
  payment: { category: "other", detail: "Registrado por Administración" },
  resume: { category: "operational_priority", detail: "Liberada por Administración" },
};

const REASONS = {
  onward: [["Ya puede avanzar", "workflow_correction"], ["Hace falta adelantarla", "operational_priority"]],
  back: [["Se envió por error", "workflow_correction"], ["El cliente cambió el trabajo", "client_request"], ["Hay que corregir el trabajo", "quality_rework"]],
  block: [["Falta material", "operational_priority"], ["El cliente pidió esperar", "client_request"], ["Hay un error en el trabajo", "quality_rework"]],
  cancel: [["El cliente ya no la quiere", "client_request"], ["Está repetida", "workflow_correction"], ["No se puede hacer", "other"]],
  reopen: [["El cliente la quiere de nuevo", "client_request"], ["Se canceló por error", "workflow_correction"]],
};
const CATEGORY_OF = Object.fromEntries(Object.values(REASONS).flat());
const getReasons = (key) => REASONS[key].map(([text]) => text);
/** What was written, with the category that the database asks for. */
export const toReason = (detail) => ({ category: CATEGORY_OF[detail] || "other", detail });

// Where an order can go. `role`: who receives it there.
const DESTINATIONS = {
  route_sales: { label: "Atención", isBack: true },
  route_design: { label: "Diseño", role: "designer" },
  return_to_design: { label: "Diseño", isBack: true },
  route_quote: { label: "Caja", role: "quote" },
  return_to_quote: { label: "Caja", isBack: true },
  route_production: { label: "Producción" },
  return_to_production: { label: "Producción", isBack: true },
  return_to_termination: { label: "Terminación", isBack: true },
  return_to_completed: { label: "Entrega", isBack: true },
  mark_delivered: { label: "Entregada" },
};

const DONE = { block_order: "bloqueó la orden", resume_order: "liberó la orden", cancel_order: "canceló la orden", reopen_cancelled: "reabrió la orden" };
// The last one is what the database writes when the page of a role saves something.
const AUTOMATIC = new Set([...Object.values(AUTOMATIC_REASONS).map((reason) => reason.detail), "Orden editada por Administracion desde la gestion de ordenes."]);
/** The reason of a change, when somebody wrote it. */
export const getWrittenReason = (detail) => (!detail || AUTOMATIC.has(detail) ? "" : detail);
/** One change of Administración in the history: { title, note }. `fields`: what changed, as the pages call it. */
export function describeAdminChange({ admin_action: key, fields = [], detail }) {
  const did = DONE[key] || (DESTINATIONS[key] && `pasó la orden a ${DESTINATIONS[key].label}`);
  return { title: `Administración ${did || "cambió la orden"}`, note: [fields.join(", "), getWrittenReason(detail)].filter(Boolean).join(" · ") };
}

/** Where the order can be sent, onward first: [{ key, label, role, isBack, needsPerson, problem }]. */
export const getDestinations = (items) => items
  .filter((item) => DESTINATIONS[item.key])
  .map((item) => ({ ...DESTINATIONS[item.key], key: item.key, needsPerson: Boolean(item.requirements?.target_required), problem: item.available ? "" : item.disabled_reason }))
  .sort((one, other) => Boolean(one.isBack) - Boolean(other.isBack));
export const getMoveReasons = (destination) => getReasons(destination.isBack ? "back" : "onward");

/** The windows that only ask why (ReasonWindow). */
export const REASON_WINDOWS = {
  block_order: {
    title: "Bloquear la orden",
    question: "¿Por qué se detiene?",
    reasons: getReasons("block"),
    hint: "Nadie la puede trabajar hasta que la liberes. Se queda en la misma etapa.",
    confirmLabel: "Bloquear orden",
    busyLabel: "Bloqueando…",
    done: "Orden bloqueada",
    failure: "No se pudo bloquear la orden.",
  },
  cancel_order: {
    title: "Cancelar la orden",
    question: "¿Por qué se cancela?",
    reasons: getReasons("cancel"),
    hint: "Sale del trabajo de todos y queda en el historial con el motivo.",
    confirmLabel: "Cancelar orden",
    busyLabel: "Cancelando…",
    danger: true,
    done: "Orden cancelada",
    failure: "No se pudo cancelar la orden.",
  },
  reopen_cancelled: {
    title: "Reabrir la orden",
    question: "¿Por qué se reabre?",
    reasons: getReasons("reopen"),
    hint: "Regresa a la etapa donde estaba.",
    confirmLabel: "Reabrir orden",
    busyLabel: "Reabriendo…",
    done: "Orden reabierta",
    failure: "No se pudo reabrir la orden.",
  },
  approve_commercial_review: {
    title: "Aprobar la revisión",
    question: "¿Qué se revisó?",
    reasons: [],
    hint: "La orden puede seguir a Producción.",
    confirmLabel: "Aprobar",
    busyLabel: "Aprobando…",
    done: "Revisión aprobada",
    failure: "No se pudo aprobar la revisión.",
  },
};

/** What the database keeps of a blocked order besides the reason: who solves it and by when, which is the day it has to be ready. */
export const getBlockPayload = (order, userId) => ({ owner_id: userId, expected_resolution_at: order.delivery_date || getNow().toISOString() });

/** All that the catalogue brings, possible or not. */
export const getCatalogItems = (catalog) => [...(catalog?.actions || []), ...(catalog?.unavailable_actions || [])];

/** What can be done now: a Set of keys. */
export const getPossibleActions = (catalog) => new Set(getCatalogItems(catalog).filter((item) => item.available).map((item) => item.key));

/**
 * The list "Administrar", what is not the work of any role: [{ key, icon, label, hint, danger, disabled }]. `catalog`: readOrderCatalog, or null while it loads;
 * `invoice`: the one of the order, that Caja collects.
 */
export function getAdminActions({ order, isBlocked }, { catalog, invoice }) {
  if (!catalog) return [];
  const items = getCatalogItems(catalog);
  const find = (key) => items.find((item) => item.key === key);
  const block = find("block_order");
  const cancel = find("cancel_order");
  // What was just blocked still has the catalogue of before for a moment.
  const canMove = getDestinations(items).length > 0;
  const free = "Libérala primero";
  return [
    isBlocked && { key: "resume_order", icon: "check", label: "Liberar la orden", hint: "Vuelve a quien la tenía" },
    find("approve_commercial_review") && { key: "approve_commercial_review", icon: "check", label: "Aprobar la revisión", hint: "Caja la espera para seguir" },
    find("reopen_cancelled") && { key: "reopen_cancelled", icon: "back", label: "Reabrir la orden", hint: "Regresa a donde estaba" },
    canMove && !isBlocked && { key: "move", icon: "send", label: "Mover a otra etapa", hint: "Adelante o atrás, con el motivo" },
    isBlocked && { key: "move", icon: "send", label: "Mover a otra etapa", hint: free, disabled: true },
    // The first one is the work of Caja.
    find("register_payment") && !getRulingInvoice(invoice) && normalizePaymentStatus(order.payment_status) !== PAYMENT_STATUS.PENDING && { key: "pay", icon: "receipt", label: "Corregir el pago", hint: "Si se registró mal" },
    block && !isBlocked && { key: "block_order", icon: "lock", label: "Bloquear", hint: "Nadie la trabaja hasta que la liberes" },
    canArchiveOrder(order, ARCHIVE_MODULES.ADMIN) && { key: "archive", icon: "archive", label: "Archivar", hint: "Sale de tu lista" },
    canRestoreOrder(order, ARCHIVE_MODULES.ADMIN) && { key: "restore", icon: "back", label: "Sacar del archivo", hint: "Vuelve a tu lista" },
    cancel && !isBlocked && { key: "cancel_order", icon: "cancel", label: "Cancelar la orden", hint: cancel.available ? "Queda en el historial con el motivo" : cancel.disabled_reason, danger: true, disabled: !cancel.available },
    isBlocked && { key: "cancel_order", icon: "cancel", label: "Cancelar la orden", hint: free, danger: true, disabled: true },
  ].filter(Boolean);
}

const PAYMENT_OPTIONS = { pagado: "Pagada", parcial: "Una parte", Pending_Payment: "Sin pagar" };
/** What the payment can become: [{ value, label }]. */
export const getPaymentOptions = (catalog) => (
  (getCatalogItems(catalog).find((item) => item.key === "register_payment")?.requirements?.payment_statuses || [])
    .map((value) => ({ value, label: PAYMENT_OPTIONS[value] }))
);

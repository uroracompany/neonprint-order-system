// Where an order is, in the terms every order list shows. Each stage has one colour across the system, defined next to
// its id in components/workbench/tokens.css ([data-stage]).
import { FLOW_STEPS, FLOW_STEPS_EXTERNAL, ORDER_STATUS, normalizeOrderStatus } from "./constants.js";
import { BUSINESS_TIME_ZONE } from "./businessTimeZone.js";
import { getOrderDeadlineState } from "./orderDeadline.js";
import { getNow } from "./serverTime.js";

export const ORDER_STAGES = ["sales", "design", "quote", "production", "delivery"];

const STAGE_BY_STATUS = {
  [ORDER_STATUS.PENDING]: { stage: "sales", title: "Nueva" },
  [ORDER_STATUS.IN_DESIGN]: { stage: "design", title: "En diseño" },
  [ORDER_STATUS.IN_QUOTE]: { stage: "quote", title: "En caja" },
  [ORDER_STATUS.IN_PRODUCTION]: { stage: "production", title: "En producción" },
  [ORDER_STATUS.IN_TERMINATION]: { stage: "production", title: "En terminación" },
  [ORDER_STATUS.IN_COMPLETED]: { stage: "delivery", title: "Completada" },
  [ORDER_STATUS.IN_DELIVERED]: { stage: "delivery", title: "Entregada" },
  [ORDER_STATUS.CANCELLED]: { stage: "cancelled", title: "Cancelada" },
};

export const getOrderStage = (status) => STAGE_BY_STATUS[normalizeOrderStatus(status)] || STAGE_BY_STATUS[ORDER_STATUS.PENDING];

// The steps of an order with the colour of their stage. An order whose client brought the design skips Diseño.
export function getOrderSteps(order) {
  const steps = order?.order_design_type === "EXTERNAL_DESING" ? FLOW_STEPS_EXTERNAL : FLOW_STEPS;
  const status = normalizeOrderStatus(order?.status);
  return {
    current: steps.findIndex((step) => step.key === status),
    steps: steps.map(({ key, label }) => ({
      key,
      label: key === ORDER_STATUS.IN_DELIVERED ? STAGE_BY_STATUS[key].title : label,
      stage: STAGE_BY_STATUS[key].stage,
    })),
  };
}

export function getOrderStepLabel(order) {
  const { steps, current } = getOrderSteps(order);
  return current < 0 ? "" : `Etapa ${current + 1} de ${steps.length}`;
}

/** The files that Producción sent back to Diseño and wait for its answer (ADR 0018). The order stays where it is. */
export const getReturnedFiles = (order) => (
  getOrderStage(order.status).stage === "production" ? (order.order_production_files || []).filter((file) => file.problem) : []
);

/**
 * What Producción stopped of an order, with its reasons (ADR 0019): { notice, title, reason }, or null. The list of Ventas brings
 * only those files, as `stopped_files`.
 */
export function getStoppedWork(order) {
  if (getOrderStage(order.status).stage !== "production") return null;
  const files = (order.stopped_files || order.order_production_files || []).filter((file) => file.stop_reason);
  if (!files.length) return null;
  const reason = [...new Set(files.map((file) => file.stop_reason))].join(" · ");
  return files.length === 1
    ? { notice: `Un trabajo parado: ${reason}`, title: "Un trabajo está parado", reason }
    : { notice: `${files.length} trabajos parados: ${reason}`, title: `${files.length} trabajos están parados`, reason };
}

// Returned to Sales (Pending), returned by Caja to Design, or with files that Producción returned. Sending the order again clears
// the reason. Empty when it was not returned.
export function getReturnReason(order) {
  const status = normalizeOrderStatus(order?.status);
  if (status === ORDER_STATUS.PENDING || (status === ORDER_STATUS.IN_DESIGN && order.order_design_type !== "EXTERNAL_DESING")) {
    return String(order.return_reason || "").trim();
  }
  return order ? getReturnedFiles(order).map((file) => `${file.public_label || file.filename}: ${file.problem}`).join(" · ") : "";
}
export const isOrderReturned = (order) => Boolean(getReturnReason(order));

// An order with internal design that is Pending again may come back from Diseño or from Caja; only an open return
// hand-off (`byCashier`) says it was Caja.
export const getOrderReturnTitle = (order, byCashier = false) => (
  !byCashier && normalizeOrderStatus(order?.status) === ORDER_STATUS.PENDING && order.order_design_type === "INTERNAL_DESING"
    ? "Devuelta a Ventas"
    : "Devuelta por Caja"
);

export const getOrderCode = (order) => `#${String(order?.id || "").slice(0, 8).toUpperCase()}`;

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const NEAR_DAYS = { 0: "hoy", 1: "mañana", [-1]: "ayer" };
const dayKeyFormat = new Intl.DateTimeFormat("en-CA", { timeZone: BUSINESS_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });
const daysBetween = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);

// "hoy", "ayer", "mañana", "23 dic", or "23 dic 2025" when it is not this year. `dayKey` is YYYY-MM-DD.
function formatShortDay(dayKey, now = getNow()) {
  const today = dayKeyFormat.format(now);
  const near = NEAR_DAYS[daysBetween(today, dayKey)];
  if (near) return near;
  const [year, month, day] = dayKey.split("-");
  const label = `${Number(day)} ${MONTHS[Number(month) - 1]}`;
  return year === today.slice(0, 4) ? label : `${label} ${year}`;
}

const timeFormat = new Intl.DateTimeFormat("es-DO", { timeZone: BUSINESS_TIME_ZONE, hour: "numeric", minute: "2-digit" });

// { day: "hoy", time: "10:05 a. m." }, or both empty without a date
export function getMoment(value, now = getNow()) {
  const date = new Date(value || Number.NaN);
  return Number.isNaN(date.getTime()) ? { day: "", time: "" } : { day: formatShortDay(dayKeyFormat.format(date), now), time: timeFormat.format(date) };
}

// "hoy, 10:05 a. m."
export function formatMoment(value, now = getNow()) {
  const { day, time } = getMoment(value, now);
  return day && `${day}, ${time}`;
}

const paperFormat = new Intl.DateTimeFormat("es-DO", { timeZone: BUSINESS_TIME_ZONE, day: "2-digit", month: "2-digit", year: "numeric" });

// "25/12/2026", for what is printed or sent: there, "hoy" stops being true.
export function formatPaperDate(value) {
  const date = new Date(value || Number.NaN);
  return Number.isNaN(date.getTime()) ? "" : paperFormat.format(date);
}

export function getOrderCreatedLabel(order, now = getNow()) {
  const date = new Date(order?.created_at || Number.NaN);
  return Number.isNaN(date.getTime()) ? "" : formatShortDay(dayKeyFormat.format(date), now);
}

const longDayFormat = new Intl.DateTimeFormat("es-DO", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" });

// "Martes 29 de diciembre", or "Hoy, 29 de diciembre" when it is near. `dayKey` is YYYY-MM-DD.
function formatLongDay(dayKey, now) {
  const part = Object.fromEntries(longDayFormat.formatToParts(new Date(`${dayKey}T00:00:00Z`)).map(({ type, value }) => [type, value]));
  const near = NEAR_DAYS[daysBetween(dayKeyFormat.format(now), dayKey)];
  const text = `${near ? `${near},` : part.weekday} ${part.day} de ${part.month}`;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// `label` goes in a line of text; `longLabel` stands by itself.
export function getOrderDelivery(order, now = getNow()) {
  const { deliveryDate, isOverdue } = getOrderDeadlineState(order, now);
  return {
    label: deliveryDate ? formatShortDay(deliveryDate, now) : "por definir",
    longLabel: deliveryDate ? formatLongDay(deliveryDate, now) : "Por definir",
    late: isOverdue,
  };
}

// If something of the order happened after the day it had to be delivered.
export function isAfterDelivery(order, at) {
  const { deliveryDate } = getOrderDeadlineState(order);
  const date = new Date(at || Number.NaN);
  return Boolean(deliveryDate) && !Number.isNaN(date.getTime()) && dayKeyFormat.format(date) > deliveryDate;
}

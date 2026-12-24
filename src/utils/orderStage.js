// Where an order is, in the terms every order list shows. Each stage has one colour across the system, defined next to
// its id in components/workbench/orderboard/OrderBoard.css ([data-stage]).
import { FLOW_STEPS, FLOW_STEPS_EXTERNAL, ORDER_STATUS, normalizeOrderStatus } from "./constants.js";
import { BUSINESS_TIME_ZONE } from "./businessTimeZone.js";
import { getOrderDeadlineState } from "./orderDeadline.js";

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

// Returned to Sales (Pending), or returned by Caja to Design. Sending the order again clears the reason.
export const isOrderReturned = (order) => {
  if (!String(order?.return_reason || "").trim()) return false;
  const status = normalizeOrderStatus(order.status);
  return status === ORDER_STATUS.PENDING
    || (status === ORDER_STATUS.IN_DESIGN && order.order_design_type !== "EXTERNAL_DESING");
};

// An order with internal design that is Pending again may come back from Diseño or from Caja; only an open return
// hand-off (`byCashier`) says it was Caja.
export const getOrderReturnTitle = (order, byCashier = false) => (
  !byCashier && normalizeOrderStatus(order?.status) === ORDER_STATUS.PENDING && order.order_design_type === "INTERNAL_DESING"
    ? "Devuelta a Ventas"
    : "Devuelta por Caja"
);

export const getOrderCode = (order) => `#${String(order?.id || "").slice(0, 8).toUpperCase()}`;

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const dayKeyFormat = new Intl.DateTimeFormat("en-CA", { timeZone: BUSINESS_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });
const daysBetween = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);

// "hoy", "ayer", "mañana", "23 dic", or "23 dic 2025" when it is not this year. `dayKey` is YYYY-MM-DD.
export function formatShortDay(dayKey, now = new Date()) {
  const today = dayKeyFormat.format(now);
  const near = { 0: "hoy", 1: "mañana", [-1]: "ayer" }[daysBetween(today, dayKey)];
  if (near) return near;
  const [year, month, day] = dayKey.split("-");
  const label = `${Number(day)} ${MONTHS[Number(month) - 1]}`;
  return year === today.slice(0, 4) ? label : `${label} ${year}`;
}

const timeFormat = new Intl.DateTimeFormat("es-DO", { timeZone: BUSINESS_TIME_ZONE, hour: "numeric", minute: "2-digit" });

// "hoy, 10:05 a. m."
export function formatMoment(value, now = new Date()) {
  const date = new Date(value || Number.NaN);
  return Number.isNaN(date.getTime()) ? "" : `${formatShortDay(dayKeyFormat.format(date), now)}, ${timeFormat.format(date)}`;
}

export function getOrderCreatedLabel(order, now = new Date()) {
  const date = new Date(order?.created_at || Number.NaN);
  return Number.isNaN(date.getTime()) ? "" : formatShortDay(dayKeyFormat.format(date), now);
}

export function getOrderDelivery(order, now = new Date()) {
  const { deliveryDate, isOverdue } = getOrderDeadlineState(order, now);
  return { label: deliveryDate ? formatShortDay(deliveryDate, now) : "por definir", late: isOverdue };
}

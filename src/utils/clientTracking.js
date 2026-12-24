// What the customer reads on the public tracking page. Pure functions: they only
// use fields that /api/tracking returns, and their wording is for customers.
import {
  ORDER_STATUS,
  PAYMENT_STATUS,
  PRODUCTION_FILE_STATUS,
  normalizeOrderStatus,
  normalizePaymentStatus,
  toDisplayDate,
} from "./constants";

const BUSINESS_TIME_ZONE = "America/Santo_Domingo";
const EXTERNAL_DESIGN = "EXTERNAL_DESING"; // Stored with this spelling.

const STEPS = [
  { key: ORDER_STATUS.PENDING, label: "Pedido recibido", description: "Registramos tu pedido.", headline: "Recibimos tu pedido" },
  { key: ORDER_STATUS.IN_DESIGN, label: "Diseño", description: "Preparamos el diseño de tu pedido.", upcoming: "Prepararemos el diseño de tu pedido.", headline: "Tu pedido está en diseño" },
  { key: ORDER_STATUS.IN_QUOTE, label: "Pago", description: "Revisamos el pago de tu pedido.", upcoming: "Revisaremos el pago de tu pedido.", headline: "Tu pedido está en la etapa de pago" },
  { key: ORDER_STATUS.IN_PRODUCTION, label: "En producción", description: "Fabricamos tu pedido.", upcoming: "Fabricaremos tu pedido.", headline: "Tu pedido está en producción" },
  { key: ORDER_STATUS.IN_TERMINATION, label: "Terminación", description: "Damos los últimos detalles.", upcoming: "Daremos los últimos detalles.", headline: "Estamos terminando tu pedido" },
  { key: ORDER_STATUS.IN_COMPLETED, label: "Listo para entrega", description: "Tu pedido está terminado.", upcoming: "Tu pedido estará terminado.", headline: "Tu pedido está listo" },
  { key: ORDER_STATUS.IN_DELIVERED, label: "Entregado", description: "Recibiste tu pedido.", upcoming: "Recibirás tu pedido.", headline: "Tu pedido fue entregado" },
];

const PAYMENTS = {
  [PAYMENT_STATUS.PENDING]: { label: "Pago pendiente", tone: "warning" },
  [PAYMENT_STATUS.PARTIAL]: { label: "Pago parcial", tone: "warning" },
  [PAYMENT_STATUS.PAID]: { label: "Pago confirmado", tone: "success" },
  [PAYMENT_STATUS.CREDIT]: { label: "Pago a crédito", tone: "info" },
};
const UNKNOWN_PAYMENT = { label: "Por confirmar", tone: "info" };

const PART_STATUS = {
  [PRODUCTION_FILE_STATUS.PENDING]: { statusLabel: "Por iniciar", tone: "neutral" },
  [PRODUCTION_FILE_STATUS.IN_PRODUCTION]: { statusLabel: "En producción", tone: "info" },
  [PRODUCTION_FILE_STATUS.IN_TERMINATION]: { statusLabel: "En terminación", tone: "info" },
  [PRODUCTION_FILE_STATUS.COMPLETED]: { statusLabel: "Terminada", tone: "success" },
};

const NOTHING_TO_DO = "No tienes que hacer nada por ahora.";
const FULL_PAYMENT_REQUIRED = "Para entregarte el pedido, el pago debe estar completo.";

const isValidDate = (date) => !Number.isNaN(date.getTime());

// Event times are instants: the customer sees the store's day, wherever they are.
export function formatEventDate(value, now = new Date()) {
  if (!value) return null;
  const date = new Date(value);
  if (!isValidDate(date)) return null;
  const inStore = (options, target = date) => target.toLocaleDateString("es-DO", { timeZone: BUSINESS_TIME_ZONE, ...options });
  const sameYear = inStore({ year: "numeric" }) === inStore({ year: "numeric" }, now);
  return inStore({ day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) });
}

// delivery_date is a calendar day stored as text, so it never changes time zone.
export function formatDeliveryDate(value, now = new Date()) {
  if (!value) return "Por confirmar";
  const date = toDisplayDate(value);
  if (!isValidDate(date)) return "Por confirmar";
  const text = date.toLocaleDateString("es-DO", {
    weekday: "long",
    day: "numeric",
    month: "long",
    ...(date.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  });
  return text.charAt(0).toUpperCase() + text.slice(1).replace(",", "");
}

export function formatTimeAgo(timestamp, now = Date.now()) {
  const minutes = Math.floor(Math.max(0, now - timestamp) / 60_000);
  if (minutes < 1) return "Actualizado ahora";
  if (minutes < 60) return `Actualizado hace ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Actualizado hace ${hours} h`;
  const days = Math.floor(hours / 24);
  return `Actualizado hace ${days} ${days === 1 ? "día" : "días"}`;
}

// Order edits log an event with the status unchanged, so a run of equal statuses
// is one stay in that stage and its first event is when it began. If the order
// came back to a stage, the latest stay is the one that counts.
export function getStageDates(events) {
  const dates = {};
  let previous = null;
  for (const event of Array.isArray(events) ? events : []) {
    const status = normalizeOrderStatus(event?.new_status);
    if (!status) continue;
    if (status !== previous) dates[status] = event.created_at;
    previous = status;
  }
  return dates;
}

function getNextStep(status, payment, isExternal) {
  const canDeliver = payment === PAYMENT_STATUS.PAID || payment === PAYMENT_STATUS.CREDIT;
  switch (status) {
    case ORDER_STATUS.PENDING:
      return isExternal ? "Revisaremos tu pedido y seguirá la etapa de pago." : "Revisaremos tu pedido y seguirá la etapa de diseño.";
    case ORDER_STATUS.IN_DESIGN:
      return "Cuando el diseño esté listo, seguirá la etapa de pago.";
    case ORDER_STATUS.IN_QUOTE:
      if (canDeliver || payment === PAYMENT_STATUS.PARTIAL) return "Lo próximo es comenzar la producción.";
      return "Tu pedido continuará cuando confirmemos el pago.";
    case ORDER_STATUS.IN_PRODUCTION:
      return `Cuando terminemos de fabricarlo, pasará a terminación.${canDeliver ? ` ${NOTHING_TO_DO}` : ""}`;
    case ORDER_STATUS.IN_TERMINATION:
      return `Después de los últimos detalles, quedará listo para entrega.${canDeliver ? ` ${NOTHING_TO_DO}` : ""}`;
    case ORDER_STATUS.IN_COMPLETED:
      if (canDeliver) return "Solo falta la entrega de tu pedido.";
      return PAYMENTS[payment] ? "Solo falta completar el pago para poder entregarlo." : "Escríbenos para coordinar la entrega.";
    case ORDER_STATUS.IN_DELIVERED:
      return "Tu pedido está completo. Gracias por confiar en NeonPrint.";
    default:
      return null;
  }
}

function getParts(value) {
  if (!Array.isArray(value)) return [];
  return value.map((part, index) => {
    const position = part?.file_index || index + 1;
    return {
      key: position,
      label: part?.display_label || `Parte ${position} del pedido`,
      area: part?.production_area_label || null,
      ...(PART_STATUS[part?.status] || PART_STATUS[PRODUCTION_FILE_STATUS.PENDING]),
    };
  });
}

export function buildClientTracking(order, events, now = new Date()) {
  const status = normalizeOrderStatus(order.status);
  const isExternal = order.order_design_type === EXTERNAL_DESIGN;
  // An external-design order that still goes through design shows that stage.
  const stages = STEPS.filter((step) => step.key !== ORDER_STATUS.IN_DESIGN || !isExternal || status === ORDER_STATUS.IN_DESIGN);
  const currentIndex = stages.findIndex((step) => step.key === status);
  const isCancelled = status === ORDER_STATUS.CANCELLED;
  const isDelivered = status === ORDER_STATUS.IN_DELIVERED;
  const stageDates = getStageDates(events);
  const paymentStatus = normalizePaymentStatus(order.payment_status) || PAYMENT_STATUS.PENDING;

  const steps = stages.map((step, index) => {
    const reached = index <= currentIndex;
    const startedAt = stageDates[step.key] || (step.key === ORDER_STATUS.PENDING ? order.created_at : null);
    let state = "upcoming";
    if (reached) state = index < currentIndex || isDelivered ? "done" : "current";
    return {
      key: step.key,
      label: step.label,
      description: reached ? step.description : step.upcoming,
      state,
      date: reached ? formatEventDate(startedAt, now) : null,
    };
  });

  const parts = isCancelled ? [] : getParts(order.production_files);
  // One part has no progress of its own: the stage already tells it.
  const showsPartsProgress = parts.length > 1 && [ORDER_STATUS.IN_PRODUCTION, ORDER_STATUS.IN_TERMINATION].includes(status);

  let headline = "Estamos preparando la información de tu pedido";
  if (isCancelled) headline = "Tu pedido fue cancelado";
  else if (currentIndex >= 0) headline = stages[currentIndex].headline;

  const delivery = isDelivered
    ? { label: "Entregado el", value: formatEventDate(stageDates[status], now) || "Fecha no disponible" }
    : { label: "Entrega estimada", value: formatDeliveryDate(order.delivery_date, now) };

  // Before production the next step already explains a missing payment.
  const isBeingMade = [ORDER_STATUS.IN_PRODUCTION, ORDER_STATUS.IN_TERMINATION, ORDER_STATUS.IN_COMPLETED].includes(status);
  const needsFullPayment = (paymentStatus === PAYMENT_STATUS.PARTIAL && currentIndex >= 0 && !isDelivered)
    || (paymentStatus === PAYMENT_STATUS.PENDING && isBeingMade);

  return {
    shortId: String(order.id || "").slice(0, 8).toUpperCase(),
    headline,
    isCancelled,
    cancellationReason: isCancelled ? order.cancellation_reason || null : null,
    steps: currentIndex >= 0 ? steps : [],
    currentStep: currentIndex + 1,
    delivery,
    payment: {
      ...(PAYMENTS[paymentStatus] || UNKNOWN_PAYMENT),
      notice: needsFullPayment ? FULL_PAYMENT_REQUIRED : null,
    },
    nextStep: getNextStep(status, paymentStatus, isExternal),
    parts,
    partsProgress: showsPartsProgress
      ? { done: parts.filter((part) => part.tone === "success").length, total: parts.length }
      : null,
    details: [
      { label: "Tipo de orden", value: order.order_type === "orden 911" ? "911 (urgente)" : "Normal" },
      { label: "Diseño", value: isExternal ? "Externo" : "NeonPrint" },
      { label: "Creado", value: formatEventDate(order.created_at, now) || "Sin fecha" },
    ],
  };
}

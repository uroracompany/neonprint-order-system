// Words and tones of an order that every section shows the same way. The presenter of each section (designerOrderView.js,
// semiAdminOrderView.js) adds its own notice, buttons and menu.
import { ORDER_STATUS, isPaymentCredit, isPaymentPaid, isPaymentPartial, isUrgentOrder, normalizeOrderStatus } from "./constants.js";
import { buildClientWhatsAppUrl } from "./clientWhatsApp.js";
import { getOrderCode, getOrderCreatedLabel, getOrderDelivery, getOrderStage, getOrderStepLabel } from "./orderStage.js";
import { getNow } from "./serverTime.js";

export const NOTHING_TO_DO = "No tienes que hacer nada por ahora.";

// What is happening once the order leaves Diseño, for whoever is not the one doing it.
export const STAGE_NOTICES = {
  [ORDER_STATUS.IN_PRODUCTION]: "Se está produciendo",
  [ORDER_STATUS.IN_TERMINATION]: "En los últimos detalles",
  [ORDER_STATUS.IN_COMPLETED]: "Lista para entregar",
  [ORDER_STATUS.IN_DELIVERED]: "Entregada al cliente",
  [ORDER_STATUS.CANCELLED]: "Esta orden se canceló",
};

// Where the order is, for its page.
export const STAGE_PLACES = {
  [ORDER_STATUS.PENDING]: "Está pendiente",
  [ORDER_STATUS.IN_DESIGN]: "Está en Diseño",
  [ORDER_STATUS.IN_QUOTE]: "Está en Control de caja",
  [ORDER_STATUS.IN_PRODUCTION]: "Está en Producción",
  [ORDER_STATUS.IN_TERMINATION]: "Está en Terminación",
  [ORDER_STATUS.IN_COMPLETED]: "Lista para entregar",
  [ORDER_STATUS.IN_DELIVERED]: "Entregada al cliente",
};

export const getQuoteNotice = (order) => (
  order.production_authorized_at ? "Pago confirmado" : "Espera en Control de caja"
);

export const getFirstName = (name) => String(name || "").trim().split(/\s+/)[0];

export const isExternalDesign = (order) => order.order_design_type === "EXTERNAL_DESING";

function getPayment(paymentStatus) {
  if (isPaymentPaid(paymentStatus)) return { tone: "paid", label: "Pagado", longLabel: "Pagado" };
  if (isPaymentPartial(paymentStatus)) return { tone: "partial", label: "Parcial", longLabel: "Pago parcial" };
  if (isPaymentCredit(paymentStatus)) return { tone: "credit", label: "Crédito", longLabel: "Crédito" };
  return { tone: "pending", label: "Pendiente", longLabel: "Pago pendiente" };
}

export const getPaymentLabel = (paymentStatus) => getPayment(paymentStatus).label;
export const getPaymentTone = (paymentStatus) => getPayment(paymentStatus).tone;

// Why nothing else can be done with the order; empty while it is still open. `archived` is for the sections that keep
// their own archive.
export function getClosedReason(order, archived = order.is_archived) {
  const status = normalizeOrderStatus(order.status);
  if (status === ORDER_STATUS.CANCELLED) return "Esta orden está cancelada";
  if (status === ORDER_STATUS.IN_DELIVERED) return "Esta orden ya se entregó";
  if (archived) return "Esta orden está archivada";
  if (order.operational_status === "blocked") return "Esta orden está bloqueada";
  return "";
}

// Why the customer's tracking link cannot be copied; empty when it can.
export function getLinkReason(order) {
  const status = normalizeOrderStatus(order.status);
  if (status === ORDER_STATUS.IN_DELIVERED || status === ORDER_STATUS.CANCELLED) return getClosedReason(order);
  return order.tracking_token ? "" : "El enlace todavía no está disponible";
}

export function getWhatsAppAction(order) {
  const href = buildClientWhatsAppUrl(order.client_contact);
  return href ? { key: "whatsapp", label: "Escribir por WhatsApp", icon: "whatsapp", href } : null;
}

// 911 or not, for whoever attends the client, while the order is open.
export function getPriorityAction(order) {
  if (getClosedReason(order, order.is_archived || order.is_archived_admin)) return null;
  return { key: "priority", label: isUrgentOrder(order) ? "Quitar 911" : "Marcar 911", icon: "alert" };
}

// The same action as a button, which stays in sight and says why it does not work.
export function getLinkButton(order) {
  const reason = getLinkReason(order);
  return { key: "copy_link", label: "Enlace", description: "Copiar enlace de seguimiento", icon: "link", disabled: Boolean(reason), reason };
}

// The part of the view that does not depend on who is looking.
export function presentOrder(order, { returned = false, now = getNow() } = {}) {
  const { stage, title } = getOrderStage(order.status);
  const payment = getPayment(order.payment_status);
  return {
    id: order.id,
    order,
    code: getOrderCode(order),
    client: order.client_name || "Sin cliente",
    createdLabel: getOrderCreatedLabel(order, now),
    urgent: isUrgentOrder(order),
    stage,
    title: returned ? "Devuelta" : title,
    returned,
    tone: returned ? "returned" : stage,
    delivery: getOrderDelivery(order, now),
    payment,
    // Before Control de caja there is nothing to collect yet, so the card only mentions a payment that already exists.
    showPaymentOnCard: !["sales", "design", "cancelled"].includes(stage) || payment.tone !== "pending",
  };
}

// What the dark card of an open order says when it was stopped, whoever is looking; null when it goes on.
// - archived: whether it is, for the sections that keep their own archive.
// - returnedBy: { name, section, what } and `reason`, when someone sent it, or a part of it, back.
export function getStoppedSummary(view, { archived = view.order.is_archived, returnedBy = null, reason = "" } = {}) {
  const { order } = view;
  const eyebrow = getOrderStepLabel(order);
  if (order.operational_status === "blocked") {
    return { eyebrow, title: "Orden bloqueada", detail: "Consulta con Administración antes de continuar." };
  }
  if (archived) return { eyebrow, title: "Orden archivada", detail: view.notice };
  if (returnedBy) {
    const { name, section, what = "la orden" } = returnedBy;
    const who = getFirstName(name);
    return { eyebrow: who && who !== section ? `${who}, de ${section}` : section, title: `Devolvió ${what}`, detail: reason || view.notice };
  }
  if (normalizeOrderStatus(order.status) === ORDER_STATUS.CANCELLED) {
    return { eyebrow, title: "Orden cancelada", detail: String(order.cancellation_reason || "").trim() };
  }
  return null;
}

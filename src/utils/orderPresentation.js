// Words and tones of an order that every section shows the same way. The presenter of each section (sellerOrderView.js,
// designerOrderView.js) adds its own notice, buttons and menu.
import { ORDER_STATUS, isPaymentCredit, isPaymentPaid, isPaymentPartial, isUrgentOrder, normalizeOrderStatus } from "./constants.js";
import { buildClientWhatsAppUrl } from "./clientWhatsApp.js";
import { getOrderCode, getOrderCreatedLabel, getOrderDelivery, getOrderStage } from "./orderStage.js";

export const NOTHING_TO_DO = "No tienes que hacer nada por ahora.";

// What is happening once the order leaves Diseño, for whoever is not the one doing it.
export const STAGE_NOTICES = {
  [ORDER_STATUS.IN_PRODUCTION]: "Se está produciendo",
  [ORDER_STATUS.IN_TERMINATION]: "En los últimos detalles",
  [ORDER_STATUS.IN_COMPLETED]: "Lista para entregar",
  [ORDER_STATUS.IN_DELIVERED]: "Entregada al cliente",
  [ORDER_STATUS.CANCELLED]: "Esta orden se canceló",
};

export const getQuoteNotice = (order) => (
  order.production_authorized_at ? "Caja ya autorizó Producción" : "Caja registra el pago"
);

export const getFirstName = (name) => String(name || "").trim().split(/\s+/)[0];

export const isExternalDesign = (order) => order.order_design_type === "EXTERNAL_DESING";

function getPayment(paymentStatus) {
  if (isPaymentPaid(paymentStatus)) return { tone: "paid", label: "Pagado", longLabel: "Pagado" };
  if (isPaymentPartial(paymentStatus)) return { tone: "partial", label: "Parcial", longLabel: "Pago parcial" };
  if (isPaymentCredit(paymentStatus)) return { tone: "credit", label: "Crédito", longLabel: "Crédito" };
  return { tone: "pending", label: "Pendiente", longLabel: "Pago pendiente" };
}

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

// The same two actions as buttons, which stay in sight and say why they do not work.
export function getLinkButton(order) {
  const reason = getLinkReason(order);
  return { key: "copy_link", label: "Enlace", description: "Copiar enlace de seguimiento", icon: "link", disabled: Boolean(reason), reason };
}

export function getWhatsAppButton(order) {
  const action = getWhatsAppAction(order);
  return {
    key: "whatsapp",
    label: "WhatsApp",
    description: "Escribir por WhatsApp",
    icon: "whatsapp",
    href: action?.href,
    disabled: !action,
    reason: action ? "" : "El cliente no tiene un teléfono válido",
  };
}

// The part of the view that does not depend on who is looking.
export function presentOrder(order, { returned = false, now = new Date() } = {}) {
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
    // Before Caja there is nothing to collect yet, so the card only mentions a payment that already exists.
    showPaymentOnCard: !["sales", "design", "cancelled"].includes(stage) || payment.tone !== "pending",
  };
}

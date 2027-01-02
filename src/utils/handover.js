// Handing an order over to its client (ADR 0011): who can do it, when, and what was written about it. The database checks it
// again; this only decides what the screens offer. The same for Entrega, Diseño and the Semi-Administrador.
import { ORDER_STATUS, isOrderStatus, isPaymentDeliveryEligible } from "./constants";
import { getFirstName } from "./orderPresentation";
import { formatMoment } from "./orderStage";
import { formatMoney } from "./money";
import { getNow } from "./serverTime";

export const HANDOVER_COLUMNS = "delivery_confirmations(order_id,assigned_delivery_id,executor_type,executor_name,receiver_type,receiver_name,delivery_comment,confirmed_by,confirmed_at,acknowledged_at)";
export const MAX_PERSON_NAME = 200;
export const MAX_HANDOVER_COMMENT = 500;

const OWNERS = {
  delivery: ["delivery_id"],
  designer: ["designer_id"],
  semi_admin: ["created_by", "seller_id", "designer_id", "delivery_id"],
};
/** Whether the order is of this person to hand over, whatever stage it is in. `role`: the one of their profile. */
export const isOwnToDeliver = (order, { actorId, role }) => Boolean(actorId) && (OWNERS[role] || []).some((column) => order[column] === actorId);

/** Why an order cannot be handed over yet; empty when it can. */
export function getDeliverProblem(order) {
  if (isOrderStatus(order.status, ORDER_STATUS.IN_DELIVERED)) return "Esta orden ya se entregó";
  if (!isOrderStatus(order.status, ORDER_STATUS.IN_COMPLETED)) return "Todavía no llega a Entrega";
  if (order.operational_status === "blocked") return "Esta orden está bloqueada";
  if (order.is_archived || order.is_archived_admin) return "Esta orden está archivada";
  return isPaymentDeliveryEligible(order.payment_status) ? "" : "Falta completar el pago";
}

export const canDeliver = (order, actor) => isOwnToDeliver(order, actor) && !getDeliverProblem(order);

/** The button that hands it over, for whoever can; off, with its reason, when it cannot be yet. */
export function getDeliverAction(order) {
  const reason = getDeliverProblem(order);
  if (isOrderStatus(order.status, ORDER_STATUS.IN_DELIVERED)) return { key: null, label: "Entregada", disabled: true, reason };
  return reason ? { key: null, label: "Entregar", disabled: true, reason } : { key: "deliver", label: "Entregar" };
}

/**
 * What the dark card of an open order says while it waits for its client. `detail`: who else can hand it over. `debt`: its invoice,
 * { code, balance }, to tell the client how much is missing.
 */
export function getDeliverSummary(order, { detail = "", debt = null } = {}) {
  const reason = getDeliverProblem(order);
  if (!reason) return { eyebrow: "Siguiente paso", title: "Entregarla al cliente", detail };
  const eyebrow = "Todavía no se entrega";
  if (isPaymentDeliveryEligible(order.payment_status)) return { eyebrow, title: reason, detail: "" };
  const wait = "Cuando Control de caja lo registre, aquí se activa el botón.";
  return debt?.balance > 0
    ? { eyebrow, title: `Falta pagar ${formatMoney(debt.balance)}`, detail: `De la factura ${debt.code}. ${wait}` }
    : { eyebrow, title: reason, detail: wait };
}

const SECTIONS = { assigned_delivery: ", de Entrega", designer: ", de Diseño", semi_admin: ", Semi-Administrador", admin: ", Administración" };

/**
 * What was written when it was handed over: { name, who, receiver, comment, at, moment, byId, isOutsider, seen }; null if nobody wrote it.
 * `who`: the name with the section. `receiver`: empty in the old ones. `seen`: Entrega already pressed Enterado.
 */
export function getHandover(order, now = getNow()) {
  if (!isOrderStatus(order.status, ORDER_STATUS.IN_DELIVERED)) return null;
  const saved = [order.delivery_confirmations].flat().find(Boolean);
  if (!saved) return null;
  return {
    name: saved.executor_name,
    who: `${saved.executor_name}${SECTIONS[saved.executor_type] || ""}`,
    receiver: saved.receiver_name || (saved.receiver_type === "client" ? "El cliente" : ""),
    comment: saved.delivery_comment || "",
    at: saved.confirmed_at,
    moment: formatMoment(saved.confirmed_at, now),
    byId: saved.confirmed_by,
    // Somebody without an account took it, and `byId` only wrote it down.
    isOutsider: saved.executor_type === "other_person",
    seen: Boolean(saved.acknowledged_at),
  };
}

/** "La entregó Mónica hoy, 10:42 a. m.", for a card; what every section says if nobody wrote it. */
export function describeHandover(order, now = getNow()) {
  const handover = getHandover(order, now);
  return handover ? `La entregó ${getFirstName(handover.name)} ${handover.moment}`.trim() : "Entregada al cliente";
}

const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1);

/** Who, to whom and when, for the dark card of a delivered order: the facts of OrderSummary. `names`: { [profileId]: name }. */
export function getHandoverFacts(order, { names = {}, now = getNow() } = {}) {
  const handover = getHandover(order, now);
  const comment = handover ? handover.comment : String(order.delivery_note || "").trim();
  const moment = handover?.moment || formatMoment(order.delivered_at, now);
  return [
    { label: "Entregó", value: handover?.isOutsider && names[handover.byId] ? `${handover.who}, la marcó ${names[handover.byId]}` : handover?.who },
    { label: "Recibió", value: handover?.receiver },
    { label: "Cuándo", value: moment && capitalize(moment) },
    { label: "Comentario", value: comment },
  ].filter((fact) => fact.value);
}

// One order as Administración sees it: the answer for whoever asks about it, who has it and what it owes. The components only
// draw this.
import { buildClientWhatsAppUrl } from "./clientWhatsApp";
import { ORDER_STATUS, isOrderStatus, isPaymentCredit, isPaymentPaid } from "./constants";
import { getHandover } from "./handover";
import { getRulingInvoice } from "./invoiceRules";
import { formatMoney } from "./money";
import { getDaysStalled } from "./orderAttention";
import { getLinkReason, isExternalDesign, presentOrder } from "./orderPresentation";
import { formatMoment, getOrderCode, getReturnReason, getStoppedWork } from "./orderStage";
import { buildOrderTrackingUrl } from "./orderTrackingUrl";
import { getFileName } from "./productionWork";
import { getHolderId, getHolderIds, getSemiAdminStage, getSender } from "./semiAdminOrderRules";
import { SEMI_ADMIN_STAGES } from "./semiAdminOrderView";
import { getNow } from "./serverTime";

const DAY_MS = 86_400_000;
const STAGE_OF = Object.fromEntries(SEMI_ADMIN_STAGES.map((stage) => [stage.id, stage]));
const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1);
export const countDays = (days) => `${days} ${days === 1 ? "día" : "días"}`;

const isBlocked = (order) => order.operational_status === "blocked";
const isPaidOrCredit = (order) => isPaymentPaid(order.payment_status) || isPaymentCredit(order.payment_status);

const ANSWERS = {
  sales: (order) => `Ya la recibimos. Falta pasarla a ${isExternalDesign(order) ? "Caja" : "Diseño"}.`,
  design: () => "Se está diseñando.",
  quote: (order) => (order.production_authorized_at ? "Ya está aprobada. Falta imprimirla." : "El diseño está listo. Falta el pago."),
  production: (order) => (isOrderStatus(order.status, ORDER_STATUS.IN_TERMINATION) ? "Ya se imprimió. La están terminando." : "Se está imprimiendo."),
  delivery: (order) => (isPaidOrCredit(order) ? "Está lista. Ya puede buscarla." : "Está lista. Falta completar el pago."),
  done: (order, now) => `Se entregó ${formatMoment(getHandover(order, now)?.at || order.delivered_at, now)}`.trim(),
};

/** In what the order is, in one sentence that can be said to the client. */
export function getOrderAnswer(order, now = getNow()) {
  const stage = getSemiAdminStage(order);
  if (!stage) return "Se canceló.";
  return isBlocked(order) ? "Está detenida por ahora." : ANSWERS[stage](order, now);
}

/** "Sale mañana", "Debía salir ayer"; empty when it is over. */
export function getOrderDeadline(view) {
  if (!view.step || view.step === "done") return "";
  const { label, late } = view.delivery;
  if (label === "por definir") return "Sin fecha de entrega";
  return `${late ? "Debía salir" : "Sale"} ${label}`;
}

/** What the order is: the names of its files, or what it says. */
export const getOrderWork = (order) => (order.order_production_files || []).map(getFileName).filter(Boolean).join(", ") || String(order.description || "").trim();

// Producción has one person for each area.
const getMakers = (order, names) => [...new Set((order.order_production_assignments || []).map((item) => names[item.assigned_to]).filter(Boolean))];

/** The name of whoever has it now: a person, or the section while nobody took it. */
function getHolderName(order, stage, sender, names) {
  if (stage === "production") {
    const [first, ...others] = getMakers(order, names);
    return { name: first ? `${first}${others.length ? ` y ${others.length} más` : ""}` : "Producción", isPerson: Boolean(first) };
  }
  const id = sender ? sender.id : getHolderId(order);
  return id ? { name: names[id] || STAGE_OF[sender ? sender.stage : stage].area, isPerson: Boolean(names[id]) } : { name: "Por asignar", isPerson: false };
}

function getHolder(order, stage, { names, invoice, now }) {
  if (!stage) return { name: "Cancelada", text: String(order.cancellation_reason || "").trim() || "Esta orden se canceló", days: 0 };
  if (stage === "done") {
    const handover = getHandover(order, now);
    return handover
      ? { name: handover.name, text: `La entregó ${handover.moment}`, isPerson: true, days: 0 }
      : { name: "Entregada", text: capitalize(formatMoment(order.delivered_at, now)), days: 0 };
  }
  const changedAt = Date.parse(order.status_changed_at);
  const days = Number.isFinite(changedAt) ? Math.max(0, Math.floor((now.getTime() - changedAt) / DAY_MS)) : 0;
  const { area } = STAGE_OF[stage];
  // Caja already did its part, and the order waits for whoever prepared it.
  const sender = getSender(order, invoice);
  const place = sender ? "Falta enviarla a Producción" : `En ${area}`;
  const text = isBlocked(order) ? `Bloqueada en ${area}` : getStoppedWork(order)?.notice || `${place}${days ? ` hace ${countDays(days)}` : ""}`;
  return { ...getHolderName(order, stage, sender, names), text, days, turn: sender ? sender.stage : stage };
}

// What is left to collect once Caja has seen it: the amount if it has an invoice, and if not the state of its payment.
function getDebt(order, stage, invoice) {
  const ruling = getRulingInvoice(invoice);
  if (ruling) return { owes: Number(ruling.balance) > 0, amount: Number(ruling.balance) };
  return { owes: ["production", "delivery", "done"].includes(stage) && !isPaymentPaid(order.payment_status), amount: null };
}

/**
 * `context`: { names, invoice, userId }: { [profileId]: name }, the invoice of the order, or null, and who looks. `isMine`: they
 * have it now or carry it, as whoever designs it or, without one, whoever sells it.
 */
export function presentAdminOrder(order, { names = {}, invoice = null, userId = null, now = getNow() } = {}) {
  const step = getSemiAdminStage(order);
  const returned = Boolean(getReturnReason(order));
  const base = presentOrder(order, { returned, now });
  const isOver = !step || step === "done";
  const { owes, amount } = getDebt(order, step, invoice);
  const view = {
    ...base,
    step,
    title: returned ? "Devuelta" : STAGE_OF[step]?.title || base.title,
    delivery: isOver ? { ...base.delivery, late: false } : base.delivery,
    holder: getHolder(order, step, { names, invoice, now }),
    isMine: Boolean(userId) && [getHolderId(order), order.designer_id || order.seller_id].includes(userId),
    owes,
    debt: amount,
    // The state of the payment is only worth a tag when something is missing.
    paymentTag: owes ? base.payment : null,
    isStalled: getDaysStalled(order, now) > 0,
    isBlocked: isBlocked(order),
    answer: getOrderAnswer(order, now),
    work: getOrderWork(order),
    primary: { key: "view", label: "Administrar" },
  };
  return { ...view, deadline: getOrderDeadline(view) };
}

const PAYMENT_WORDS = { paid: "Pagada", partial: "Pagada en parte", credit: "A crédito", pending: "Sin pagar" };
/** The payment in a word or with its amount, for a window. */
export function describePayment(view, invoice = null) {
  if (view.debt) return `Debe ${formatMoney(view.debt)}`;
  if (["sales", "design"].includes(view.step) && view.payment.tone === "pending") return "Todavía no se cobra";
  if (getRulingInvoice(invoice) && !view.owes) return PAYMENT_WORDS.paid;
  return PAYMENT_WORDS[view.payment.tone];
}

/** Opens WhatsApp with the client and what to say about the order already written; null without a phone. */
export function getTellAction(view) {
  const { order } = view;
  const link = getLinkReason(order) ? "" : ` Puede seguirla aquí: ${buildOrderTrackingUrl(order.tracking_token)}`;
  const when = !view.step || view.step === "done" || view.delivery.late || !order.delivery_date ? "" : ` ${view.deadline}.`;
  const text = `Hola, le escribimos de Neon Print. Sobre su orden ${getOrderCode(order)}: ${view.answer}${when}${link}`;
  const href = buildClientWhatsAppUrl(order.client_contact, text);
  return href ? { key: "tell", label: "Decírselo al cliente", icon: "whatsapp", href } : null;
}

// ---------------------------------------------------------------------------------------------------------------------
// The open order
// ---------------------------------------------------------------------------------------------------------------------
const CHANGES = { sales: "assign_seller", design: "set_designer_assignee", quote: "set_quote_assignee", production: "reassign_production", delivery: "set_delivery_assignee" };

/** The people of the order, for HoldersCard. `keys`: getPossibleActions. `userId`: who looks. `now`: who has the next step. */
export function getAdminHolders(view, names, keys, { userId, now = view.holder.turn } = {}) {
  const { order, step, holder } = view;
  const people = Object.entries(getHolderIds(order))
    .filter(([key, id]) => key !== "design" || id || !isExternalDesign(order))
    .map(([key, id]) => {
      const isMe = Boolean(id) && id === userId;
      return { key, isMe, name: isMe ? "Tú" : id ? names[id] || STAGE_OF[key].area : "", isNow: key === now };
    });
  if (step === "production") people.splice(-1, 0, { key: "production", isMe: false, name: holder.isPerson ? holder.name : "", isNow: true });
  return people.map((person) => ({
    ...person,
    area: STAGE_OF[person.key].area,
    action: keys.has(CHANGES[person.key]) ? { key: CHANGES[person.key], label: "Cambiar" } : null,
  }));
}

/** The words of the dark card. `blockedBy`: who has to solve what stopped it. */
export function getAdminSummary(view) {
  const { order, step, holder, delivery, answer } = view;
  if (!step) return { eyebrow: "Cancelada", title: "Esta orden se canceló", detail: String(order.cancellation_reason || "").trim() };
  if (view.isBlocked) return { eyebrow: "Bloqueada", title: "Nadie la puede trabajar", detail: String(order.blocked_reason_detail || "").trim() };
  if (order.is_archived || order.is_archived_admin) return { eyebrow: "Archivada", title: answer, detail: "" };
  const eyebrow = delivery.late ? "Atrasada" : view.returned ? "Devuelta" : STAGE_OF[step].title;
  if (step === "done") return { eyebrow, title: answer, detail: "" };
  const since = holder.days ? ` hace ${countDays(holder.days)}` : "";
  const toSend = `Caja ya autorizó. Falta que ${holder.isPerson ? holder.name : STAGE_OF[holder.turn].area} la envíe a Producción.`;
  const detail = holder.turn !== step ? toSend : view.returned ? getReturnReason(order) : getStoppedWork(order) ? `${getStoppedWork(order).notice}.` : holder.isPerson ? `La tiene ${holder.name}${since}.` : `Está en ${STAGE_OF[step].area}${since}.`;
  return { eyebrow, title: answer, detail };
}

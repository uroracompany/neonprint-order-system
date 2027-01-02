// The words of an invoice for every section. The components only draw this.
import { ORDER_STATUS, isOrderStatus, isUrgentOrder } from "./constants";
import { describeExpress } from "./expressRules";
import {
  INVOICE_STATUS,
  isChangedAfterCode,
  isFree,
  isInvoiceAuthorized,
  isInvoiceCollectable,
  isInvoiceOpen,
  isPaidRemotely,
  isRegistered,
  isWaitingToPass,
  toInvoiceInput,
} from "./invoiceRules";
import { formatMoney, roundMoney } from "./money";
import { matchesText } from "./orderListFilters";
import { describeMissing } from "./orderRequirements";
import { formatMoment, getMoment, getOrderCode, getOrderStage } from "./orderStage";
import { getNow } from "./serverTime";

const { DRAFT, SENT, PARTIAL, PAID, CREDIT, RETURNED, VOID } = INVOICE_STATUS;

// `tone`: the colour of its tag. `stage`: the one of its card in a list.
const STATUSES = {
  [DRAFT]: { label: "Borrador", tone: "draft", stage: "cancelled" },
  [SENT]: { label: "Por confirmar", tone: "sent", stage: "quote" },
  [PARTIAL]: { label: "Pago parcial", tone: "partial", stage: "sales" },
  [PAID]: { label: "Pagada", tone: "paid", stage: "delivery" },
  [CREDIT]: { label: "A crédito", tone: "credit", stage: "design" },
  [RETURNED]: { label: "Devuelta", tone: "returned", stage: "returned" },
  [VOID]: { label: "Anulada", tone: "draft", stage: "cancelled" },
};
const REGISTERED = { label: "Registrada, falta el pago", short: "Falta el pago", tone: "partial", stage: "sales" };
const CHANGED = { label: "Cambió", tone: "returned", stage: "returned" };
const WAITING = { label: "Pagada, falta algo", tone: "returned", stage: "returned" };
const FREE = { label: "Sin cobro", tone: "credit", stage: "design" };
// The client says it is already paid: whoever confirms it checks that the money arrived.
export const isPaymentClaimed = (invoice) => invoice.status === SENT && !isFree(invoice) && isPaidRemotely(invoice.client_location) && invoice.payment_plan !== "credit";
export function getInvoiceStatus(invoice) {
  if (isChangedAfterCode(invoice)) return CHANGED;
  if (isRegistered(invoice)) return REGISTERED;
  if (isWaitingToPass(invoice)) return WAITING;
  if (isFree(invoice) && [SENT, PAID].includes(invoice.status)) return FREE;
  return STATUSES[invoice.status] || STATUSES[DRAFT];
}

export const PLAN_OPTIONS = [
  { value: "full", label: "Todo" },
  { value: "partial", label: "Una parte" },
  { value: "credit", label: "A crédito" },
];
// What a client that pays by WhatsApp has already done.
export const CLAIM_OPTIONS = [...PLAN_OPTIONS.slice(0, 2), { value: "credit", label: "Pide crédito" }];
export const LOCATION_OPTIONS = [
  { value: "shop", label: "En el local" },
  { value: "whatsapp", label: "Por WhatsApp" },
];
// In the invoice of any order; an express one is always charged.
export const NO_CHARGE = "free";
export const CHARGE_OPTIONS = [...LOCATION_OPTIONS, { value: NO_CHARGE, label: "No se cobra" }];
export const METHOD_OPTIONS = [
  { value: "cash", label: "Efectivo" },
  { value: "card", label: "Tarjeta" },
  { value: "transfer", label: "Transferencia" },
];
const METHOD_WORDS = { cash: "en efectivo", card: "con tarjeta", transfer: "por transferencia", other: "desde Créditos" };
export const getMethodLabel = (method) => METHOD_OPTIONS.find((option) => option.value === method)?.label || "Otro";

export const getInvoiceName = (invoice) => (invoice?.code ? `Factura ${invoice.code}` : "Nueva factura");

// Beside the name of its page: its order and its state.
export function getInvoiceTags(invoice, orderId) {
  const { label, tone } = getInvoiceStatus(invoice);
  return [...(orderId ? [{ label: `Orden ${getOrderCode({ id: orderId })}` }] : []), { label, tone }];
}

export const PRINT_ACTION = { key: "print", label: "Imprimir", icon: "print", plain: true };

/** Control de caja and Administración correct the billing code, or add the one an older invoice does not have. */
export const getCodeAction = (invoice) => ({ key: "code", label: invoice.billing_code ? "Corregir código" : "Agregar código", icon: "edit" });

/** Administración: canCorrectCollected. Whoever confirms it: canCorrectSent. */
export const CORRECT_ACTION = { key: "correct", label: "Corregir factura", icon: "edit" };

/** The order comes back from Producción, while nobody started it. */
export const UNDO_ACTION = { key: "undo", label: "Deshacer confirmación", icon: "back", danger: true };

/** "RD$ 500", or "Devuelto RD$ 500" for what was given back to the client. */
export const formatPayment = ({ amount }) => (Number(amount) < 0 ? `Devuelto ${formatMoney(-amount)}` : formatMoney(amount));

/** Sends it back to whoever wrote it: its designer, or whoever attends an order that has none. */
export const getReturnAction = (invoice) => ({
  key: "return",
  label: invoice.order?.designer_id === invoice.owner_id ? "Devolver a Diseño" : "Devolver a quien la envió",
  icon: "back",
});

/** What has to be received now, as it was agreed with the client. */
export function getAgreedAmount(invoice) {
  if (invoice.status !== SENT) return Number(invoice.balance);
  if (invoice.payment_plan === "full" || !isPaidRemotely(invoice.client_location)) return Number(invoice.total);
  return Number(invoice.planned_amount) || 0;
}

// ---------------------------------------------------------------------------------------------------------------------
// An order that goes to Control de caja with its invoice, for whoever carries it. `canWrite`: canWriteInvoice.
// ---------------------------------------------------------------------------------------------------------------------
const STEPS = { [DRAFT]: "Completar factura", [RETURNED]: "Corregir factura" };
export const getInvoiceStep = (invoice) => ({ key: "invoice", label: STEPS[invoice?.status] || "Crear factura" });

export const getWritingNotice = (invoice) => (invoice ? "Su factura está en borrador" : "Falta su factura");
export const getWritingTitle = (invoice) => (invoice ? "Termina la factura" : "Crea la factura");
export function getCollectingNotice(invoice) {
  if (isInvoiceAuthorized(invoice)) return "Pago confirmado";
  if (isFree(invoice)) return "Espera que Administración la apruebe";
  return isRegistered(invoice) ? "Registrada, falta el pago" : `Espera en Control de caja, factura ${invoice.code}`;
}

/** What keeps a paid order from Producción, and who solves it. `order`: the one of listInvoices, with `missing`. */
export function getWaitingNote(order) {
  if (isOrderStatus(order.status, ORDER_STATUS.IN_DESIGN)) return "Está de vuelta en Diseño. Cuando la completen pasa sola, sin cobrarla otra vez.";
  if (!order.missing?.length) return "No le falta nada: ya puede pasar a Producción.";
  const onlyPeople = order.missing.every((key) => key === "people");
  return `${describeMissing(order.missing)}. ${onlyPeople ? "Lo elige Diseño o Administración" : "Lo completa Diseño"}, y pasa sola.`;
}

// ---------------------------------------------------------------------------------------------------------------------
// The card of the invoice in an order
// ---------------------------------------------------------------------------------------------------------------------
/** What happened last with it, in a line. */
export function getInvoiceNote(invoice) {
  if (invoice.status === RETURNED) return `Control de caja la devolvió: ${invoice.return_reason || "revísala"}`;
  if (isRegistered(invoice)) return `Registrada ${formatMoment(invoice.reviewed_at)}. Falta el pago`;
  if (invoice.status === SENT && invoice.sent_at) return `Enviada a Control de caja ${formatMoment(invoice.sent_at)}`;
  return isInvoiceAuthorized(invoice) && invoice.authorized_at ? `Confirmada ${formatMoment(invoice.authorized_at)}` : "";
}

// ---------------------------------------------------------------------------------------------------------------------
// The list of Control de caja and Administración
// ---------------------------------------------------------------------------------------------------------------------
const isToday = (at) => Boolean(at) && getMoment(at).day === "hoy";
const wasCollectedToday = (invoice) => invoice.status !== VOID && invoice.payments.some((payment) => isToday(payment.received_at));

const CATEGORIES = {
  all: () => true,
  sent: (invoice) => invoice.status === SENT && !isRegistered(invoice),
  registered: isRegistered,
  waiting: isWaitingToPass,
  partial: (invoice) => invoice.status === PARTIAL,
  credit: (invoice) => invoice.status === CREDIT,
  paid: (invoice) => invoice.status === PAID,
  returned: (invoice) => invoice.status === RETURNED,
  void: (invoice) => invoice.status === VOID,
  today: wasCollectedToday,
};
export const INVOICE_LIST = { search: "", category: "all" };

// What waits goes first: the 911, the express, who is in the shop and then WhatsApp, each one by its hour. After them, what was paid and
// could not go on; the rest stays as it came.
function getTurn(invoice) {
  if (isWaitingToPass(invoice)) return 4;
  if (invoice.status !== SENT) return 5;
  if (isUrgentOrder(invoice.order)) return 0;
  if (invoice.order?.express) return 1;
  return isPaidRemotely(invoice.client_location) ? 3 : 2;
}
export const sortInvoices = (invoices) => invoices
  .map((invoice, position) => ({ invoice, turn: getTurn(invoice), at: invoice.status === SENT ? new Date(invoice.sent_at).getTime() : position }))
  .sort((one, other) => one.turn - other.turn || one.at - other.at)
  .map(({ invoice }) => invoice);

export const filterInvoices = (invoices, { search = "", category = "all" }) => invoices.filter((invoice) => (
  CATEGORIES[category](invoice)
  && (!search || matchesText(search, [invoice.client_name, invoice.code, invoice.billing_code, invoice.order_id], invoice.client_phone || ""))
));

export function summarizeInvoices(invoices) {
  const summary = Object.fromEntries(Object.keys(CATEGORIES).map((key) => [key, 0]));
  const debtors = new Set();
  invoices.forEach((invoice) => {
    Object.entries(CATEGORIES).forEach(([key, matches]) => { if (matches(invoice)) summary[key] += 1; });
    if (invoice.status === CREDIT) debtors.add(invoice.client_id || invoice.client_name);
  });
  return { ...summary, debtors: debtors.size };
}

function getHow(invoice) {
  const total = formatMoney(invoice.total);
  if (isFree(invoice) && [SENT, PAID].includes(invoice.status)) return "No se cobra";
  const last = invoice.payments.filter((payment) => Number(payment.amount) > 0).at(-1);
  switch (invoice.status) {
    case SENT: {
      if (!isPaidRemotely(invoice.client_location)) return "Paga en el local";
      if (invoice.payment_plan === "partial") return `Pagó una parte de ${total}`;
      return invoice.payment_plan === "credit" ? "Pide crédito" : "Pagó todo";
    }
    case PARTIAL: return `Queda de ${total}`;
    case CREDIT: return `Debe de ${total}`;
    case PAID: return last ? `Pagó ${METHOD_WORDS[last.method]}` : "Pagada";
    case RETURNED: return "Espera su corrección";
    default: return "Ya no cuenta";
  }
}

/** Where the order of an invoice is. */
export const getOrderPlace = (invoice) => (
  invoice.order ? `Orden ${getOrderStage(invoice.order.status).title.toLowerCase()}` : "Su orden ya no está en el sistema"
);

function getNotice(invoice) {
  const who = invoice.owner_name ? `La envió ${invoice.owner_name}` : "";
  if (invoice.status === SENT && invoice.reviewing_by_name) return `La tiene abierta ${invoice.reviewing_by_name}`;
  if (isChangedAfterCode(invoice)) return `Cambió después de registrarla con el código ${invoice.billing_code}`;
  if (isRegistered(invoice)) return `Código ${invoice.billing_code}${invoice.reviewed_by_name ? `, la registró ${invoice.reviewed_by_name}` : ""}`;
  if (isWaitingToPass(invoice)) return getWaitingNote(invoice.order);
  if (isFree(invoice) && invoice.status === SENT) return `${invoice.free_reason}. ${who}`;
  if (invoice.status === RETURNED) return invoice.return_reason || "Espera su corrección";
  if (invoice.status === VOID) return invoice.void_reason || "Anulada";
  if (invoice.status === SENT) {
    const where = invoice.client_location === "whatsapp" ? `Por WhatsApp${invoice.receipt_reference ? ", con comprobante" : ""}` : "En el local";
    return [invoice.order?.express ? describeExpress(invoice.order.express) : where, who].filter(Boolean).join(". ");
  }
  return getOrderPlace(invoice);
}

/** One invoice for its card and its row. `order`, what the actions receive, is the invoice. `collects`: it is for whoever confirms payments. */
export function presentInvoice(invoice, { collects = false, now = getNow() } = {}) {
  const { label, short = label, tone, stage } = getInvoiceStatus(invoice);
  const isWaiting = isWaitingToPass(invoice);
  // Without a charge, only Administración confirms it.
  const isNext = collects && (isWaiting || (isInvoiceCollectable(invoice) && !isFree(invoice)));
  const actions = { [SENT]: isRegistered(invoice) ? "Confirmar pago" : "Registrar y confirmar", [PARTIAL]: "Cobrar el resto", [CREDIT]: "Registrar pago" };
  const asksCredit = invoice.status === SENT && !getAgreedAmount(invoice);
  return {
    id: invoice.id,
    order: invoice,
    stage: stage === "returned" ? "cancelled" : stage,
    tone: stage,
    code: invoice.code || "Borrador",
    // What OrderMarks reads.
    marks: { urgent: isUrgentOrder(invoice.order), order: invoice.order || {} },
    client: invoice.client_name || "Sin cliente",
    createdLabel: formatMoment(invoice.sent_at || invoice.created_at, now),
    returned: invoice.status === RETURNED,
    status: { label, short, tone },
    amount: formatMoney(asksCredit || [PAID, RETURNED, VOID].includes(invoice.status) ? invoice.total : getAgreedAmount(invoice)),
    how: getHow(invoice),
    notice: getNotice(invoice),
    primary: { key: "view", label: !isNext ? "Ver factura" : isWaiting ? "Ver qué falta" : actions[invoice.status] },
    isNext,
    menu: [
      { key: "view", label: "Ver factura", icon: "eye" },
      ...(collects && invoice.status === SENT ? [getReturnAction(invoice)] : []),
    ],
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// The client's copy
// ---------------------------------------------------------------------------------------------------------------------
/** The message that opens in WhatsApp with the client: the quote before it is sent, and the invoice after. */
export function getInvoiceMessage(invoice) {
  const lines = invoice.items.map((item) => `- ${item.description}: ${formatMoney(item.amount)}`);
  const amounts = [`Total: ${formatMoney(invoice.total)}`];
  if (Number(invoice.discount)) amounts.unshift(`Descuento: ${formatMoney(invoice.discount)}`);
  if (Number(invoice.paid)) amounts.push(`Pagado: ${formatMoney(invoice.paid)}`);
  if (Number(invoice.paid) && Number(invoice.balance)) amounts.push(`Queda: ${formatMoney(invoice.balance)}`);
  const name = isInvoiceOpen(invoice) ? "cotización" : `factura ${invoice.billing_code || invoice.code}`;
  return [`Hola, ${invoice.client_name}. Esta es tu ${name} de Neon Print:`, "", ...lines, "", ...amounts].join("\n");
}

/** The same message, of what is being written. `check`: checkInvoiceDraft. */
export const getQuoteMessage = (order, draft, { total, discount }) => getInvoiceMessage({
  status: DRAFT,
  client_name: order.client_name,
  items: toInvoiceInput(draft).items.map((item) => ({ ...item, amount: roundMoney(item.quantity * item.unit_price) })),
  discount,
  total,
  paid: 0,
});

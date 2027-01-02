// The words of an invoice for every section. The components only draw this.
import { ORDER_STATUS } from "./constants";
import { describeExpress } from "./expressRules";
import { INVOICE_STATUS, isInReview, isInvoiceAuthorized, isInvoiceCollectable, isPaidRemotely } from "./invoiceRules";
import { formatMoney } from "./money";
import { matchesText } from "./orderListFilters";
import { formatMoment, getMoment, getOrderCode, getOrderStage } from "./orderStage";
import { getNow } from "./serverTime";

const { DRAFT, SENT, PARTIAL, PAID, CREDIT, RETURNED, VOID } = INVOICE_STATUS;

// `tone`: the colour of its tag. `stage`: the one of its card in a list.
const STATUSES = {
  [DRAFT]: { label: "Borrador", tone: "draft", stage: "cancelled" },
  [SENT]: { label: "Por cobrar", tone: "sent", stage: "quote" },
  [PARTIAL]: { label: "Pago parcial", tone: "partial", stage: "sales" },
  [PAID]: { label: "Pagada", tone: "paid", stage: "delivery" },
  [CREDIT]: { label: "A crédito", tone: "credit", stage: "design" },
  [RETURNED]: { label: "Devuelta", tone: "returned", stage: "returned" },
  [VOID]: { label: "Anulada", tone: "draft", stage: "cancelled" },
};
// The client says it is already paid: Caja checks that the money arrived.
const CLAIMED = { ...STATUSES[SENT], label: "Por confirmar" };
const IN_REVIEW = { label: "Por revisar", tone: "partial", stage: "sales" };
export const isPaymentClaimed = (invoice) => invoice.status === SENT && isPaidRemotely(invoice.client_location) && invoice.payment_plan !== "credit";
export function getInvoiceStatus(invoice) {
  if (isInReview(invoice)) return IN_REVIEW;
  return isPaymentClaimed(invoice) ? CLAIMED : STATUSES[invoice.status] || STATUSES[DRAFT];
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

/** Caja and Administración correct the billing code, or add the one an older invoice does not have. */
export const getCodeAction = (invoice) => ({ key: "code", label: invoice.billing_code ? "Corregir código" : "Agregar código", icon: "edit" });

/** Administración: canCorrectCollected. Whoever reviews it: canCorrectInReview. */
export const CORRECT_ACTION = { key: "correct", label: "Corregir factura", icon: "edit" };

/** "RD$ 500", or "Devuelto RD$ 500" for what was given back to the client. */
export const formatPayment = ({ amount }) => (Number(amount) < 0 ? `Devuelto ${formatMoney(-amount)}` : formatMoney(amount));

/** Sends it back to whoever wrote it: its designer, or whoever attends an order that has none. */
export const getReturnAction = (invoice) => ({
  key: "return",
  label: invoice.order?.designer_id === invoice.owner_id ? "Devolver a Diseño" : "Devolver a quien la envió",
  icon: "back",
});

/** What Caja has to receive now, as it was agreed with the client. */
export function getAgreedAmount(invoice) {
  if (invoice.status !== SENT) return Number(invoice.balance);
  if (invoice.payment_plan === "full" || !isPaidRemotely(invoice.client_location)) return Number(invoice.total);
  return Number(invoice.planned_amount) || 0;
}

// ---------------------------------------------------------------------------------------------------------------------
// An order that goes to Caja with its invoice, for whoever carries it. `canWrite`: canWriteInvoice.
// ---------------------------------------------------------------------------------------------------------------------
const STEPS = { [DRAFT]: "Completar factura", [RETURNED]: "Corregir factura" };
export const getInvoiceStep = (invoice) => ({ key: "invoice", label: STEPS[invoice?.status] || "Crear factura" });

export const getWritingNotice = (invoice) => (invoice ? "Su factura está en borrador" : "Falta su factura");
export const getWritingTitle = (invoice) => (invoice ? "Termina la factura" : "Crea la factura");
export function getCollectingNotice(invoice) {
  if (isInReview(invoice)) return `Control revisa la factura ${invoice.code}`;
  return isInvoiceAuthorized(invoice) ? "Factura autorizada" : `Caja cobra la factura ${invoice.code}`;
}

// ---------------------------------------------------------------------------------------------------------------------
// The card of the invoice in an order
// ---------------------------------------------------------------------------------------------------------------------
/** What happened last with it, in a line. */
export function getInvoiceNote(invoice) {
  // A returned one that was never reviewed did not reach Caja.
  if (invoice.status === RETURNED) return `${invoice.needs_review ? "Control de facturación" : "Caja"} la devolvió: ${invoice.return_reason || "revísala"}`;
  if (isInReview(invoice)) return `Enviada a Control de facturación ${formatMoment(invoice.sent_at)}`;
  if (invoice.status === SENT && invoice.sent_at) return `Enviada a Caja ${formatMoment(invoice.sent_at)}`;
  return isInvoiceAuthorized(invoice) && invoice.authorized_at ? `Autorizada ${formatMoment(invoice.authorized_at)}` : "";
}

// ---------------------------------------------------------------------------------------------------------------------
// The list of Control, Caja and Administración
// ---------------------------------------------------------------------------------------------------------------------
const isToday = (at) => Boolean(at) && getMoment(at).day === "hoy";
const wasCollectedToday = (invoice) => invoice.status !== VOID && invoice.payments.some((payment) => isToday(payment.received_at));

const CATEGORIES = {
  all: () => true,
  review: isInReview,
  sent: (invoice) => invoice.status === SENT && !isInReview(invoice),
  partial: (invoice) => invoice.status === PARTIAL,
  credit: (invoice) => invoice.status === CREDIT,
  paid: (invoice) => invoice.status === PAID,
  returned: (invoice) => invoice.status === RETURNED,
  void: (invoice) => invoice.status === VOID,
  today: wasCollectedToday,
  reviewed: (invoice) => invoice.status !== VOID && isToday(invoice.reviewed_at),
};
export const INVOICE_LIST = { search: "", category: "all" };

// Who waits in the shop goes first: the express orders, then the others and at last the ones of WhatsApp. Each one by its hour.
const getTurn = (invoice) => (invoice.order?.express ? 0 : isPaidRemotely(invoice.client_location) ? 2 : 1);
export const sortReviews = (invoices) => [
  ...invoices.filter(isInReview).sort((one, other) => getTurn(one) - getTurn(other) || new Date(one.sent_at) - new Date(other.sent_at)),
  ...invoices.filter((invoice) => !isInReview(invoice)),
];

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
  const last = invoice.payments.filter((payment) => Number(payment.amount) > 0).at(-1);
  switch (invoice.status) {
    case SENT: {
      if (!isPaidRemotely(invoice.client_location)) return "Paga en Caja";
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

function getNotice(invoice, { collects, reviews }) {
  const who = invoice.owner_name ? `La envió ${invoice.owner_name}` : "";
  if (isInReview(invoice) && invoice.reviewing_by_name) return `La revisa ${invoice.reviewing_by_name}`;
  if (isInReview(invoice) && collects) return "Espera en Control de facturación";
  if (reviews && invoice.status === SENT && !isInReview(invoice)) return [`Código ${invoice.billing_code}`, invoice.reviewed_by_name && `la revisó ${invoice.reviewed_by_name}`].filter(Boolean).join(", ");
  if (invoice.status === RETURNED) return invoice.return_reason || "Espera su corrección";
  if (invoice.status === VOID) return invoice.void_reason || "Anulada";
  if (invoice.status === SENT) {
    const where = invoice.client_location === "whatsapp" ? `Por WhatsApp${invoice.receipt_reference ? ", con comprobante" : ""}` : "En el local";
    return [invoice.order?.express ? describeExpress(invoice.order.express) : where, who].filter(Boolean).join(". ");
  }
  if (invoice.order?.status === ORDER_STATUS.IN_QUOTE) return invoice.order.express ? "Espera a Diseño para pasar a Producción" : "Espera que la envíen a Producción";
  return invoice.order ? `Orden ${getOrderStage(invoice.order.status).title.toLowerCase()}` : "Su orden ya no está en el sistema";
}

/** An express invoice is collected in the list, with its own window. */
export const isExpressToCollect = (invoice) => invoice.status === SENT && !isInReview(invoice) && Boolean(invoice.order?.express);

/** One invoice for its card and its row. `order`, what the actions receive, is the invoice. `collects`: it is for Caja; `reviews`: for Control. */
export function presentInvoice(invoice, { collects = false, reviews = false, now = getNow() } = {}) {
  const { label, tone, stage } = getInvoiceStatus(invoice);
  const canCollect = collects && isInvoiceCollectable(invoice);
  const canReview = reviews && isInReview(invoice);
  const collectsHere = canCollect && isExpressToCollect(invoice);
  const actions = { [SENT]: collectsHere ? "Cobrar" : isPaymentClaimed(invoice) ? "Confirmar pago" : "Revisar y cobrar", [PARTIAL]: "Cobrar el resto", [CREDIT]: "Registrar pago" };
  const asksCredit = invoice.status === SENT && !getAgreedAmount(invoice);
  return {
    id: invoice.id,
    order: invoice,
    stage: stage === "returned" ? "cancelled" : stage,
    tone: stage,
    code: invoice.code || "Borrador",
    client: invoice.client_name || "Sin cliente",
    createdLabel: formatMoment(invoice.sent_at || invoice.created_at, now),
    returned: invoice.status === RETURNED,
    status: { label, tone },
    amount: formatMoney(asksCredit || [PAID, RETURNED, VOID].includes(invoice.status) ? invoice.total : getAgreedAmount(invoice)),
    how: getHow(invoice),
    notice: getNotice(invoice, { collects, reviews }),
    primary: { key: collectsHere ? "collect" : "view", label: canReview ? "Revisar" : canCollect ? actions[invoice.status] : "Ver factura" },
    isNext: canReview || canCollect,
    menu: [
      { key: "view", label: "Ver factura", icon: "eye" },
      ...((collects || reviews) && invoice.status === SENT ? [getReturnAction(invoice)] : []),
    ],
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// The client's copy
// ---------------------------------------------------------------------------------------------------------------------
/** The message that opens in WhatsApp with the client. */
export function getInvoiceMessage(invoice) {
  const lines = invoice.items.map((item) => `- ${item.description}: ${formatMoney(item.amount)}`);
  const amounts = [`Total: ${formatMoney(invoice.total)}`];
  if (Number(invoice.discount)) amounts.unshift(`Descuento: ${formatMoney(invoice.discount)}`);
  if (Number(invoice.paid)) amounts.push(`Pagado: ${formatMoney(invoice.paid)}`);
  if (Number(invoice.paid) && Number(invoice.balance)) amounts.push(`Queda: ${formatMoney(invoice.balance)}`);
  return [`Hola, ${invoice.client_name}. Esta es tu factura ${invoice.billing_code || invoice.code} de Neon Print:`, "", ...lines, "", ...amounts].join("\n");
}

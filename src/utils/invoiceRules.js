// What can be done with the invoice of an order (ADR 0009 and 0023). The database checks it again; this only decides what the
// screens offer.
import { ORDER_STATUS, PAYMENT_STATUS, isOrderStatus, isOrderStatusIn, normalizePaymentStatus } from "./constants";
import { formatAmount, parseMoney, roundMoney } from "./money";

export const INVOICE_STATUS = {
  DRAFT: "draft",
  SENT: "sent",
  PARTIAL: "partial",
  PAID: "paid",
  CREDIT: "credit",
  RETURNED: "returned",
  VOID: "void",
};
const { DRAFT, SENT, PARTIAL, PAID, CREDIT, RETURNED, VOID } = INVOICE_STATUS;

const isOneOf = (invoice, statuses) => Boolean(invoice) && statuses.includes(invoice.status);

// Still in the hands of whoever writes it.
export const isInvoiceOpen = (invoice) => isOneOf(invoice, [DRAFT, RETURNED]);
// Control de caja confirmed the payment, whole or in part, or gave the credit.
export const isInvoiceAuthorized = (invoice) => isOneOf(invoice, [PARTIAL, PAID, CREDIT]);
export const isInvoiceCollectable = (invoice) => isOneOf(invoice, [SENT, PARTIAL, CREDIT]);
// Its code of the other system is saved, and the payment comes later.
export const isRegistered = (invoice) => isOneOf(invoice, [SENT]) && Boolean(invoice.billing_code && invoice.reviewed_at);
// It charges something else since it was registered: whoever confirms it has to change it in the other system too.
export const isChangedAfterCode = (invoice) => isOneOf(invoice, [SENT]) && Boolean(invoice.billing_code) && !invoice.reviewed_at;
// A warranty or a gift: nothing is charged, and Administración approves it.
export const isFree = (invoice) => Boolean(invoice?.free_reason);

const isOpenOrder = (order) => Boolean(order) && order.operational_status !== "blocked" && !order.is_archived && !order.is_archived_admin;
// Paid, and something keeps it from Producción.
export const isWaitingToPass = (invoice) => isInvoiceAuthorized(invoice) && Boolean(invoice.order)
  && isOrderStatusIn(invoice.order.status, [ORDER_STATUS.IN_DESIGN, ORDER_STATUS.IN_QUOTE]);
// While nobody started it. `isAdmin`: what was approved without charging is only undone by Administración.
export const canUndoConfirmation = (invoice, { isAdmin = false } = {}) => isInvoiceAuthorized(invoice) && isOpenOrder(invoice.order)
  && isOrderStatusIn(invoice.order.status, [ORDER_STATUS.IN_QUOTE, ORDER_STATUS.IN_PRODUCTION]) && !invoice.order.is_started && (isAdmin || !isFree(invoice));

const hasNoPayment = (order) => normalizePaymentStatus(order.payment_status) === PAYMENT_STATUS.PENDING;

/** The invoice that rules an order once it was sent; null before that, and for an old order that never had one. */
export const getRulingInvoice = (invoice) => (invoice && !isInvoiceOpen(invoice) && invoice.status !== VOID ? invoice : null);

const isOfDesigner = (order, actorId) => Boolean(actorId) && order?.designer_id === actorId && isOpenOrder(order) && !order.is_archived_designer;

/** Its designer writes the invoice of an order, while it is in Diseño and was not paid. */
export const canWriteInvoice = (order, invoice, actorId) => isOfDesigner(order, actorId) && hasNoPayment(order)
  && (!invoice || isInvoiceOpen(invoice)) && isOrderStatus(order.status, ORDER_STATUS.IN_DESIGN);

/** Its designer takes the order back to change it, while nobody confirmed it. */
export const canTakeBack = (order, invoice, actorId) => isOfDesigner(order, actorId) && isOneOf(invoice, [SENT])
  && isOrderStatus(order.status, ORDER_STATUS.IN_QUOTE);

// While nobody confirmed it, whoever wrote it, or has the order now (`canWrite`), can still void it.
export const canVoidInvoice = (invoice, { actorId, canWrite }) => (
  isOneOf(invoice, [DRAFT, SENT, RETURNED]) && Boolean(canWrite || (actorId && invoice.owner_id === actorId))
);

// Administración also voids one with payments, while the order waits to go to Producción.
export const canAdminVoidInvoice = (invoice) => {
  if (!invoice || [DRAFT, VOID, CREDIT].includes(invoice.status)) return false;
  return !isInvoiceAuthorized(invoice) || (Boolean(invoice.order) && isOrderStatus(invoice.order.status, ORDER_STATUS.IN_QUOTE));
};

// Administración corrects what was already collected, without collecting it again (ADR 0018).
export const canCorrectCollected = (invoice) => isInvoiceAuthorized(invoice) && !isFree(invoice) && Boolean(invoice.order)
  && !isOrderStatus(invoice.order.status, ORDER_STATUS.CANCELLED) && invoice.order.operational_status !== "blocked";

// The billing code is written before the payment or with it; afterwards it is only corrected.
export const canChangeBillingCode = (invoice) => isInvoiceAuthorized(invoice) && !isFree(invoice);
export const MAX_BILLING_CODE = 40;

// Paid by WhatsApp: whoever attends the client says how much and brings the photo. In the shop only Control de caja knows.
export const isPaidRemotely = (location) => location === "whatsapp";

// A wrong price is corrected before it is confirmed, unless the client already paid that amount.
export const canCorrectSent = (invoice) => isOneOf(invoice, [SENT]) && !isFree(invoice)
  && (!isPaidRemotely(invoice.client_location) || invoice.payment_plan === "credit");

// Once it was sent, its designer can still change the work, as long as nothing is left missing.
export const canCompleteInvoicedOrder = (order, invoice, actorId) => Boolean(
  actorId
  && getRulingInvoice(invoice)
  && order.designer_id === actorId
  && isOrderStatus(order.status, ORDER_STATUS.IN_QUOTE)
  && !order.is_archived
  && !order.is_archived_designer
  && order.operational_status !== "blocked"
);

// ---------------------------------------------------------------------------------------------------------------------
// The invoice while it is written
// ---------------------------------------------------------------------------------------------------------------------
let lineCount = 0;
export const newInvoiceLine = (line = {}) => {
  lineCount += 1;
  return { key: `line-${lineCount}`, description: "", quantity: "1", price: "", ...line };
};

// The work of the order in one line, as long as the database takes it.
export const MAX_LINE_TEXT = 300;
const getWorkLine = (order) => String(order?.description || "").split("\n").map((text) => text.trim()).filter(Boolean)
  .reduce((all, text) => (all ? `${all}${/[.,;:!?]$/.test(all) ? " " : ", "}${text}` : text), "").slice(0, MAX_LINE_TEXT);

/** What the form starts with. `invoice`: the saved one, with its items; null for a new one, which starts with the work of `order`. */
export function getInvoiceDraft(invoice, order) {
  const items = invoice?.items?.length ? invoice.items : [null];
  return {
    lines: items.map((item) => newInvoiceLine(item ? {
      description: item.description,
      quantity: formatAmount(Number(item.quantity)),
      price: Number(item.unit_price) ? formatAmount(Number(item.unit_price)) : "",
    } : { description: getWorkLine(order) })),
    discount: Number(invoice?.discount) && !isFree(invoice) ? formatAmount(Number(invoice.discount)) : "",
    plan: invoice?.payment_plan || "full",
    amount: Number(invoice?.planned_amount) ? formatAmount(Number(invoice.planned_amount)) : "",
    location: invoice?.client_location || "shop",
    note: invoice?.note || "",
    receiptId: invoice?.receipt_file_id || null,
    isFree: isFree(invoice),
    freeReason: invoice?.free_reason || "",
  };
}

const isBlankLine = (line) => !line.description.trim() && !line.price.trim();

export function getLineAmount(line) {
  const quantity = parseMoney(line.quantity);
  const price = parseMoney(line.price);
  return quantity === null || price === null ? null : roundMoney(quantity * price);
}

/**
 * The amounts of what is written and what is missing to send it: { total, subtotal, discount, now, left, problem, field }.
 * `badNumber`: something written is not an amount, so not even a draft can be saved. `hasReceipt`: the photo of the payment.
 */
export function checkInvoiceDraft(draft, { hasClient, hasReceipt = false }) {
  const lines = draft.lines.filter((line) => !isBlankLine(line));
  const amounts = lines.map(getLineAmount);
  const discount = parseMoney(draft.discount);
  const { plan } = draft;
  const isRemote = isPaidRemotely(draft.location) && !draft.isFree;
  const saysAmount = isRemote && plan === "partial";
  const planned = saysAmount ? parseMoney(draft.amount) : 0;
  const subtotal = roundMoney(amounts.reduce((sum, amount) => sum + (amount || 0), 0));
  const total = draft.isFree ? 0 : Math.max(roundMoney(subtotal - (discount || 0)), 0);
  const now = isRemote && plan === "full" ? total : Math.min(planned || 0, total);
  const amountsOf = { subtotal, discount: discount || 0, total, now, left: roundMoney(total - now) };
  const answer = (field, problem, badNumber = false) => ({ ...amountsOf, field, problem, badNumber });

  if (amounts.includes(null)) return answer("lines", "Revisa las cantidades y los precios", true);
  if (discount === null) return answer("discount", "Revisa el descuento", true);
  if (planned === null) return answer("amount", "Revisa el monto que pagó", true);
  if (!lines.length) return answer("lines", "Agrega lo que se va a cobrar");
  if (lines.some((line) => !line.description.trim())) return answer("lines", "Falta la descripción de una línea");
  if (lines.some((line) => !parseMoney(line.quantity))) return answer("lines", "Falta la cantidad de una línea");
  if (draft.isFree) return answer("free", draft.freeReason.trim() ? "" : "Falta decir por qué no se cobra");
  if (subtotal === 0) return answer("lines", "Falta el precio");
  if (discount >= subtotal) return answer("discount", "El descuento no puede ser mayor que los productos");
  if (!isRemote) return answer("", "");
  if (saysAmount && (!planned || planned >= total)) return answer("amount", planned ? "Si pagó todo, elige Todo" : "Falta el monto que pagó");
  if (plan === "credit" && !hasClient) return answer("plan", "Para pedir crédito, la orden necesita un cliente registrado");
  if (plan !== "credit" && !hasReceipt) return answer("receipt", "Falta la foto del comprobante de pago");
  return answer("", "");
}

/** What the database receives. Nothing about the payment of a client that pays in the shop, or that does not pay. */
export function toInvoiceInput(draft) {
  const isRemote = isPaidRemotely(draft.location) && !draft.isFree;
  const plan = isRemote ? draft.plan : "full";
  return {
    items: draft.lines.filter((line) => !isBlankLine(line)).map((line) => ({
      description: line.description.trim(),
      quantity: parseMoney(line.quantity),
      unit_price: parseMoney(line.price),
    })),
    discount: draft.isFree ? 0 : parseMoney(draft.discount),
    payment_plan: plan,
    planned_amount: plan === "partial" ? parseMoney(draft.amount) || null : null,
    client_location: isRemote ? draft.location : "shop",
    free_reason: draft.isFree ? draft.freeReason.trim() || null : null,
    note: draft.note.trim() || null,
    receipt_file_id: isRemote && plan !== "credit" ? draft.receiptId : null,
  };
}

/**
 * The correction of an invoice that was sent or confirmed: { input: { items, discount }, total, left, refund, problem }. `draft`: the one of
 * getInvoiceDraft, with `reason` and `refundMethod`.
 */
export function checkCorrection(invoice, draft) {
  // The payment is already made: only what it charges is checked.
  const read = (written) => toInvoiceInput({ ...written, location: "shop" });
  const { total, badNumber, ...check } = checkInvoiceDraft({ ...draft, location: "shop" }, { hasClient: true });
  const { items, discount } = read(draft);
  const before = read(getInvoiceDraft(invoice));
  const paid = Number(invoice.paid);
  const left = Math.max(roundMoney(total - paid), 0);
  const refund = badNumber || !total ? 0 : Math.max(roundMoney(paid - total), 0);
  let { problem } = check;
  if (!problem && JSON.stringify([items, discount]) === JSON.stringify([before.items, before.discount])) problem = "Todavía no cambias nada";
  else if (!problem && left > 0 && invoice.status !== CREDIT && isOrderStatus(invoice.order?.status, ORDER_STATUS.IN_DELIVERED)) {
    problem = "La orden ya se entregó: cobra la diferencia en otra orden";
  } else if (!problem && !draft.reason.trim()) problem = "Escribe por qué se corrige";
  else if (!problem && refund > 0 && !draft.refundMethod) problem = "Elige cómo se le devuelve el dinero";
  return { input: { items, discount }, total, left, refund, problem };
}

// ---------------------------------------------------------------------------------------------------------------------
// The payment while Control de caja writes it
// ---------------------------------------------------------------------------------------------------------------------
/** The ways to pay what is left. The rest goes to credit only when the order is already being made. */
export function getCollectModes(invoice) {
  if (isFree(invoice)) return ["full"];
  if (invoice.status === SENT) return ["full", "partial", "credit"];
  const isBeingMade = invoice.order && ![ORDER_STATUS.IN_QUOTE, ORDER_STATUS.IN_DELIVERED, ORDER_STATUS.CANCELLED]
    .some((status) => isOrderStatus(invoice.order.status, status));
  return invoice.status === PARTIAL && isBeingMade ? ["full", "partial", "credit"] : ["full", "partial"];
}

/**
 * In the shop nothing is chosen for Control de caja, unless there is one way to pay; by WhatsApp it starts with what the client said
 * to have paid, and an express order with everything.
 */
export function getPaymentDraft(invoice) {
  const isFirst = invoice.status === SENT;
  const isRemote = isPaidRemotely(invoice.client_location);
  const isWhole = isFree(invoice) || (isFirst && Boolean(invoice.order?.express));
  return {
    code: invoice.billing_code || "",
    mode: isFirst && isRemote ? invoice.payment_plan : isWhole ? "full" : "",
    amount: isFirst && Number(invoice.planned_amount) ? formatAmount(Number(invoice.planned_amount)) : "",
    method: isFirst && isRemote ? "transfer" : "",
    reference: "",
    receipt: null,
  };
}

/**
 * { receives, left, problem, badAmount, needsClient, needsCode, needsMethod, needsReceipt } of the payment that is written.
 * What a client pays by WhatsApp always has its photo; the one of the first payment comes with the invoice.
 */
export function checkPaymentDraft(invoice, draft) {
  const balance = Number(invoice.balance);
  const written = draft.mode === "full" ? balance : parseMoney(draft.amount);
  const receives = Math.min(written || 0, balance);
  const needsClient = draft.mode === "credit" && !(invoice.client_id || invoice.order?.client_id);
  const isFirst = invoice.status === SENT;
  const needsCode = isFirst && !isFree(invoice);
  const needsMethod = !isFree(invoice) && (draft.mode !== "credit" || receives > 0);
  const needsReceipt = needsMethod && draft.method === "transfer" && isPaidRemotely(invoice.client_location) && !(isFirst && invoice.receipt_file_id);
  let problem = "";
  if (needsCode && !draft.code.trim()) problem = "Escribe el código de facturación";
  else if (isChangedAfterCode(invoice)) problem = "La factura cambió: guarda primero su código";
  else if (!isFirst && !invoice.billing_code) problem = "Agrega primero el código de facturación";
  else if (!draft.mode) problem = "Elige cuánto paga";
  else if (written === null) problem = "Revisa el monto recibido";
  else if (draft.mode === "partial" && !written) problem = "Escribe el monto recibido";
  else if (draft.mode !== "full" && written >= balance) problem = "Si paga todo lo que queda, elige Todo";
  else if (needsClient) problem = "Para dar crédito, la orden necesita un cliente registrado";
  else if (needsMethod && !draft.method) problem = "Elige la forma de pago";
  else if (needsReceipt && !draft.receipt) problem = "Falta la foto del comprobante de pago";
  const badAmount = ["partial", "credit"].includes(draft.mode) && (written === null || written >= balance);
  return { receives, left: roundMoney(balance - receives), problem, badAmount, needsClient, needsCode, needsMethod, needsReceipt };
}

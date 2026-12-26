// What can be done with the invoice of an order (ADR 0009). The database checks it again; this only decides what the screens
// offer. An order without an invoice, or with the switch off, follows the flow of always.
import { ORDER_STATUS, PAYMENT_STATUS, isOrderStatus, normalizePaymentStatus } from "./constants";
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
// Caja already collected it, whole or in part, or gave the credit.
export const isInvoiceAuthorized = (invoice) => isOneOf(invoice, [PARTIAL, PAID, CREDIT]);
export const isInvoiceCollectable = (invoice) => isOneOf(invoice, [SENT, PARTIAL, CREDIT]);

const hasNoPayment = (order) => normalizePaymentStatus(order.payment_status) === PAYMENT_STATUS.PENDING;

/** The invoice that rules an order in Caja or after it; null when the order follows the flow of always. */
export const getRulingInvoice = (invoice) => (invoice && !isInvoiceOpen(invoice) && invoice.status !== VOID ? invoice : null);

/**
 * Whoever has the order writes its invoice: the designer while it is in Diseño, or whoever created an order whose client brought
 * the design. `enabled`: the switch of Administración.
 */
export function canWriteInvoice(order, invoice, { enabled, actorId }) {
  if (!enabled || !actorId || !order || !hasNoPayment(order)) return false;
  if (invoice && !isInvoiceOpen(invoice)) return false;
  if (order.is_archived || order.is_archived_admin || order.operational_status === "blocked") return false;
  if (isOrderStatus(order.status, ORDER_STATUS.IN_DESIGN)) return order.designer_id === actorId && !order.is_archived_designer;
  return isOrderStatus(order.status, ORDER_STATUS.PENDING)
    && order.order_design_type === "EXTERNAL_DESING"
    && (order.seller_id || order.created_by) === actorId;
}

// While Caja has not collected anything, whoever wrote it, or has the order now (`canWrite`), can still take it back.
export const canVoidInvoice = (invoice, { actorId, canWrite }) => (
  isOneOf(invoice, [DRAFT, SENT, RETURNED]) && Boolean(canWrite || (actorId && invoice.owner_id === actorId))
);

// Administración also voids one with payments, while the order is still in Caja.
export const canAdminVoidInvoice = (invoice) => {
  if (!invoice || [DRAFT, VOID, CREDIT].includes(invoice.status)) return false;
  return !isInvoiceAuthorized(invoice) || (Boolean(invoice.order) && isOrderStatus(invoice.order.status, ORDER_STATUS.IN_QUOTE));
};

// The assigned designer finishes the work while Caja collects.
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
const getWorkLine = (order) => String(order?.description || "").split("\n").map((text) => text.trim()).filter(Boolean).join(", ").slice(0, MAX_LINE_TEXT);

/** What the form starts with. `invoice`: the saved one, with its items; null for a new one, which starts with the work of `order`. */
export function getInvoiceDraft(invoice, order) {
  const items = invoice?.items?.length ? invoice.items : [null];
  return {
    lines: items.map((item) => newInvoiceLine(item ? {
      description: item.description,
      quantity: formatAmount(Number(item.quantity)),
      price: Number(item.unit_price) ? formatAmount(Number(item.unit_price)) : "",
    } : { description: getWorkLine(order) })),
    discount: Number(invoice?.discount) ? formatAmount(Number(invoice.discount)) : "",
    plan: invoice?.payment_plan || "full",
    amount: Number(invoice?.planned_amount) ? formatAmount(Number(invoice.planned_amount)) : "",
    location: invoice?.client_location || "shop",
    note: invoice?.note || "",
    receiptId: invoice?.receipt_file_id || null,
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
 * `badNumber`: something written is not an amount, so not even a draft can be saved.
 */
export function checkInvoiceDraft(draft, { hasClient }) {
  const lines = draft.lines.filter((line) => !isBlankLine(line));
  const amounts = lines.map(getLineAmount);
  const discount = parseMoney(draft.discount);
  const planned = draft.plan === "full" ? 0 : parseMoney(draft.amount);
  const subtotal = roundMoney(amounts.reduce((sum, amount) => sum + (amount || 0), 0));
  const total = Math.max(roundMoney(subtotal - (discount || 0)), 0);
  const now = draft.plan === "full" ? total : Math.min(planned || 0, total);
  const amountsOf = { subtotal, discount: discount || 0, total, now, left: roundMoney(total - now) };
  const answer = (field, problem, badNumber = false) => ({ ...amountsOf, field, problem, badNumber });

  if (amounts.includes(null)) return answer("lines", "Revisa las cantidades y los precios", true);
  if (discount === null) return answer("discount", "Revisa el descuento", true);
  if (planned === null) return answer("amount", "Revisa el monto que paga ahora", true);
  if (!lines.length) return answer("lines", "Agrega lo que se va a cobrar");
  if (lines.some((line) => !line.description.trim())) return answer("lines", "Falta la descripción de una línea");
  if (lines.some((line) => !parseMoney(line.quantity))) return answer("lines", "Falta la cantidad de una línea");
  if (subtotal === 0) return answer("lines", "Falta el precio");
  if (discount >= subtotal) return answer("discount", "El descuento no puede ser mayor que los productos");
  if (draft.plan === "partial" && (!planned || planned >= total)) return answer("amount", planned ? "Lo que paga ahora debe ser menor que el total" : "Falta el monto que paga ahora");
  if (draft.plan === "credit" && planned >= total) return answer("amount", "Lo que paga ahora debe ser menor que el total");
  if (draft.plan === "credit" && !hasClient) return answer("plan", "Para dar crédito, la orden necesita un cliente registrado");
  return answer("", "");
}

/** What the database receives. */
export const toInvoiceInput = (draft) => ({
  items: draft.lines.filter((line) => !isBlankLine(line)).map((line) => ({
    description: line.description.trim(),
    quantity: parseMoney(line.quantity),
    unit_price: parseMoney(line.price),
  })),
  discount: parseMoney(draft.discount),
  payment_plan: draft.plan,
  planned_amount: draft.plan === "full" ? null : parseMoney(draft.amount) || null,
  client_location: draft.location,
  note: draft.note.trim() || null,
  receipt_file_id: draft.location === "whatsapp" ? draft.receiptId : null,
});

// ---------------------------------------------------------------------------------------------------------------------
// The payment while Caja writes it
// ---------------------------------------------------------------------------------------------------------------------
/** The ways to pay what is left. The rest goes to credit only when the order is already being made. */
export function getCollectModes(invoice) {
  if (invoice.status === SENT) return ["full", "partial", "credit"];
  const isBeingMade = invoice.order && ![ORDER_STATUS.IN_QUOTE, ORDER_STATUS.IN_DELIVERED, ORDER_STATUS.CANCELLED]
    .some((status) => isOrderStatus(invoice.order.status, status));
  return invoice.status === PARTIAL && isBeingMade ? ["full", "partial", "credit"] : ["full", "partial"];
}

export function getPaymentDraft(invoice) {
  const isFirst = invoice.status === SENT;
  return {
    mode: isFirst ? invoice.payment_plan : "full",
    amount: isFirst && Number(invoice.planned_amount) ? formatAmount(Number(invoice.planned_amount)) : "",
    method: invoice.client_location === "whatsapp" ? "transfer" : "cash",
    reference: "",
    fiscal: invoice.fiscal_number || "",
  };
}

/** { receives, left, problem, needsClient, needsMethod } of the payment that is written. */
export function checkPaymentDraft(invoice, draft) {
  const balance = Number(invoice.balance);
  const written = draft.mode === "full" ? balance : parseMoney(draft.amount);
  const receives = Math.min(written || 0, balance);
  const needsClient = draft.mode === "credit" && !(invoice.client_id || invoice.order?.client_id);
  let problem = "";
  if (written === null) problem = "Revisa el monto recibido";
  else if (draft.mode === "partial" && !written) problem = "Escribe el monto recibido";
  else if (draft.mode !== "full" && written >= balance) problem = "Si paga todo lo que queda, elige Todo";
  else if (needsClient) problem = "Para dar crédito, la orden necesita un cliente registrado";
  return { receives, left: roundMoney(balance - receives), problem, needsClient, needsMethod: draft.mode !== "credit" || receives > 0 };
}

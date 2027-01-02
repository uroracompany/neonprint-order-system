// The clients that owe something, as Control de caja sees them: grouped, filtered and in words. The components only draw this.
import { formatPhoneForDisplay } from "./clients";
import { buildClientWhatsAppUrl } from "./clientWhatsApp";
import { compareCreditClientUrgency, formatCreditAge, getCreditAgeDays, getCreditAgingTone, getOldestOpenIssuedAt } from "./creditAging";
import { formatMoney } from "./money";
import { matchesText } from "./orderListFilters";
import { getMoment, getOrderCode, getOrderStage } from "./orderStage";
import { canSettleCredit, isOpenCreditReceivable } from "./quoteCreditWorkspace";
import { getNow } from "./serverTime";

const NO_BALANCES = {};
export const countInvoices = (count) => `${count} ${count === 1 ? "factura" : "facturas"}`;
const getTime = (item) => new Date(item.creditIssuedAt || 0).getTime();
const getInvoiceClient = (item) => item.client || { id: item.client_id, name: item.clientName, phone: item.clientPhone };

export const isReminderDue = (reminder, now) => Boolean(reminder)
  && (reminder.status === "due" || new Date(reminder.remind_at).getTime() <= now);

/**
 * The invoices of each client: { id, client, invoices, open, settleable, closed, oldestOpenIssuedAt, reminder, isDue }, first the
 * ones that must be called today and then the oldest debts.
 * - reminders: the ones not attended yet; the client has the one that all of Control de caja shares. now: the time, in milliseconds.
 */
export function groupCreditClients(rows, reminders, now = getNow().getTime()) {
  const shared = new Map(reminders.filter((item) => item.visibility_scope === "cashier_shared").map((item) => [item.client_id, item]));
  const byClient = new Map();
  rows.forEach((item) => {
    if (!item.client_id) return;
    if (!byClient.has(item.client_id)) byClient.set(item.client_id, []);
    byClient.get(item.client_id).push(item);
  });
  return [...byClient].map(([id, unsorted]) => {
    const invoices = unsorted.sort((a, b) => getTime(b) - getTime(a));
    const open = invoices.filter(isOpenCreditReceivable);
    const reminder = shared.get(id) || null;
    return {
      id,
      client: { ...getInvoiceClient(invoices[0]), id },
      invoices,
      open,
      settleable: open.filter(canSettleCredit),
      closed: invoices.filter((item) => !isOpenCreditReceivable(item)),
      oldestOpenIssuedAt: getOldestOpenIssuedAt(open),
      reminder,
      isDue: open.length > 0 && isReminderDue(reminder, now),
    };
  }).sort((a, b) => compareCreditClientUrgency(a, b, { isDue: (group) => group.isDue }));
}

// What the list shows at first. `stat`: the counter that was pressed.
export const CREDIT_LIST = { search: "", category: "open", stat: null };

const MATCHES = {
  open: (group) => group.open.length > 0,
  due: (group) => group.isDue,
  clear: (group) => group.open.length === 0,
  settled: (group) => group.closed.length > 0,
  all: () => true,
};

// The search finds a client by any of its invoices.
export function filterCreditClients(groups, { search = "", category = "all" }) {
  const matches = MATCHES[category] || MATCHES.all;
  return groups.filter((group) => matches(group) && (!search || matchesText(
    search,
    [group.client.name, ...group.invoices.flatMap((item) => [item.clientName, item.invoiceNumber, item.order_id])],
    [group.client.phone, group.invoices[0].clientPhone].filter(Boolean).join(" "),
  )));
}

export const summarizeCredits = (groups) => ({
  clients: groups.filter(MATCHES.open).length,
  invoices: groups.reduce((total, group) => total + group.open.length, 0),
  due: groups.filter(MATCHES.due).length,
  settled: groups.reduce((total, group) => total + group.closed.filter((item) => item.status === "resolved").length, 0),
  clear: groups.filter(MATCHES.clear).length,
  all: groups.length,
});

// "ayer", "hoy, 9:00 a. m." or "28 dic": the time only matters today.
function getReminderDay(reminder, now) {
  const { day, time } = getMoment(reminder.remind_at, new Date(now));
  return day === "hoy" ? `${day}, ${time}` : day;
}

// What the reminder of the client says: { tone, text }.
function getReminderNotice({ open, isDue, reminder }, now = getNow().getTime()) {
  if (!open.length) return { tone: "delivery", text: "Está al día" };
  if (!reminder) return { tone: "cancelled", text: "Sin recordatorio" };
  const day = getReminderDay(reminder, now);
  return isDue ? { tone: "returned", text: `El recordatorio venció ${day}` } : { tone: "sales", text: `Te lo recordamos el ${day}`.replace(/el (hoy|mañana)/, "$1") };
}

const getAge = (group, now) => {
  if (!group.open.length) return "";
  const age = formatCreditAge(getCreditAgeDays(group.oldestOpenIssuedAt, now));
  return group.open.length === 1 ? `Desde ${age}` : `La más antigua, ${age}`;
};
const isOld = (issuedAt, now) => getCreditAgingTone(getCreditAgeDays(issuedAt, now)) === "danger";

/**
 * What is owed, in words. `balances`: { [orderId]: amount } of the invoices that have one; the older ones were never written
 * with their amount.
 */
export function getDebt(open, balances) {
  const known = open.filter((item) => item.order_id in balances);
  if (!known.length) return "";
  const missing = open.length - known.length;
  const amount = formatMoney(known.reduce((sum, item) => sum + balances[item.order_id], 0));
  return missing ? `${amount} y ${missing} sin monto` : amount;
}

// Why its invoices cannot be settled yet, once each.
const getBlockedReasons = (open) => [...new Set(open.filter((item) => !canSettleCredit(item))
  .map((item) => item.settlement_block_reason || "Todavía no se puede saldar."))];

/**
 * One client for its card, its row and its page. `order` is what the actions receive: the client with its invoices.
 * - ready: the invoices on screen are the latest ones. remindersReady: so are the reminders. balances: as in getDebt.
 */
export function presentCreditClient(group, { ready = true, remindersReady = true, now = getNow().getTime(), balances = NO_BALANCES } = {}) {
  const { client, open, settleable, reminder } = group;
  const name = client.name || "Cliente sin nombre";
  const loading = ready ? "" : "Espera a que se actualicen las facturas";
  const blocked = open.length ? getBlockedReasons(open).join(" ") : "No tiene facturas por cobrar";
  const settleReason = loading || (settleable.length ? "" : blocked);
  const remindReason = loading || (open.length ? "" : "No tiene facturas por cobrar") || (remindersReady ? "" : "No se pudieron leer los recordatorios");
  const whatsApp = buildClientWhatsAppUrl(client.phone);
  return {
    id: group.id,
    order: group,
    stage: "quote",
    client: name,
    phone: formatPhoneForDisplay(client.phone),
    title: open.length ? `${countInvoices(open.length)} por cobrar` : "Nada por cobrar",
    debt: getDebt(open, balances),
    age: getAge(group, now),
    isOld: open.length > 0 && isOld(group.oldestOpenIssuedAt, now),
    notice: getReminderNotice(group, now),
    primary: { key: "view", label: "Ver facturas" },
    quick: [
      { key: "remind", label: "Recordatorio", description: reminder ? "Cambiar el recordatorio" : "Crear un recordatorio", icon: "clock", disabled: Boolean(remindReason), reason: remindReason },
      { key: "settle", label: "Saldar", description: `Saldar ${countInvoices(settleable.length)}`, icon: "check", disabled: Boolean(settleReason), reason: settleReason },
    ],
    menu: [
      { key: "view", label: "Ver facturas", icon: "eye" },
      ...(whatsApp ? [{ key: "whatsapp", label: "Escribir por WhatsApp", icon: "whatsapp", href: whatsApp }] : []),
    ],
  };
}

// Who closed an invoice, when and why. `names`: { [profileId]: name }.
function getClosing(item, names, now) {
  const isVoid = item.status === "void";
  const [verb, at, id, savedName, note] = isVoid
    ? ["Anulada", item.voided_at, item.voided_by, item.order?.voided_by_name, item.void_reason]
    : ["Saldada", item.resolved_at, item.resolved_by, item.order?.resolved_by_name, item.resolution_note];
  const { day } = getMoment(at, now);
  return { text: `${[verb, day].filter(Boolean).join(" ")} por ${savedName || names[id] || "Control de caja"}`, note: note || "" };
}

// One invoice in the page of its client.
export function presentCreditInvoice(item, { names = {}, now = getNow().getTime(), balances = NO_BALANCES } = {}) {
  const isOpen = isOpenCreditReceivable(item);
  const canSettle = canSettleCredit(item);
  const closing = isOpen ? null : getClosing(item, names, new Date(now));
  const age = formatCreditAge(getCreditAgeDays(item.creditIssuedAt, now));
  return {
    id: item.order_id || item.id,
    item,
    isOpen,
    canSettle,
    invoice: item.invoiceNumber,
    amount: item.order_id in balances ? `Debe ${formatMoney(balances[item.order_id])}` : "",
    orderCode: getOrderCode({ id: item.order_id }),
    stage: item.order?.status ? getOrderStage(item.order.status).title : "",
    date: getMoment(item.creditIssuedAt, new Date(now)).day,
    age: age.charAt(0).toUpperCase() + age.slice(1),
    isOld: isOpen && isOld(item.creditIssuedAt, now),
    closing,
    problem: isOpen && !canSettle ? item.settlement_block_reason || "Todavía no se puede saldar." : "",
  };
}

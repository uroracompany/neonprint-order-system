// The clients and what they owe, as Administración sees them. The components only draw this.
import { countDays } from "./adminOrderView";
import { LOST_AFTER_DAYS, addMonths, formatThousands, getMonthLabel } from "./businessSummaryView";
import { buildClientWhatsAppUrl } from "./clientWhatsApp";
import { formatPhoneForDisplay } from "./clients";
import { getMinimumDeliveryDate as getDayKey } from "./deliveryDate";
import { formatMoney } from "./money";
import { matchesText } from "./orderListFilters";
import { countInvoices } from "./quoteCreditView";
import { getNow } from "./serverTime";

const DAY_MS = 86_400_000;
const OLD_DEBT_DAYS = 60;
const MIN_ORDERS = 3;

// By the days of the calendar in the shop, not by hours.
const getDays = (at, now) => (at ? Math.max(0, Math.round((Date.parse(getDayKey(now)) - Date.parse(getDayKey(new Date(at)))) / DAY_MS)) : null);
export const getAgo = (days) => (days === 0 ? "Hoy" : days === 1 ? "Ayer" : `Hace ${countDays(days)}`);

export const CLIENT_FILTERS = [
  { value: "all", label: "Todos" },
  { value: "gone", label: "No han vuelto" },
  { value: "owes", label: "Deben" },
  { value: "retired", label: "De baja" },
];
const MATCHES = {
  all: (view) => !view.isRetired,
  gone: (view) => !view.isRetired && view.isGone,
  owes: (view) => view.owes,
  retired: (view) => view.isRetired,
};

const describeDebt = ({ owed, unpriced }) => {
  if (!owed) return "Sin monto";
  return unpriced ? `${formatMoney(owed)} y ${unpriced} sin monto` : formatMoney(owed);
};

/** One row of listClientAccounts. `isGone`: ordered often and has not come back. */
export function presentClient(account, now = getNow()) {
  const days = getDays(account.last_order_at, now);
  const owed = Number(account.owed);
  const credits = Number(account.credits);
  return {
    id: account.id,
    order: account,
    client: account.name || "Sin nombre",
    detail: formatPhoneForDisplay(account.phone) || "Sin teléfono",
    phone: account.phone,
    bought: Number(account.bought) > 0 ? formatMoney(account.bought) : "Nada todavía",
    owes: owed > 0 || credits > 0,
    debt: owed > 0 ? describeDebt({ owed, unpriced: credits }) : credits > 0 ? countInvoices(credits) : "Nada",
    last: days === null ? "Sin órdenes" : getAgo(days),
    isGone: Number(account.orders) >= MIN_ORDERS && days > LOST_AFTER_DAYS,
    isRetired: Boolean(account.deleted_at),
    primary: { key: "client", label: "Ver" },
  };
}

export const filterClients = (views, { filter, search }) => views.filter((view) => (
  search ? matchesText(search, [view.client, view.order.email], view.phone) : MATCHES[filter](view)
));
export const countClients = (views) => Object.fromEntries(CLIENT_FILTERS.map(({ value }) => [value, views.filter(MATCHES[value]).length]));

const SHOWN_MONTHS = 6;
export const getMonthOf = (at) => `${getDayKey(new Date(at)).slice(0, 7)}-01`;
/** When the months of getPurchases begin. */
export const getPurchasesStart = (now = getNow()) => `${addMonths(getMonthOf(now), 1 - SHOWN_MONTHS)}T00:00:00-04:00`;
/** What a client bought in each of the last months, from the first one with something, for SmallColumns. `invoices`: [{ total, sent_at }]. */
export function getPurchases(invoices, now = getNow()) {
  const current = getMonthOf(now);
  const months = Array.from({ length: SHOWN_MONTHS }, (_, index) => {
    const month = addMonths(current, index + 1 - SHOWN_MONTHS);
    const value = invoices.filter((invoice) => getMonthOf(invoice.sent_at) === month).reduce((sum, invoice) => sum + Number(invoice.total), 0);
    return { key: month, label: getMonthLabel(month), value, text: value ? formatThousands(value) : "0", isNow: month === current };
  });
  const first = months.findIndex(({ value }) => value > 0);
  return first < 0 ? [] : months.slice(first);
}

const OWED = new Set(["sent", "partial", "credit"]);

/**
 * Who owes, first the oldest debt: [{ id, client, phone, owed, unpriced, count, days, invoices }].
 * - invoices: the ones of Control de caja. credits: listOpenCredits, where the ones from before the invoices have no amount.
 * - clients: listDebtors, with the name and phone they have now; an invoice keeps the ones of its day.
 */
export function getDebtors(invoices, credits, clients = [], now = getNow()) {
  const current = new Map(clients.filter(({ client }) => client).map(({ client }) => [client.id, client]));
  const debtors = new Map();
  const add = (id, { name, phone }, item) => {
    const debtor = debtors.get(id) || { id, client: name || "Sin nombre", phone, invoices: [] };
    debtor.invoices.push(item);
    debtors.set(id, debtor);
  };
  const withInvoice = new Set();
  invoices.filter((invoice) => OWED.has(invoice.status) && Number(invoice.balance) > 0).forEach((invoice) => {
    if (invoice.order_id) withInvoice.add(invoice.order_id);
    add(invoice.client_id || invoice.client_name, current.get(invoice.client_id) || { name: invoice.client_name, phone: invoice.client_phone }, {
      id: invoice.id,
      code: invoice.billing_code || invoice.code,
      amount: Number(invoice.balance),
      days: getDays(invoice.sent_at, now) || 0,
      orderId: null,
    });
  });
  credits.filter((credit) => !withInvoice.has(credit.order_id)).forEach((credit) => {
    add(credit.client_id, credit.client || {}, { id: credit.id, code: credit.invoice_number || "Sin código", amount: null, days: getDays(credit.issued_at, now) || 0, orderId: credit.order_id });
  });
  return [...debtors.values()].map((debtor) => {
    const listed = debtor.invoices.sort((one, other) => other.days - one.days);
    const priced = listed.filter((item) => item.amount !== null);
    return { ...debtor, invoices: listed, count: listed.length, unpriced: listed.length - priced.length, owed: priced.reduce((sum, item) => sum + item.amount, 0), days: listed[0].days };
  }).sort((one, other) => other.days - one.days || other.owed - one.owed);
}

/** Opens WhatsApp with what the client owes already written; null without a phone. */
export function getRemindUrl({ phone, owed, count }) {
  const debt = owed ? `un balance de ${formatMoney(owed)}` : `${countInvoices(count)} por pagar`;
  return buildClientWhatsAppUrl(phone, `Hola, le escribimos de Neon Print. Tiene ${debt} con nosotros. ¿Cuándo cree que pueda completarlo?`);
}

export const presentDebtor = (debtor) => ({
  id: debtor.id,
  order: debtor,
  client: debtor.client,
  detail: formatPhoneForDisplay(debtor.phone) || "Sin teléfono",
  debt: describeDebt(debtor),
  count: String(debtor.count),
  age: { text: debtor.days ? countDays(debtor.days) : "Hoy", alert: debtor.days > OLD_DEBT_DAYS },
  primary: { key: "debtor", label: "Ver" },
});

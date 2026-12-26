// Counters, search and filters of the orders of Caja. The page already has all of them, so this works without asking the
// server again.
import { getActiveStat, getBoardPageOptions, hasBoardFilters } from "./boardPageOptions";
import { orderMatchesClientFilter } from "./clients";
import { ORDER_STATUS, PAYMENT_STATUS, isOrderStatus, isPaymentPartial, normalizeOrderStatus, normalizePaymentStatus } from "./constants";
import { getOrderDeadlineState } from "./orderDeadline";
import { matchesDelivery, matchesOrderText, matchesPriority } from "./orderListFilters";
import { getPaymentMode, getSellerId, isReturnedByQuote, isToAuthorize } from "./quoteOrderRules";
import { getNow } from "./serverTime";

export const QUOTE_FILTER_DEFAULTS = {
  archive: "all", step: "all", status: "all", payment: "all", priority: "all", delivery: "all", created: "all", client: "all", seller: "all",
};

// What each counter filters; pressing it again goes back to all the orders.
export const QUOTE_STAT_FILTERS = {
  charge: { archive: "active", step: "charge" },
  authorize: { archive: "active", step: "authorize" },
  partial: { archive: "active", step: "partial" },
  paidToday: { step: "paidToday" },
};

export const getQuoteActiveStat = (filters) => getActiveStat(filters, QUOTE_STAT_FILTERS, QUOTE_FILTER_DEFAULTS);
export const hasQuoteFilters = (filters) => hasBoardFilters(filters, QUOTE_FILTER_DEFAULTS);
// Caja does not create orders, so the first place is an order like the others.
export const getQuotePageOptions = (options) => ({
  ...getBoardPageOptions({ ...options, defaults: QUOTE_FILTER_DEFAULTS }), reserveFirstSlot: false, showCreate: false,
});

const isCancelled = (order) => isOrderStatus(order.status, ORDER_STATUS.CANCELLED);
const isPending = (order) => normalizePaymentStatus(order.payment_status) === PAYMENT_STATUS.PENDING;

const matchesArchive = {
  all: () => true,
  active: (order) => !order.is_archived_quote,
  returned: isReturnedByQuote,
  archived: (order) => Boolean(order.is_archived_quote),
  cancelled: isCancelled,
};

// `paidToday`: the ids of the orders that were paid today.
const matchesStep = {
  all: () => true,
  charge: (order) => isPending(order) && getPaymentMode(order) === "register",
  authorize: (order) => isToAuthorize(order) && !isPending(order),
  partial: (order) => isPaymentPartial(order.payment_status) && !isCancelled(order) && !order.is_archived_quote,
  paidToday: (order, paidToday) => paidToday.has(order.id),
};

function getCreatedRange(created, now) {
  const day = (daysAgo) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo);
  const ago = (days) => new Date(now.getTime() - days * 86400000);
  return {
    all: [null, null],
    today: [day(0), null],
    yesterday: [day(1), day(0)],
    "3days": [ago(3), null],
    "7days": [ago(7), null],
    month: [new Date(now.getFullYear(), now.getMonth(), 1), null],
  }[created];
}

// `names`: { [profileId]: name }, to find the orders of a salesperson.
export function filterQuoteOrders(orders, { search = "", filters = QUOTE_FILTER_DEFAULTS, names = {}, paidToday = new Set(), now = getNow() } = {}) {
  const [from, to] = getCreatedRange(filters.created, now);
  return orders.filter((order) => {
    const createdAt = new Date(order.created_at);
    return matchesArchive[filters.archive](order)
      && matchesStep[filters.step](order, paidToday)
      && (filters.status === "all" || normalizeOrderStatus(order.status) === filters.status)
      && (filters.payment === "all" || normalizePaymentStatus(order.payment_status) === filters.payment)
      && matchesPriority(order, filters.priority)
      && matchesDelivery[filters.delivery](getOrderDeadlineState(order, now))
      && (!from || createdAt >= from)
      && (!to || createdAt < to)
      && orderMatchesClientFilter(order, filters.client)
      && (filters.seller === "all" || getSellerId(order) === filters.seller)
      && matchesOrderText(order, search, [order.invoice_number, names[getSellerId(order)]]);
  });
}

export function summarizeQuoteOrders(orders, paidToday = new Set()) {
  const count = (matches) => orders.filter(matches).length;
  return {
    total: orders.length,
    active: count(matchesArchive.active),
    returned: count(matchesArchive.returned),
    archived: count(matchesArchive.archived),
    cancelled: count(matchesArchive.cancelled),
    charge: count(matchesStep.charge),
    authorize: count(matchesStep.authorize),
    partial: count(matchesStep.partial),
    paidToday: count((order) => paidToday.has(order.id)),
  };
}

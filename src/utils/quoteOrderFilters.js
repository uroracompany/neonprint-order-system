// Search and filters of the orders without an invoice. The page already has all of them, so this works without asking the server
// again.
import { getPlainPageOptions, hasBoardFilters } from "./boardPageOptions";
import { orderMatchesClientFilter } from "./clients";
import { normalizeOrderStatus } from "./constants";
import { getOrderDeadlineState } from "./orderDeadline";
import { matchesDelivery, matchesOrderText } from "./orderListFilters";
import { canCompletePayment, getSellerId, isPaidWaiting } from "./quoteOrderRules";
import { getNow } from "./serverTime";

export const QUOTE_FILTER_DEFAULTS = { category: "all", status: "all", delivery: "all", client: "all" };

export const hasQuoteFilters = (filters) => hasBoardFilters(filters, QUOTE_FILTER_DEFAULTS);
export const getQuotePageOptions = getPlainPageOptions;

const CATEGORIES = {
  all: () => true,
  waiting: isPaidWaiting,
  partial: canCompletePayment,
  archived: (order) => Boolean(order.is_archived_quote),
};

// `names`: { [profileId]: name }, to find the orders of whoever sold them.
export function filterQuoteOrders(orders, { search = "", filters = QUOTE_FILTER_DEFAULTS, names = {}, now = getNow() } = {}) {
  return orders.filter((order) => (
    CATEGORIES[filters.category](order)
    && (filters.status === "all" || normalizeOrderStatus(order.status) === filters.status)
    && matchesDelivery[filters.delivery](getOrderDeadlineState(order, now))
    && orderMatchesClientFilter(order, filters.client)
    && matchesOrderText(order, search, [order.invoice_number, names[getSellerId(order)]])
  ));
}

export const summarizeQuoteOrders = (orders) => Object.fromEntries(
  Object.entries(CATEGORIES).map(([key, matches]) => [key, orders.filter(matches).length]),
);

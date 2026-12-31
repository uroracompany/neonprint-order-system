// Counters, search and filters of the Diseño list. The page already has all the designer's orders, so this works on
// them without asking the server again.
import { ORDER_STATUS, normalizeOrderStatus } from "./constants";
import { getActiveStat, getBoardPageOptions, hasBoardFilters } from "./boardPageOptions";
import { hasDesignerGaps } from "./designerOrderRules";
import { isReturnedDesignerOrder } from "./designerOrderEdits";
import { getOrderDeadlineState } from "./orderDeadline";
import { matchesDelivery, matchesOrderText, matchesPriority } from "./orderListFilters";
import { getReturnedFiles } from "./orderStage";
import { getNow } from "./serverTime";

// Where the order is for the designer. "Por producir" is an order in Caja that Caja already authorised.
export const DESIGNER_STAGES = {
  DESIGN: "design",
  QUOTE: "quote",
  TO_PRODUCE: "to_produce",
};

export const DESIGNER_FILTER_DEFAULTS = { archive: "all", stage: "all", work: "all", priority: "all", delivery: "all", client: "all" };

// What each counter filters; pressing it again goes back to all the orders.
export const DESIGNER_STAT_FILTERS = {
  design: { archive: "active", stage: DESIGNER_STAGES.DESIGN },
  quote: { archive: "active", stage: DESIGNER_STAGES.QUOTE },
  toProduce: { archive: "active", stage: DESIGNER_STAGES.TO_PRODUCE },
  returned: { archive: "returned" },
};

export const getDesignerActiveStat = (filters) => getActiveStat(filters, DESIGNER_STAT_FILTERS, DESIGNER_FILTER_DEFAULTS);
export const hasDesignerFilters = (filters) => hasBoardFilters(filters, DESIGNER_FILTER_DEFAULTS);
export const getDesignerPageOptions = (options) => getBoardPageOptions({ ...options, defaults: DESIGNER_FILTER_DEFAULTS });

// Each designer keeps their own archive; what somebody else archives stays in this list.
const isDesignerOrderArchived = (order) => Boolean(order.is_archived_designer);
const isReturned = (order) => isReturnedDesignerOrder(order) && !isDesignerOrderArchived(order);

function getDesignerStage(order) {
  const status = normalizeOrderStatus(order.status);
  if (status === ORDER_STATUS.IN_DESIGN) return isReturnedDesignerOrder(order) ? "returned" : DESIGNER_STAGES.DESIGN;
  if (status === ORDER_STATUS.IN_QUOTE) return order.production_authorized_at ? DESIGNER_STAGES.TO_PRODUCE : DESIGNER_STAGES.QUOTE;
  return status;
}

const matchesArchive = {
  all: () => true,
  active: (order) => !isDesignerOrderArchived(order),
  archived: isDesignerOrderArchived,
  returned: isReturned,
};

// What Producción sent back goes first: it waits for them.
const byReturnedFile = (one, other) => (getReturnedFiles(other).length > 0) - (getReturnedFiles(one).length > 0);

export function filterDesignerOrders(orders, { search = "", filters = DESIGNER_FILTER_DEFAULTS, now = getNow() } = {}) {
  return orders.filter((order) => (
    matchesArchive[filters.archive](order)
    && (filters.stage === "all" || getDesignerStage(order) === filters.stage)
    && (filters.work === "all" || (
      normalizeOrderStatus(order.status) === ORDER_STATUS.IN_DESIGN && hasDesignerGaps(order) === (filters.work === "incomplete")
    ))
    && matchesPriority(order, filters.priority)
    && matchesDelivery[filters.delivery](getOrderDeadlineState(order, now))
    && (filters.client === "all" || order.client_id === filters.client)
    && matchesOrderText(order, search)
  )).sort(byReturnedFile);
}

export function summarizeDesignerOrders(orders) {
  const summary = { total: orders.length, active: 0, archived: 0, returned: 0, design: 0, quote: 0, toProduce: 0 };
  orders.forEach((order) => {
    if (isDesignerOrderArchived(order)) {
      summary.archived += 1;
      return;
    }
    summary.active += 1;
    const stage = getDesignerStage(order);
    if (isReturned(order)) summary.returned += 1;
    if (stage === DESIGNER_STAGES.DESIGN) summary.design += 1;
    if (stage === DESIGNER_STAGES.QUOTE) summary.quote += 1;
    if (stage === DESIGNER_STAGES.TO_PRODUCE) summary.toProduce += 1;
  });
  return summary;
}

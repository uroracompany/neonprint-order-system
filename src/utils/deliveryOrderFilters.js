// Counters, search and order of the list of Entrega. The page already has all its orders, so this works without asking the
// server again.
import { DELIVERY_STEP, getDeliveryStep } from "./deliveryOrderView";
import { getHandover } from "./handover";
import { isUrgentOrder } from "./constants";
import { getDeliveryDateKey } from "./orderDeadline";
import { getStartOfToday } from "./deliveryDate";
import { matchesText } from "./orderListFilters";
import { getOrderCode } from "./orderStage";
import { getNow } from "./serverTime";

const { READY, UNPAID, FIX, OTHER, DONE } = DELIVERY_STEP;
const DAY_MS = 86400000;

// What each counter shows. What somebody else handed over stays with what is to be delivered until Entrega says Enterado.
const GROUPS = { ready: [READY, OTHER], unpaid: [UNPAID], fix: [FIX], done: [DONE] };

const getDeliveredAt = (order) => new Date(getHandover(order)?.at || order.delivered_at || order.updated_at);
// `period`: "today", "week" or "all".
function isInPeriod(order, period, now) {
  if (period === "all") return true;
  const today = getStartOfToday(now).getTime();
  return getDeliveredAt(order).getTime() >= (period === "week" ? today - 6 * DAY_MS : today);
}

// First what somebody else handed over, then the 911 and then by date; what has no date goes last.
const getRank = (order) => (getDeliveryStep(order) === OTHER ? 0 : isUrgentOrder(order) ? 1 : 2);
const getDay = (order) => getDeliveryDateKey(order.delivery_date) || "9999";
const byTurn = (one, other) => getRank(one) - getRank(other) || getDay(one).localeCompare(getDay(other)) || String(one.created_at).localeCompare(String(other.created_at));
const byDelivered = (one, other) => getDeliveredAt(other) - getDeliveredAt(one);

const isOver = (order) => getDeliveryStep(order) === DONE;

/** A search looks in all of them, whatever counter is pressed. */
export function filterDeliveryOrders(orders, { search = "", group = "ready", period = "today", now = getNow() } = {}) {
  const found = orders.filter((order) => {
    const step = getDeliveryStep(order);
    if (!step) return false;
    if (search) return matchesText(search, [order.client_name, order.id, getOrderCode(order), order.invoice_number], order.client_contact);
    if (!GROUPS[group].includes(step)) return false;
    // What was put away in the old archive is only in "Todas".
    return group !== "done" || (isInPeriod(order, period, now) && (period === "all" || !order.is_archived_delivery));
  });
  return search
    ? [...found.filter((order) => !isOver(order)).sort(byTurn), ...found.filter(isOver).sort(byDelivered)]
    : found.sort(group === "done" ? byDelivered : byTurn);
}

export function summarizeDeliveryOrders(orders, now = getNow()) {
  const summary = { ready: 0, unpaid: 0, fix: 0, done: 0, week: 0, all: 0 };
  orders.forEach((order) => {
    const step = getDeliveryStep(order);
    if (step === READY) summary.ready += 1;
    else if (step === UNPAID) summary.unpaid += 1;
    else if (step === FIX) summary.fix += 1;
    else if (step === DONE) {
      summary.all += 1;
      if (order.is_archived_delivery) return;
      if (isInPeriod(order, "today", now)) summary.done += 1;
      if (isInPeriod(order, "week", now)) summary.week += 1;
    }
  });
  return summary;
}

// Database side of the admin indicators, shared by Inicio (counts) and the orders list (views), so a card and the list
// it opens can never disagree. The rules themselves live in src/utils/orderAttention.js.
import { getOrderDeadlineState } from "../src/utils/orderDeadline.js";
import { DAY_MS, IN_PROGRESS_STATUSES, STALLED_AFTER_DAYS, describeOrderAttention, toNow } from "../src/utils/orderAttention.js";

export { IN_PROGRESS_STATUSES, STALLED_AFTER_DAYS, describeOrderAttention, toNow };

const inProgressList = `(${IN_PROGRESS_STATUSES.join(",")})`;
const CLOSED_LIST = "(in_Delivered,cancelled)";

export const getBusinessToday = (now) => getOrderDeadlineState(null, toNow(now)).today;
export const getStalledCutoff = (now) => new Date(toNow(now).getTime() - STALLED_AFTER_DAYS * DAY_MS).toISOString();

const ORDER_VIEWS = {
  all: (query) => query,
  in_progress: (query) => query.in("status", IN_PROGRESS_STATUSES),
  overdue: (query, now) => query
    .not("delivery_date", "is", null)
    .lt("delivery_date", getBusinessToday(now))
    .not("status", "in", CLOSED_LIST),
  stalled: (query, now) => query.in("status", IN_PROGRESS_STATUSES).lt("status_changed_at", getStalledCutoff(now)),
  attention: (query, now) => query.or([
    `and(delivery_date.lt.${getBusinessToday(now)},status.not.in.${CLOSED_LIST})`,
    `and(status.in.${inProgressList},status_changed_at.lt.${getStalledCutoff(now)})`,
  ].join(",")),
  blocked: (query) => query.eq("operational_status", "blocked"),
  delivered: (query) => query.eq("status", "in_Delivered"),
};

// The tabs of the orders list, in the order they are counted. "attention" is only reached from Inicio.
export const COUNTED_ORDER_VIEWS = ["in_progress", "overdue", "stalled", "blocked", "delivered", "all", "archived"];

// Every view leaves out what the admin archived, except the archived one.
export const applyOrderView = (query, view, now) => {
  if (view === "archived") return query.eq("is_archived_admin", true);
  const applyView = Object.hasOwn(ORDER_VIEWS, view) ? ORDER_VIEWS[view] : ORDER_VIEWS.all;
  return applyView(query.or("is_archived_admin.is.false,is_archived_admin.is.null"), now);
};

// "receivable" is every order that still owes money; any other value is one payment status.
export const applyPaymentFilter = (query, payment) => {
  if (!payment || payment === "all") return query;
  return payment === "receivable"
    ? query.neq("status", "cancelled").neq("payment_status", "pagado")
    : query.eq("payment_status", payment);
};

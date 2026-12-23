// One definition of each admin indicator, shared by Inicio (counts) and the orders list (filters), so a card and the
// list it opens can never disagree.
import { getOrderDeadlineState } from "../src/utils/orderDeadline.js";

export const IN_PROGRESS_STATUSES = ["Pending", "in_Design", "in_Quote", "in_Production", "in_Termination"];
export const STALLED_AFTER_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

const inProgressList = `(${IN_PROGRESS_STATUSES.join(",")})`;
const CLOSED_LIST = "(in_Delivered,cancelled)";

export const toNow = (value) => {
  const now = value ? new Date(value) : new Date();
  return Number.isNaN(now.getTime()) ? new Date() : now;
};

export const getBusinessToday = (now) => getOrderDeadlineState(null, toNow(now)).today;
export const getStalledCutoff = (now) => new Date(toNow(now).getTime() - STALLED_AFTER_DAYS * DAY_MS).toISOString();

export const describeOrderAttention = (order, nowValue) => {
  const now = toNow(nowValue);
  const inProgress = IN_PROGRESS_STATUSES.includes(order.status);
  const changedAt = Date.parse(order.status_changed_at);
  const stalled = inProgress && Number.isFinite(changedAt) && now.getTime() - changedAt > STALLED_AFTER_DAYS * DAY_MS;
  return {
    inProgress,
    daysOverdue: getOrderDeadlineState(order, now).daysOverdue,
    daysStalled: stalled ? Math.floor((now.getTime() - changedAt) / DAY_MS) : 0,
    receivable: order.status !== "cancelled" && order.payment_status !== "pagado",
  };
};

const ATTENTION_FILTERS = {
  in_progress: (query) => query.in("status", IN_PROGRESS_STATUSES),
  overdue: (query, now) => query
    .not("delivery_date", "is", null)
    .lt("delivery_date", getBusinessToday(now))
    .not("status", "in", CLOSED_LIST),
  stalled: (query, now) => query.in("status", IN_PROGRESS_STATUSES).lt("status_changed_at", getStalledCutoff(now)),
  receivable: (query) => query.neq("status", "cancelled").neq("payment_status", "pagado"),
  attention: (query, now) => query.or([
    `and(delivery_date.lt.${getBusinessToday(now)},status.not.in.${CLOSED_LIST})`,
    `and(status.in.${inProgressList},status_changed_at.lt.${getStalledCutoff(now)})`,
  ].join(",")),
};

export const applyAttentionFilter = (query, filter, now) => (
  Object.hasOwn(ATTENTION_FILTERS, filter) ? ATTENTION_FILTERS[filter](query, now) : query
);

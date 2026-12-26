// When an order needs action, defined once: the server counts and filters with these rules (server/admin-order-attention.js)
// and the admin screens describe each order with them.
import { getOrderDeadlineState } from "./orderDeadline.js";
import { getNow } from "./serverTime.js";

export const IN_PROGRESS_STATUSES = ["Pending", "in_Design", "in_Quote", "in_Production", "in_Termination"];
export const STALLED_AFTER_DAYS = 7;
export const DAY_MS = 24 * 60 * 60 * 1000;

export const toNow = (value) => {
  const now = value ? new Date(value) : getNow();
  return Number.isNaN(now.getTime()) ? getNow() : now;
};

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

const plural = (count) => `${count} ${count === 1 ? "día" : "días"}`;

export const getAttentionLabel = ({ daysOverdue = 0, daysStalled = 0 }) => {
  if (daysOverdue > 0) return `Atrasada ${plural(daysOverdue)}`;
  return daysStalled > 0 ? `${plural(daysStalled)} sin moverse` : "";
};

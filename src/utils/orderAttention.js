// When an order has been too long in the same stage, defined once for the whole of Administración.
const DAY_MS = 86_400_000;
const STALLED_AFTER_DAYS = 7;
const IN_PROGRESS_STATUSES = ["Pending", "in_Design", "in_Quote", "in_Production", "in_Termination"];

/** Days without moving once they are more than a week; 0 while it moves or when it is over. */
export function getDaysStalled(order, now) {
  const stoppedFor = now.getTime() - Date.parse(order.status_changed_at);
  return IN_PROGRESS_STATUSES.includes(order.status) && stoppedFor > STALLED_AFTER_DAYS * DAY_MS ? Math.floor(stoppedFor / DAY_MS) : 0;
}

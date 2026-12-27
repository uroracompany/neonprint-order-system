// Plan 20261221-caja-credit-usability: how old a client's debt is, and the urgency order of the client list.
import { getNow } from "./serverTime";

const DAY_MS = 24 * 60 * 60 * 1000;

export const CREDIT_AGING_WARN_DAYS = 16;
export const CREDIT_AGING_DANGER_DAYS = 31;

export function getCreditAgeDays(issuedAt, now = getNow().getTime()) {
  if (!issuedAt) return null;
  const issued = new Date(issuedAt).getTime();
  if (Number.isNaN(issued)) return null;
  return Math.max(0, Math.floor((Number(now) - issued) / DAY_MS));
}

export function getCreditAgingTone(days) {
  if (days == null) return "neutral";
  if (days >= CREDIT_AGING_DANGER_DAYS) return "danger";
  if (days >= CREDIT_AGING_WARN_DAYS) return "warn";
  return "neutral";
}

export function formatCreditAge(days) {
  if (days == null) return "sin fecha";
  if (days === 0) return "hoy";
  return `hace ${days} día${days === 1 ? "" : "s"}`;
}

// Oldest issue date among the open invoices of a client group, or null.
export function getOldestOpenIssuedAt(invoices = [], isOpen = (item) => item?.status === "open") {
  return invoices.reduce((oldest, item) => {
    if (!isOpen(item) || !item?.creditIssuedAt) return oldest;
    const time = new Date(item.creditIssuedAt).getTime();
    if (Number.isNaN(time)) return oldest;
    return oldest == null || time < new Date(oldest).getTime() ? item.creditIssuedAt : oldest;
  }, null);
}

// Urgency order for the client list: due reminder, then oldest open debt, then name.
export function compareCreditClientUrgency(left, right, { isDue = () => false } = {}) {
  const dueDiff = Number(isDue(right)) - Number(isDue(left));
  if (dueDiff) return dueDiff;
  const leftOldest = left.oldestOpenIssuedAt ? new Date(left.oldestOpenIssuedAt).getTime() : Infinity;
  const rightOldest = right.oldestOpenIssuedAt ? new Date(right.oldestOpenIssuedAt).getTime() : Infinity;
  if (leftOldest !== rightOldest) return leftOldest - rightOldest;
  return String(left.client?.name || "").localeCompare(String(right.client?.name || ""));
}

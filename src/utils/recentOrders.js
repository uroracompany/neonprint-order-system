import { getStartOfToday } from "./deliveryDate";

const DAY_MS = 86_400_000;

// For how many days the lists keep an order that is over; the older ones are found by searching.
export const RECENT_DAYS = 30;

export const getRecentStart = () => new Date(getStartOfToday().getTime() - (RECENT_DAYS - 1) * DAY_MS).toISOString();

/** Leaves in a query of orders the ones that are still going on and the ones that changed in the last days. `also`: another condition that keeps one. */
export const keepRecentOrders = (query, also) => (
  query.or(["status.not.in.(in_Delivered,cancelled)", `updated_at.gte."${getRecentStart()}"`, also].filter(Boolean).join(","))
);

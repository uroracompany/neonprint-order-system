import { RECENT_DAYS } from "../utils/adminOrderFilters";
import { getStartOfToday } from "../utils/deliveryDate";
import { ADMIN_ORDER_SELECT } from "../utils/orderListSelect";
import { useEveryOrder } from "./useEveryOrder";

const DAY_MS = 86_400_000;

// What is still going on and what was delivered in the last days; the rest is looked for.
const narrow = (query) => {
  const since = new Date(getStartOfToday().getTime() - (RECENT_DAYS - 1) * DAY_MS).toISOString();
  return query
    .not("is_archived", "is", true)
    .not("is_archived_admin", "is", true)
    .or(`status.not.in.(in_Delivered,cancelled),and(status.eq.in_Delivered,delivered_at.gte."${since}")`);
};

/** The orders of everybody for Administración. `options`: { search, openId }, as in useEveryOrder. */
export const useAdminOrders = (userId, options) => (
  useEveryOrder({ ...options, userId, narrow, select: ADMIN_ORDER_SELECT, section: "Administración", scope: "admin" })
);

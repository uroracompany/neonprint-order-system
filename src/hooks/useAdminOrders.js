import { ADMIN_ORDER_SELECT } from "../utils/orderListSelect";
import { getRecentStart } from "../utils/recentOrders";
import { useEveryOrder } from "./useEveryOrder";

// What is still going on and what was delivered in the last days; the rest is looked for.
const narrow = (query) => query
  .not("is_archived", "is", true)
  .not("is_archived_admin", "is", true)
  .or(`status.not.in.(in_Delivered,cancelled),and(status.eq.in_Delivered,delivered_at.gte."${getRecentStart()}")`);

/** The orders of everybody for Administración. `options`: { search, openId }, as in useEveryOrder. */
export const useAdminOrders = (userId, options) => (
  useEveryOrder({ ...options, userId, narrow, select: ADMIN_ORDER_SELECT, section: "Administración", scope: "admin" })
);

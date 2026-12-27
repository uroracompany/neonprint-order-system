import { getStartOfToday } from "../utils/deliveryDate";
import { SEMI_ADMIN_ORDER_SELECT } from "../utils/orderListSelect";
import { useEveryOrder } from "./useEveryOrder";

// What is still going on and what was delivered today; the rest is looked for.
const narrow = (query) => query
  .not("is_archived", "is", true)
  .not("is_archived_admin", "is", true)
  .or(`status.not.in.(in_Delivered,cancelled),and(status.eq.in_Delivered,delivered_at.gte."${getStartOfToday().toISOString()}")`);

/** The orders of everybody for a Semi-Administrador. `options`: { search, openId }, as in useEveryOrder. */
export const useSemiAdminOrders = (userId, options) => (
  useEveryOrder({ ...options, userId, narrow, select: SEMI_ADMIN_ORDER_SELECT, section: "Semi-Administrador", scope: "semi-admin" })
);

import { useMemo } from "react";
import { QUOTE_ORDER_SELECT } from "../utils/orderListSelect";
import { getSellerId } from "../utils/quoteOrderRules";
import { keepRecentOrders } from "../utils/recentOrders";
import { useOlderOrders } from "./useOlderOrders";
import useOrdersRealtimeSync from "./useOrdersRealtimeSync";
import { useOwnOrders } from "./useOwnOrders";
import { usePeopleNames } from "./usePeopleNames";

const OF_QUOTE = { column: "quote_id", select: QUOTE_ORDER_SELECT };
// What still owes money stays in the list, however old it is.
const keepOrdersOfQuote = (query) => keepRecentOrders(query, "payment_status.in.(credito,parcial)");

/**
 * The orders that one person of Control de caja confirmed, kept up to date in real time, with the names of their people. `options`:
 * { search, openId }. The rest is as in useOlderOrders.
 */
export function useQuoteOrders(userId, options = {}) {
  const own = useOlderOrders(
    useOwnOrders({ ...OF_QUOTE, userId, narrow: keepOrdersOfQuote, section: "Control de caja" }),
    { ...OF_QUOTE, ...options, userId },
  );
  // Whoever sold or designed them.
  const people = useMemo(() => own.orders.flatMap((order) => [getSellerId(order), order.designer_id]), [own.orders]);
  const names = usePeopleNames(people);
  useOrdersRealtimeSync({ userId, scope: "quote", refreshOrders: own.refresh });
  return { ...own, names };
}

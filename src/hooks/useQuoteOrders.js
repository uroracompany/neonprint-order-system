import { useCallback, useEffect, useMemo, useState } from "react";
import { listPaidOrders } from "../services/quoteOrdersService";
import { isPaymentPaid } from "../utils/constants";
import { QUOTE_ORDER_SELECT } from "../utils/orderListSelect";
import { getSellerId } from "../utils/quoteOrderRules";
import { useOlderOrders } from "./useOlderOrders";
import useOrdersRealtimeSync from "./useOrdersRealtimeSync";
import { useOwnOrders } from "./useOwnOrders";
import { usePeopleNames } from "./usePeopleNames";
import { getStartOfToday } from "../utils/deliveryDate";
import { keepRecentOrders } from "../utils/recentOrders";

const NOTHING_PAID = new Set();
const OF_QUOTE = { column: "quote_id", select: QUOTE_ORDER_SELECT };
// What still owes money stays in the list, however old it is.
const keepOrdersOfQuote = (query) => keepRecentOrders(query, "payment_status.in.(credito,parcial)");

// The ids of the orders that were paid today; null if it could not be read.
function usePaidToday(orders) {
  const [paidToday, setPaidToday] = useState(NOTHING_PAID);
  const [revision, setRevision] = useState(0);
  // A payment changes the order, so one that has not changed today was not paid today.
  const paidIds = useMemo(() => {
    const today = getStartOfToday();
    return orders.filter((order) => isPaymentPaid(order.payment_status) && new Date(order.updated_at) >= today).map((order) => order.id).join(",");
  }, [orders]);
  useEffect(() => {
    if (!paidIds) {
      setPaidToday(NOTHING_PAID);
      return undefined;
    }
    let current = true;
    const today = getStartOfToday();
    const tomorrow = new Date(today.getTime() + 24 * 60 * 60 * 1000);
    listPaidOrders(paidIds.split(","), today, tomorrow).then(({ data, error }) => {
      if (current) setPaidToday(error ? null : new Set(data.map((event) => event.order_id)));
    }, () => {
      if (current) setPaidToday(null);
    });
    return () => { current = false; };
  }, [paidIds, revision]);
  const readAgain = useCallback(() => setRevision((value) => value + 1), []);
  return [paidToday, readAgain];
}

/**
 * The orders assigned to a cashier, kept up to date in real time, with the names of their people and which ones were paid
 * today. `options`: { search, openId }. The rest is as in useOlderOrders.
 */
export function useQuoteOrders(userId, options = {}) {
  const { refresh: readOrders, ...own } = useOlderOrders(
    useOwnOrders({ ...OF_QUOTE, userId, narrow: keepOrdersOfQuote, section: "Caja" }),
    { ...OF_QUOTE, ...options, userId },
  );
  // Whoever sold or designed them.
  const people = useMemo(() => own.orders.flatMap((order) => [getSellerId(order), order.designer_id]), [own.orders]);
  const names = usePeopleNames(people);
  const [paidToday, readPaidToday] = usePaidToday(own.orders);

  const refresh = useCallback((changes) => {
    readPaidToday();
    return readOrders(changes);
  }, [readOrders, readPaidToday]);
  useOrdersRealtimeSync({ userId, scope: "quote", refreshOrders: refresh });

  return { ...own, refresh, names, paidToday };
}

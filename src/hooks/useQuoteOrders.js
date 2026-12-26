import { useCallback, useEffect, useMemo, useState } from "react";
import { listPaidOrders } from "../services/quoteOrdersService";
import { isPaymentPaid } from "../utils/constants";
import { QUOTE_ORDER_SELECT } from "../utils/orderListSelect";
import { getSellerId } from "../utils/quoteOrderRules";
import useOrdersRealtimeSync from "./useOrdersRealtimeSync";
import { useOwnOrders } from "./useOwnOrders";
import { usePeopleNames } from "./usePeopleNames";
import { getStartOfToday } from "../utils/deliveryDate";

const REALTIME_TABLES = ["orders", "order_production_files", "order_events"];
const NOTHING_PAID = new Set();

// The ids of the orders that were paid today; null if it could not be read.
function usePaidToday(orders) {
  const [paidToday, setPaidToday] = useState(NOTHING_PAID);
  const [revision, setRevision] = useState(0);
  const paidIds = useMemo(() => orders.filter((order) => isPaymentPaid(order.payment_status)).map((order) => order.id).join(","), [orders]);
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
 * today. The rest is as in useOwnOrders.
 */
export function useQuoteOrders(userId) {
  const { refresh: readOrders, ...own } = useOwnOrders({ userId, column: "quote_id", select: QUOTE_ORDER_SELECT, section: "Caja" });
  // Whoever sold or designed them.
  const people = useMemo(() => own.orders.flatMap((order) => [getSellerId(order), order.designer_id]), [own.orders]);
  const names = usePeopleNames(people);
  const [paidToday, readPaidToday] = usePaidToday(own.orders);

  const refresh = useCallback((changes) => {
    readPaidToday();
    const onlyEvents = changes?.tables?.size === 1 && changes.tables.has("order_events");
    return onlyEvents ? true : readOrders();
  }, [readOrders, readPaidToday]);
  useOrdersRealtimeSync({ userId, scope: "quote", refreshOrders: refresh, tables: REALTIME_TABLES });

  return { ...own, refresh, names, paidToday };
}

import { useCallback, useEffect, useMemo, useState } from "react";
import { listPaidOrders } from "../services/quoteOrdersService";
import { listProfileNames } from "../services/profilesService";
import { isPaymentPaid } from "../utils/constants";
import { QUOTE_ORDER_SELECT } from "../utils/orderListSelect";
import { getSellerId } from "../utils/quoteOrderRules";
import useOrdersRealtimeSync from "./useOrdersRealtimeSync";
import { useOwnOrders } from "./useOwnOrders";

const REALTIME_TABLES = ["orders", "order_production_files", "order_events"];
const NOBODY = {};
const NOTHING_PAID = new Set();

// { [profileId]: name } of whoever sold or designed these orders. Only the ones not known yet are asked for.
function usePeopleNames(orders) {
  const [names, setNames] = useState(NOBODY);
  useEffect(() => {
    const ids = [...new Set(orders.flatMap((order) => [getSellerId(order), order.designer_id]))].filter((id) => id && !(id in names));
    if (!ids.length) return undefined;
    let current = true;
    listProfileNames(ids).then(({ data }) => {
      if (!current || !data) return;
      // Someone who cannot be found is not asked for again.
      const found = Object.fromEntries(data.map((person) => [person.id, person.name || ""]));
      setNames((known) => ({ ...known, ...Object.fromEntries(ids.map((id) => [id, found[id] || ""])) }));
    }, (error) => console.warn("No se pudieron leer los nombres de las órdenes de Caja:", error?.message || error));
    return () => { current = false; };
  }, [names, orders]);
  return names;
}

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
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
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
  const names = usePeopleNames(own.orders);
  const [paidToday, readPaidToday] = usePaidToday(own.orders);

  const refresh = useCallback((changes) => {
    readPaidToday();
    const onlyEvents = changes?.tables?.size === 1 && changes.tables.has("order_events");
    return onlyEvents ? true : readOrders();
  }, [readOrders, readPaidToday]);
  useOrdersRealtimeSync({ userId, scope: "quote", refreshOrders: refresh, tables: REALTIME_TABLES });

  return { ...own, refresh, names, paidToday };
}

import { useCallback, useEffect, useMemo, useState } from "react";
import { listCorrected, listCorrections, listDebts } from "../services/deliveryService";
import { DELIVERY_STEP, getDeliveryStep } from "../utils/deliveryOrderView";
import { DELIVERY_ORDER_SELECT } from "../utils/orderListSelect";
import { keepRecentOrders } from "../utils/recentOrders";
import { useOlderOrders } from "./useOlderOrders";
import useOrdersRealtimeSync from "./useOrdersRealtimeSync";
import { useOwnOrders } from "./useOwnOrders";
import { usePeopleNames } from "./usePeopleNames";

const NOTHING = {};
const OF_DELIVERY = { column: "delivery_id", select: DELIVERY_ORDER_SELECT };
const byOrder = (rows) => Object.fromEntries((rows || []).map((row) => [row.order_id, row]));

// The rows of one of the lists of deliveryService about these orders, by order; the ones on screen stay if they cannot be read.
function useOrderRows(orders, step, request) {
  const [rows, setRows] = useState(NOTHING);
  const [revision, setRevision] = useState(0);
  const key = useMemo(() => orders.filter((order) => getDeliveryStep(order) === step).map((order) => `${order.id}@${order.updated_at}`).join(","), [orders, step]);
  useEffect(() => {
    if (!key) {
      setRows(NOTHING);
      return undefined;
    }
    let current = true;
    request(key.split(",").map((part) => part.split("@")[0])).then(({ data, error }) => {
      if (!current) return;
      if (error) console.warn("No se pudo leer lo que acompaña a las órdenes de Entrega:", error.message);
      else setRows(byOrder(data));
    });
    return () => { current = false; };
  }, [key, request, revision]);
  return [rows, useCallback(() => setRevision((value) => value + 1), [])];
}

/**
 * The orders of a person of Entrega, kept up to date in real time, with the names of their people.
 * - debts: what each one that is not paid still owes.
 * - corrections: what they sent back and Producción still has. corrected: what came back and they have not opened; `forgetCorrected` reads it again.
 * `options`: { search, openId }. The rest is as in useOlderOrders.
 */
export function useDeliveryOrders(userId, options = {}) {
  const own = useOlderOrders(
    useOwnOrders({ ...OF_DELIVERY, userId, narrow: keepRecentOrders, section: "Entrega" }),
    { ...OF_DELIVERY, ...options, userId },
  );
  const people = useMemo(() => [userId, ...own.orders.flatMap((order) => [order.seller_id || order.created_by, order.designer_id])], [own.orders, userId]);
  const names = usePeopleNames(people);
  const [corrections] = useOrderRows(own.orders, DELIVERY_STEP.FIX, listCorrections);
  const [corrected, readCorrected] = useOrderRows(own.orders, DELIVERY_STEP.READY, listCorrected);
  const [debts] = useOrderRows(own.orders, DELIVERY_STEP.UNPAID, listDebts);
  useOrdersRealtimeSync({ userId, scope: "delivery", refreshOrders: own.refresh });
  return { ...own, names, corrections, corrected, debts, forgetCorrected: readCorrected };
}

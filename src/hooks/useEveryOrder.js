import { useMemo } from "react";
import { useOlderOrders } from "./useOlderOrders";
import useOrdersRealtimeSync from "./useOrdersRealtimeSync";
import { useOwnOrders } from "./useOwnOrders";
import { usePeopleNames } from "./usePeopleNames";

const getPeople = (order) => [
  order.seller_id || order.created_by,
  order.designer_id,
  order.quote_id,
  order.delivery_id,
  ...(order.order_production_assignments || []).map((item) => item.assigned_to),
  ...(order.order_production_files || []).map((file) => file.assigned_to),
];

/**
 * The orders of everybody, for whoever can see them all, kept up to date in real time and with the names of their people.
 * - narrow, select, section: as in useOwnOrders. scope: its name in the real time.
 * - search, openId: as in useOlderOrders, like the rest of what it answers.
 */
export function useEveryOrder({ userId, narrow, select, section, scope, search = "", openId = null }) {
  const { orders, ...own } = useOlderOrders(useOwnOrders({ userId, narrow, select, section }), { search, openId, select });
  useOrdersRealtimeSync({ userId, scope, refreshOrders: own.refresh });

  const people = useMemo(() => [userId, ...orders.flatMap(getPeople)], [orders, userId]);
  const names = usePeopleNames(people);

  return { ...own, orders, names };
}

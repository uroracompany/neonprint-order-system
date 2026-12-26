import { useEffect, useMemo, useState } from "react";
import { searchOrders } from "../services/semiAdminOrdersService";
import { getStartOfToday } from "../utils/deliveryDate";
import { SEMI_ADMIN_ORDER_SELECT } from "../utils/orderListSelect";
import useOrdersRealtimeSync from "./useOrdersRealtimeSync";
import { useOwnOrders } from "./useOwnOrders";
import { usePeopleNames } from "./usePeopleNames";

const REALTIME_TABLES = ["orders", "order_files", "order_production_files", "order_production_assignments"];
const NOTHING = [];
const SEARCH_DELAY_MS = 300;
const SEARCH_LENGTH = 3;

// What is still going on and what was delivered today; the rest is looked for.
const narrow = (query) => query
  .not("is_archived", "is", true)
  .not("is_archived_admin", "is", true)
  .or(`status.not.in.(in_Delivered,cancelled),and(status.eq.in_Delivered,delivered_at.gte."${getStartOfToday().toISOString()}")`);

// The ones that match the search, also the ones that are over.
function useFoundOrders(search) {
  const [found, setFound] = useState(NOTHING);
  const [isSearching, setIsSearching] = useState(false);
  useEffect(() => {
    if (search.length < SEARCH_LENGTH) {
      setFound(NOTHING);
      setIsSearching(false);
      return undefined;
    }
    let current = true;
    setIsSearching(true);
    const timer = setTimeout(async () => {
      const { data, error } = await searchOrders(search);
      if (!current) return;
      if (error) console.warn("No se pudieron buscar las órdenes anteriores:", error.message);
      else setFound(data);
      setIsSearching(false);
    }, SEARCH_DELAY_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [search]);
  return { found, isSearching };
}

/**
 * The orders of everybody for a Semi-Administrador, kept up to date in real time, with the names of their people.
 * - search: also looks among the ones that are over. openId: the order of the address, which is read even if it is not in the list.
 * - isReady: the list has loaded and the order of the address was looked for. The rest is as in useOwnOrders.
 */
export function useSemiAdminOrders(userId, { search = "", openId = null } = {}) {
  const own = useOwnOrders({ userId, narrow, select: SEMI_ADMIN_ORDER_SELECT, section: "Semi-Administrador" });
  const { orders: listed, loaded, refresh, refreshOrder } = own;
  const { found, isSearching } = useFoundOrders(search);

  // What the list already has is newer than what the search answered.
  const orders = useMemo(() => {
    const known = new Set(listed.map((order) => order.id));
    const others = found.filter((order) => !known.has(order.id));
    return others.length ? [...listed, ...others] : listed;
  }, [found, listed]);

  const isKnown = !openId || orders.some((order) => order.id === openId);
  const [lookedFor, setLookedFor] = useState(null);
  useEffect(() => {
    if (!loaded || isKnown) return undefined;
    let current = true;
    void refreshOrder(openId).then(() => { if (current) setLookedFor(openId); });
    return () => { current = false; };
  }, [isKnown, loaded, openId, refreshOrder]);

  useOrdersRealtimeSync({ userId, scope: "semi-admin", refreshOrders: refresh, tables: REALTIME_TABLES });

  const people = useMemo(() => [userId, ...orders.flatMap((order) => [order.seller_id || order.created_by, order.designer_id, order.quote_id, order.delivery_id])], [orders, userId]);
  const names = usePeopleNames(people);

  return { ...own, orders, isReady: loaded && (isKnown || lookedFor === openId), isSearching, names };
}

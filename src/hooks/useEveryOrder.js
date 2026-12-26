import { useEffect, useMemo, useState } from "react";
import { searchOrders } from "../services/semiAdminOrdersService";
import useOrdersRealtimeSync from "./useOrdersRealtimeSync";
import { useOwnOrders } from "./useOwnOrders";
import { usePeopleNames } from "./usePeopleNames";

const REALTIME_TABLES = ["orders", "order_files", "order_production_files", "order_production_assignments"];
const NOTHING = [];
const SEARCH_DELAY_MS = 300;
const SEARCH_LENGTH = 3;

const getPeople = (order) => [
  order.seller_id || order.created_by,
  order.designer_id,
  order.quote_id,
  order.delivery_id,
  ...(order.order_production_assignments || []).map((item) => item.assigned_to),
  ...(order.order_production_files || []).map((file) => file.assigned_to),
];

// The ones that match the search, also the ones that are over.
function useFoundOrders(search, select) {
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
      const { data, error } = await searchOrders(search, select);
      if (!current) return;
      if (error) console.warn("No se pudieron buscar las órdenes anteriores:", error.message);
      else setFound(data);
      setIsSearching(false);
    }, SEARCH_DELAY_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [search, select]);
  return { found, isSearching };
}

/**
 * The orders of everybody, for whoever can see them all, kept up to date in real time and with the names of their people.
 * - narrow, select, section: as in useOwnOrders. scope: its name in the real time.
 * - search: also looks among the ones that are over. openId: the order of the address, which is read even if it is not in the list.
 * - isReady: the list has loaded and the order of the address was looked for. The rest is as in useOwnOrders.
 */
export function useEveryOrder({ userId, narrow, select, section, scope, search = "", openId = null }) {
  const own = useOwnOrders({ userId, narrow, select, section });
  const { orders: listed, loaded, refresh, refreshOrder } = own;
  const { found, isSearching } = useFoundOrders(search, select);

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

  useOrdersRealtimeSync({ userId, scope, refreshOrders: refresh, tables: REALTIME_TABLES });

  const people = useMemo(() => [userId, ...orders.flatMap(getPeople)], [orders, userId]);
  const names = usePeopleNames(people);

  return { ...own, orders, isReady: loaded && (isKnown || lookedFor === openId), isSearching, names };
}

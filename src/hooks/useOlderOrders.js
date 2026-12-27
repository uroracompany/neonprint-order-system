import { useEffect, useMemo, useState } from "react";
import { searchOrders } from "../services/semiAdminOrdersService";

const NOTHING = [];
const SEARCH_DELAY_MS = 300;
const SEARCH_LENGTH = 3;

// The ones that match the search, also the ones that are over. With `column`, only the ones of this person.
function useFoundOrders({ search, select, column, userId }) {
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
      const { data, error } = await searchOrders(search, select, column && { [column]: userId });
      if (!current) return;
      if (error) console.warn("No se pudieron buscar las órdenes anteriores:", error.message);
      else setFound(data);
      setIsSearching(false);
    }, SEARCH_DELAY_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [column, search, select, userId]);
  return { found, isSearching };
}

/**
 * Adds to a list of useOwnOrders what it leaves out because it is over.
 * - search: what is being looked for. openId: the order of the address, which is read even if it is not in the list.
 * - select, column, userId: as in useOwnOrders.
 * isReady: the list has loaded and the order of the address was looked for.
 */
export function useOlderOrders(own, { search = "", openId = null, select, column, userId }) {
  const { orders: listed, loaded, refreshOrder } = own;
  const { found, isSearching } = useFoundOrders({ search, select, column, userId });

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

  return { ...own, orders, isReady: loaded && (isKnown || lookedFor === openId), isSearching };
}

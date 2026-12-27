import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../../supabaseClient";
import { mayBeAnything } from "../utils/orderChanges";

const EMPTY = { orders: [], loaded: false, error: null };
// With more changes than these, all of them are read.
const MAX_CHANGED = 10;

const byNewest = (a, b) => new Date(b.created_at) - new Date(a.created_at);

/**
 * All the orders that belong to one person of a section, from the newest to the oldest.
 * - column: the field of the order that has their id ("designer_id", "quote_id"); without one, every order they can see.
 * - narrow(query): which ones go in the list, if not all of them. select: what is read of each order.
 * - section: its name, for the log. onShow(previous, orders): the list has just been read.
 * `refresh` and `refreshOrder` answer whether they could read them; the ones on screen stay if they could not. `refresh({ changes })`
 * reads only the orders that changed (useOrdersRealtimeSync). `refreshOrder` also brings one that was not in the list.
 */
export function useOwnOrders({ userId, column, narrow, select, section, onShow }) {
  const [state, setState] = useState(EMPTY);
  const ordersRef = useRef([]);
  const shownRef = useRef(false);
  const versionRef = useRef(0);
  // The reading of the whole list that is on its way, if any.
  const wholeRef = useRef(0);
  const latestRef = useRef({ onShow, narrow });
  useEffect(() => {
    latestRef.current = { onShow, narrow };
  });

  const show = useCallback((orders) => {
    const previous = ordersRef.current;
    ordersRef.current = orders;
    shownRef.current = true;
    latestRef.current.onShow?.(previous, orders);
    setState({ orders, loaded: true, error: null });
  }, []);

  const readOrders = useCallback(() => {
    const query = supabase.from("orders").select(select);
    return column ? query.eq(column, userId) : query;
  }, [column, select, userId]);

  const refresh = useCallback(async ({ changes } = {}) => {
    if (!userId) return false;
    const version = ++versionRef.current;
    const changedIds = shownRef.current && !wholeRef.current && !mayBeAnything(changes) && changes.length <= MAX_CHANGED ? changes.map(({ id }) => id) : null;
    if (!changedIds) wholeRef.current = version;
    setState((current) => (current.error ? { ...current, error: null } : current));
    const { narrow: narrowList = (query) => query } = latestRef.current;
    const query = narrowList(readOrders());
    const { data, error } = await (changedIds ? query.in("id", changedIds) : query).order("created_at", { ascending: false });
    if (wholeRef.current === version) wholeRef.current = 0;
    if (version !== versionRef.current) return true;
    if (error || !data) {
      console.warn(`No se pudieron cargar las órdenes de ${section}:`, error?.message || "sin datos");
      setState((current) => (current.loaded ? current : { ...current, error: error || new Error("Sin datos") }));
      return false;
    }
    // One that changed and is not answered no longer belongs to the list.
    show(changedIds ? [...ordersRef.current.filter((order) => !changedIds.includes(order.id)), ...data].sort(byNewest) : data);
    return true;
  }, [readOrders, section, show, userId]);

  const refreshOrder = useCallback(async (orderId) => {
    const { data, error } = await readOrders().eq("id", orderId).maybeSingle();
    if (error || !data) {
      if (error) console.warn("No se pudo actualizar la orden:", error.message || error);
      return null;
    }
    const isListed = ordersRef.current.some((order) => order.id === orderId);
    show(isListed ? ordersRef.current.map((order) => (order.id === orderId ? data : order)) : [data, ...ordersRef.current]);
    return data;
  }, [readOrders, show]);

  // What an action just changed, before the server answers with the whole order.
  const patchOrder = useCallback((orderId, patch) => {
    ordersRef.current = ordersRef.current.map((order) => (order.id === orderId ? { ...order, ...patch } : order));
    setState((current) => ({ ...current, orders: ordersRef.current }));
  }, []);

  useEffect(() => {
    versionRef.current += 1;
    ordersRef.current = [];
    shownRef.current = false;
    setState(EMPTY);
    void refresh();
  }, [refresh]);

  return { ...state, loading: !state.loaded && !state.error, refresh, refreshOrder, patchOrder };
}
